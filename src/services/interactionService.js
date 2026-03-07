import { GoogleGenerativeAI } from "@google/generative-ai";

const API_KEY = import.meta.env.VITE_GEMINI_API_KEY;

class InteractionService {
  static OPENFDA_BASE_URL = 'https://api.fda.gov/drug';

  static async getFDADrugLabel(drugName) {
    // Try multiple query formats — some drugs are found by generic name, some by brand name,
    // and some labels don't use exact-match formatting
    const searchQueries = [
      `openfda.generic_name:"${encodeURIComponent(drugName)}"`,
      `openfda.brand_name:"${encodeURIComponent(drugName)}"`,
      `openfda.generic_name:${encodeURIComponent(drugName)}`,
      `openfda.substance_name:"${encodeURIComponent(drugName)}"`,
    ];

    for (const query of searchQueries) {
      try {
        const response = await fetch(
          `${this.OPENFDA_BASE_URL}/label.json?search=${query}&limit=3`
        );
        if (!response.ok) continue;
        const data = await response.json();
        if (data.results && data.results.length > 0) {
          // Prefer a result that actually has drug interaction data
          const withInteractions = data.results.find(r => r.drug_interactions);
          return withInteractions || data.results[0];
        }
      } catch (e) {
        continue;
      }
    }
    return null;
  }

