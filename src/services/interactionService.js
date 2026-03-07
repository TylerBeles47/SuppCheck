import { GoogleGenerativeAI } from "@google/generative-ai";

const API_KEY = import.meta.env.VITE_GEMINI_API_KEY;

class InteractionService {
  static OPENFDA_BASE_URL = 'https://api.fda.gov/drug';

  static async getFDADrugLabel(drugName) {
    const searchQueries = [
      `openfda.generic_name:"${encodeURIComponent(drugName)}"`,
      `openfda.brand_name:"${encodeURIComponent(drugName)}"`,
    ];

    for (const query of searchQueries) {
      try {
        const response = await fetch(`${this.OPENFDA_BASE_URL}/label.json?search=${query}&limit=1`);
        if (!response.ok) continue;
        const data = await response.json();
        if (data.results && data.results.length > 0) return data.results[0];
      } catch (e) {
        continue;
      }
    }
    return null;
  }

  static async explainInteraction(drugName, supplementName, fdaText) {
    if (!API_KEY) return null;

    const genAI = new GoogleGenerativeAI(API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    const prompt = `
You are a clinical pharmacist reviewing FDA drug label data.

Drug (medication the patient takes): ${drugName}
Supplement (from scanned label, may contain OCR errors or alternate names): ${supplementName}

FDA label text (drug interactions / warnings / contraindications):
"""
${fdaText.substring(0, 4000)}
"""

Task: Determine if this FDA text documents an interaction between ${drugName} and "${supplementName}".

Important notes:
- The supplement name may have OCR errors or alternate spellings (e.g. "st johns wort" = "St. John's Wort", "vit c" = "Vitamin C", "magnes" = "Magnesium")
- Match by the core compound, not exact wording — consider botanical names, common names, and extract forms
- Only report an interaction if it is clearly documented in the FDA text above

If an interaction IS documented, respond with this exact JSON:
{
  "found": true,
  "severity": "Major" | "Moderate" | "Minor",
  "explanation": "2-3 sentences written for someone with no medical background. Describe what this supplement does to the medication and what the patient might experience. Avoid all medical jargon — no abbreviations like INR, CYP3A4, etc. Use plain words like 'blood-thinning medication', 'makes the drug less effective', 'increases the risk of bleeding'. Focus on real-world impact.",
  "mechanism": "1 sentence for a healthcare provider describing the pharmacological mechanism — technical language is fine here (e.g. CYP3A4 induction, P-glycoprotein, protein displacement)",
  "fdaExcerpt": "the most relevant 1-3 sentences copied verbatim from the FDA text",
  "recommendation": "A short, direct action the patient should take. Written simply, e.g. 'Talk to your doctor before taking this supplement' or 'Avoid combining these — this is a serious interaction'"
}

If NO interaction is documented in the text above, respond with exactly:
{ "found": false }

Respond ONLY with valid JSON. No markdown, no extra text.
`;

    try {
      const result = await model.generateContent(prompt);
      const text = result.response.text().replace(/```json|```/g, '').trim();
      return JSON.parse(text);
    } catch (e) {
      console.error('Gemini explain error:', e);
      return null;
    }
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
        allInteractions.clean.push({ drug: drug.name, reason: 'No FDA label found' });
        continue;
      }

      // Combine the relevant label sections into one text block
      const sections = ['drug_interactions', 'warnings_and_precautions', 'contraindications', 'warnings'];
      let combinedText = '';
      for (const field of sections) {
        if (labelData[field]) {
          const text = Array.isArray(labelData[field]) ? labelData[field].join('\n') : labelData[field];
          combinedText += `[${field.toUpperCase()}]\n${text}\n\n`;
        }
      }

      if (!combinedText.trim()) {
        allInteractions.clean.push({ drug: drug.name, reason: 'No interaction data in FDA label' });
        continue;
      }

      let foundAnyForThisDrug = false;

      for (const ingredient of supplementIngredients) {
        const textLower = combinedText.toLowerCase();
        const meaningfulWords = ingredient.toLowerCase().split(/[\s,.()+/-]+/).filter(w => w.length > 3);
        const foundInText = meaningfulWords.length === 0 || meaningfulWords.some(w => textLower.includes(w));
        if (!foundInText) continue;

        const result = await this.explainInteraction(drug.name, ingredient, combinedText);

        if (result && result.found) {
          foundAnyForThisDrug = true;
          const severity = result.severity || 'Minor';
          allInteractions[severity].push({
            supplement: ingredient,
            drug: drug.name,
            explanation: result.explanation,
            mechanism: result.mechanism,
            fdaExcerpt: result.fdaExcerpt,
            recommendation: result.recommendation,
            source: 'FDA Drug Label',
          });
        }

        await new Promise(resolve => setTimeout(resolve, 300));
      }

      if (!foundAnyForThisDrug) {
        allInteractions.clean.push({ drug: drug.name });
      }
    }

    return allInteractions;
  }
}

export default InteractionService;
