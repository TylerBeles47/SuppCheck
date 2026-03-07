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

Drug: ${drugName}
Supplement: ${supplementName}

FDA label text (drug interactions / warnings):
"""
${fdaText.substring(0, 4000)}
"""

Does this FDA text mention an interaction with "${supplementName}" or a closely related compound (e.g. common aliases, metabolites, or ingredient families)?

If YES, respond with this exact JSON:
{
  "found": true,
  "severity": "Major" | "Moderate" | "Minor",
  "explanation": "2-3 sentences in plain English explaining why this combination is dangerous or concerning — focus on what actually happens to the patient",
  "mechanism": "1 sentence on the pharmacological or biochemical mechanism (e.g. enzyme inhibition, additive effects, displacement)",
  "fdaExcerpt": "copy the most relevant 1-3 sentences verbatim from the FDA text",
  "recommendation": "specific action the user should take (e.g. avoid, consult doctor, monitor closely)"
}

If NO interaction is found in the text, respond with exactly:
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
    const allInteractions = { Major: [], Moderate: [], Minor: [] };

    for (const drug of userDrugs) {
      let labelData = null;
      try {
        labelData = await this.getFDADrugLabel(drug.name);
      } catch (e) {
        console.error(`FDA label fetch failed for ${drug.name}:`, e);
      }

      if (!labelData) continue;

      // Combine the relevant label sections into one text block
      const sections = ['drug_interactions', 'warnings_and_precautions', 'contraindications', 'warnings'];
      let combinedText = '';
      for (const field of sections) {
        if (labelData[field]) {
          const text = Array.isArray(labelData[field]) ? labelData[field].join('\n') : labelData[field];
          combinedText += `[${field.toUpperCase()}]\n${text}\n\n`;
        }
      }

      if (!combinedText.trim()) continue;

      for (const ingredient of supplementIngredients) {
        // Quick pre-filter: only call Gemini if there's a plausible mention
        const firstWord = ingredient.toLowerCase().split(' ')[0];
        const textLower = combinedText.toLowerCase();
        if (!textLower.includes(ingredient.toLowerCase()) && !textLower.includes(firstWord)) {
          continue;
        }

        const result = await this.explainInteraction(drug.name, ingredient, combinedText);

        if (result && result.found) {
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

        // Avoid hammering Gemini
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    }

    return allInteractions;
  }
}

export default InteractionService;