  // Check ALL supplement ingredients against one drug in a single Gemini call
  static async explainInteractions(drugName, supplementIngredients, fdaText) {
    if (!API_KEY) return [];

    const genAI = new GoogleGenerativeAI(API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    const prompt = `
You are a clinical pharmacist reviewing FDA drug label data.

Drug (medication the patient takes): ${drugName}
Supplements to check (from scanned label, may contain OCR errors):
${supplementIngredients.map((s, i) => `${i + 1}. ${s}`).join('\n')}

FDA label text (drug interactions / warnings / contraindications):
"""
${fdaText.substring(0, 4000)}
"""

Task: For each supplement listed above, determine if this FDA text documents an interaction with ${drugName}.

Notes:
- Supplement names may have OCR errors — match by core compound (e.g. "st johns wort" = "St. John's Wort")
- Only report interactions clearly documented in the FDA text above
- If no interactions are found for any supplement, return an empty array []

Severity definitions (be accurate — do not downgrade well-known serious interactions):
- Major: The combination can cause serious harm, hospitalization, or death. Includes contraindications, significant reduction/increase in drug effect (e.g. loss of anticoagulation, serotonin syndrome, dangerous bleeding), or FDA black box warnings.
- Moderate: The combination requires monitoring or dose adjustment. May cause measurable changes in drug levels but is manageable with medical supervision.
- Minor: Minimal clinical significance. Unlikely to cause harm but worth noting.

Respond with a JSON array. Each found interaction should be an object:
{
  "supplement": "the supplement name from the list above",
  "severity": "Major" | "Moderate" | "Minor",
  "explanation": "2-3 sentences for a non-medical audience — what happens to the patient, in plain language. No abbreviations like INR or CYP3A4.",
  "mechanism": "1 technical sentence for healthcare providers (CYP enzymes, protein binding, etc. are fine here)",
  "fdaExcerpt": "1-3 sentences copied verbatim from the FDA text",
  "recommendation": "Short plain-English action, e.g. 'Talk to your doctor before taking this' or 'Avoid this combination'"
}

Respond ONLY with a valid JSON array. No markdown, no extra text. Example of no interactions: []
`;

    try {
      const result = await model.generateContent(prompt);
      let text = result.response.text();
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (!jsonMatch) return [];
      return JSON.parse(jsonMatch[0]);
    } catch (e) {
      console.error('Gemini explain error:', e);
      return [];
    }
  }

  // Fallback when Gemini fails: extract the relevant passage from the FDA text directly
  static textFallbackInteraction(drugName, supplementName, fdaText) {
    const textLower = fdaText.toLowerCase();
    const meaningfulWords = supplementName.toLowerCase()
      .split(/[\s,.()+\-/]+/)
      .filter(w => w.length > 3);

    let excerpt = '';
    for (const word of meaningfulWords) {
      const idx = textLower.indexOf(word);
      if (idx !== -1) {
        const start = Math.max(0, idx - 100);
        const end = Math.min(fdaText.length, idx + 400);
        excerpt = fdaText.substring(start, end).replace(/\s+/g, ' ').trim();
        break;
      }
    }

    if (!excerpt) return { found: false };

    const excerptLower = excerpt.toLowerCase();
    let severity = 'Minor';
    if (
      excerptLower.includes('contraindicated') ||
      excerptLower.includes('avoid') ||
      excerptLower.includes('severe') ||
      excerptLower.includes('do not use')
    ) {
      severity = 'Major';
    } else if (
      excerptLower.includes('caution') ||
      excerptLower.includes('monitor') ||
      excerptLower.includes('may increase') ||
      excerptLower.includes('may decrease')
    ) {
      severity = 'Moderate';
    }

    return {
      found: true,
      severity,
      explanation: `${supplementName} may interact with ${drugName}. The FDA drug label for ${drugName} contains a warning about this combination. Review the FDA text below and speak to your doctor or pharmacist.`,
      mechanism: null,
      fdaExcerpt: excerpt,
      recommendation: 'Talk to your doctor or pharmacist before taking this supplement alongside your medication.',
    };
  }

  static async checkInteractions(userDrugs, supplementIngredients) {
    const allInteractions = { Major: [], Moderate: [], Minor: [], clean: [] };

    for (const drug of userDrugs) {
      let labelData = null;
      try {
        labelData = await this.getFDADrugLabel(drug.name);
      } catch (e) {
        console.error(`FDA label fetch failed for ${drug.name}:`, e);
      }

      if (!labelData) {
        allInteractions.clean.push({ drug: drug.name });
        continue;
      }

      const sections = ['drug_interactions', 'warnings_and_precautions', 'contraindications', 'warnings'];
      let combinedText = '';
      for (const field of sections) {
        if (labelData[field]) {
          const text = Array.isArray(labelData[field]) ? labelData[field].join('\n') : labelData[field];
          combinedText += `[${field.toUpperCase()}]\n${text}\n\n`;
        }
      }

      if (!combinedText.trim()) {
        allInteractions.clean.push({ drug: drug.name });
        continue;
      }

      // Pre-filter to only pass ingredients that have a plausible mention in the FDA text
      const textLower = combinedText.toLowerCase();
      const candidateIngredients = supplementIngredients.filter(ingredient => {
        const words = ingredient.toLowerCase().split(/[\s,.()+\-/]+/).filter(w => w.length > 3);
        return words.length === 0 || words.some(w => textLower.includes(w));
      });

      let foundAnyForThisDrug = false;

      if (candidateIngredients.length > 0) {
        // Single Gemini call for all ingredients against this drug
        const results = await this.explainInteractions(drug.name, candidateIngredients, combinedText);

        for (const result of results) {
          foundAnyForThisDrug = true;
          const severity = result.severity || 'Minor';
          allInteractions[severity].push({
            supplement: result.supplement,
            drug: drug.name,
            explanation: result.explanation,
            mechanism: result.mechanism,
            fdaExcerpt: result.fdaExcerpt,
            recommendation: result.recommendation,
            source: 'FDA Drug Label',
          });
        }

        // Fallback: if Gemini returned nothing but text matched, try raw extraction
        if (results.length === 0) {
          for (const ingredient of candidateIngredients) {
            const fallback = this.textFallbackInteraction(drug.name, ingredient, combinedText);
            if (fallback.found) {
              foundAnyForThisDrug = true;
              allInteractions[fallback.severity].push({
                supplement: ingredient,
                drug: drug.name,
                explanation: fallback.explanation,
                mechanism: fallback.mechanism,
                fdaExcerpt: fallback.fdaExcerpt,
                recommendation: fallback.recommendation,
                source: 'FDA Drug Label',
              });
            }
          }
        }
      }

      if (!foundAnyForThisDrug) {
        allInteractions.clean.push({ drug: drug.name });
      }
    }

    return allInteractions;
  }
}

export default InteractionService;
