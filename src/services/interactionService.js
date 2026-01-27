class InteractionService {
  static OPENFDA_BASE_URL = 'https://api.fda.gov/drug';

  static async getFDADrugLabelInteractions(drugName) {
    try {
      // Use FDA Drug Labeling endpoint to get interaction data
      // Try multiple search patterns to find drug labels
      const searchQueries = [
        `openfda.generic_name:"${encodeURIComponent(drugName)}"`,
        `openfda.brand_name:"${encodeURIComponent(drugName)}"`,
        `drug_interactions:"${encodeURIComponent(drugName)}"`
      ];
      
      for (const query of searchQueries) {
        const response = await fetch(
          `${this.OPENFDA_BASE_URL}/label.json?search=${query}&limit=1`
        );
      
        if (!response.ok) {
          if (response.status === 404) {
            continue; // Try next query
          }
          throw new Error(`FDA Label API error: ${response.status}`);
        }
        
        const data = await response.json();
        if (data.results && data.results.length > 0) {
          return data.results[0]; // Return first successful result
        }
      }
      
      return null; // No results found
    } catch (error) {
      console.error(`Error getting FDA label for ${drugName}:`, error);
      return null;
    }
  }

  static async searchOpenFDAAdverseEvents(drugName, supplementName) {
    try {
      // Try multiple search patterns for better results
      const searchQueries = [
        `patient.drug.medicinalproduct:"${encodeURIComponent(drugName)}" AND patient.drug.medicinalproduct:"${encodeURIComponent(supplementName)}"`,
        `patient.drug.medicinalproduct:"${encodeURIComponent(supplementName)}"`,
        `patient.drug.medicinalproduct:"${encodeURIComponent(drugName)}"`
      ];
      
      for (const query of searchQueries) {
        const response = await fetch(
          `${this.OPENFDA_BASE_URL}/event.json?search=${query}&limit=10`
        );
      
        if (!response.ok) {
          if (response.status === 404) {
            continue; // Try next query
          }
          throw new Error(`OpenFDA API error: ${response.status}`);
        }
        
        const data = await response.json();
        if (data.results && data.results.length > 0) {
          return data; // Return first successful result
        }
      }
      
      return { results: [] }; // No results found
    } catch (error) {
      console.error(`Error searching adverse events for ${drugName} + ${supplementName}:`, error);
      return { results: [] };
    }
  }

  static extractFDAInteractionWarnings(labelData) {
    if (!labelData) return [];
    
    const warnings = [];
    const textFields = [
      'drug_interactions',
      'contraindications', 
      'warnings_and_precautions',
      'warnings'
    ];
    
    for (const field of textFields) {
      if (labelData[field]) {
        const textArray = Array.isArray(labelData[field]) ? labelData[field] : [labelData[field]];
        for (const text of textArray) {
          if (typeof text === 'string' && text.length > 0) {
            warnings.push({
              section: field.replace(/_/g, ' ').toUpperCase(),
              content: text
            });
          }
        }
      }
    }
    
    return warnings;
  }

  static checkSupplementInInteractions(interactionText, supplementIngredients) {
    const interactions = [];
    const textLower = interactionText.toLowerCase();
    
    for (const ingredient of supplementIngredients) {
      const ingredientLower = ingredient.toLowerCase();
      const searchTerms = [
        ingredientLower,
        ingredientLower.replace(/\s+/g, ''), // Remove spaces
        ingredientLower.split(' ')[0] // First word only
      ];
      
      for (const term of searchTerms) {
        if (textLower.includes(term)) {
          // Extract surrounding context
          const index = textLower.indexOf(term);
          const start = Math.max(0, index - 150);
          const end = Math.min(interactionText.length, index + term.length + 300);
          const rawContext = interactionText.substring(start, end);
          
          // Format and calculate risk
          const formatted = this.formatInteractionText(rawContext, ingredient, interactionText);
          
          interactions.push({
            ingredient,
            ...formatted,
            matchTerm: term
          });
          break; // Found match, no need to try other terms
        }
      }
    }
    
    return interactions;
  }

  static formatInteractionText(context, ingredient, fullText) {
    const contextLower = context.toLowerCase();
    
    // Calculate risk score (0-10)
    let riskScore = 0;
    let severity = 'Minor';
    let riskLevel = 'Low';
    
    // Major risk indicators
    if (contextLower.includes('contraindicated') || 
        contextLower.includes('avoid') || 
        contextLower.includes('do not use')) {
      riskScore += 4;
      severity = 'Major';
    }
    
    if (contextLower.includes('serious') || 
        contextLower.includes('severe') ||
        contextLower.includes('life-threatening')) {
      riskScore += 3;
      severity = 'Major';
    }
    
    // Moderate risk indicators
    if (contextLower.includes('caution') || 
        contextLower.includes('monitor') ||
        contextLower.includes('may increase') ||
        contextLower.includes('may decrease')) {
      riskScore += 2;
      if (severity === 'Minor') severity = 'Moderate';
    }
    
    // Specific effects
    if (contextLower.includes('bleeding') || 
        contextLower.includes('hemorrhage')) {
      riskScore += 2;
    }
    
    if (contextLower.includes('toxic') || 
        contextLower.includes('overdose')) {
      riskScore += 3;
    }
    
    // Set risk level based on score
    if (riskScore >= 6) riskLevel = 'High';
    else if (riskScore >= 3) riskLevel = 'Medium';
    else riskLevel = 'Low';
    
    // Clean up and format the context
    const cleanedContext = context
      .replace(/^\W+/, '') // Remove leading non-word chars
      .replace(/\s+/g, ' ') // Normalize whitespace
      .trim();
    
    // Extract specific mechanism if available
    const mechanism = this.extractMechanism(fullText, ingredient);
    const recommendation = this.generateRecommendation(severity, riskLevel, ingredient);
    
    return {
      context: cleanedContext,
      riskScore: Math.min(riskScore, 10),
      severity,
      riskLevel,
      mechanism,
      recommendation
    };
  }

  static extractMechanism(fullText, ingredient) {
    const textLower = fullText.toLowerCase();
    const ingredientLower = ingredient.toLowerCase();
    
    // Look for mechanism keywords near the ingredient mention
    const mechanisms = {
      'cyp': 'May affect drug metabolism through CYP enzymes',
      'enzyme': 'May interfere with drug-metabolizing enzymes', 
      'absorption': 'May affect drug absorption',
      'protein binding': 'May alter protein binding',
      'anticoagulant': 'May enhance anticoagulant effects',
      'antiplatelet': 'May increase bleeding risk',
      'serotonin': 'May affect serotonin levels',
      'blood pressure': 'May affect blood pressure',
      'blood sugar': 'May affect blood glucose levels'
    };
    
    for (const [key, description] of Object.entries(mechanisms)) {
      if (textLower.includes(key)) {
        return description;
      }
    }
    
    return 'Interaction mechanism not specified in FDA data';
  }

  static generateRecommendation(severity, riskLevel, ingredient) {
    switch (severity) {
      case 'Major':
        return `🚨 AVOID: Do not take ${ingredient} with this medication without consulting your doctor immediately. This combination may cause serious health risks.`;
      
      case 'Moderate':
        return `⚠️ CAUTION: Consult your healthcare provider before taking ${ingredient}. Close monitoring may be required if used together.`;
      
      default:
        return `ℹ️ MONITOR: Be aware of potential interaction with ${ingredient}. Inform your healthcare provider and watch for any unusual symptoms.`;
    }
  }

  static extractAdverseEventDetails(adverseEvents) {
    return adverseEvents.slice(0, 3).map(event => {
      const details = {
        id: event.safetyreportid || 'Unknown',
        age: this.extractPatientAge(event),
        sex: this.extractPatientSex(event),
        reactions: this.extractReactions(event),
        outcome: this.extractOutcome(event),
        seriousness: this.extractSeriousness(event),
        drugs: this.extractDrugs(event),
        reportDate: event.receivedate || 'Unknown'
      };
      
      return details;
    });
  }

  static extractPatientAge(event) {
    if (event.patient && event.patient.patientonsetage) {
      const age = event.patient.patientonsetage;
      const unit = event.patient.patientonsetageunit;
      const unitMap = { '800': 'years', '801': 'months', '802': 'weeks', '803': 'days' };
      return `${age} ${unitMap[unit] || 'years'}`;
    }
    return 'Age not specified';
  }

  static extractPatientSex(event) {
    if (event.patient && event.patient.patientsex) {
      return event.patient.patientsex === '1' ? 'Male' : event.patient.patientsex === '2' ? 'Female' : 'Unknown';
    }
    return 'Not specified';
  }

  static extractReactions(event) {
    if (event.patient && event.patient.reaction) {
      return event.patient.reaction.slice(0, 3).map(reaction => ({
        term: reaction.reactionmeddrapt || 'Unknown reaction',
        outcome: reaction.reactionoutcome ? this.getOutcomeText(reaction.reactionoutcome) : 'Unknown'
      }));
    }
    return [{ term: 'No specific reactions listed', outcome: 'Unknown' }];
  }

  static extractOutcome(event) {
    if (event.seriousnessdeath === "1") return "Death";
    if (event.seriousnesshospitalization === "1") return "Hospitalization";
    if (event.seriousnesslifethreatening === "1") return "Life-threatening";
    if (event.seriousnessdisabling === "1") return "Disabling";
    if (event.seriousnessother === "1") return "Other serious";
    return "Non-serious";
  }

  static extractSeriousness(event) {
    const serious = [];
    if (event.seriousnessdeath === "1") serious.push("Death");
    if (event.seriousnesshospitalization === "1") serious.push("Hospitalization");
    if (event.seriousnesslifethreatening === "1") serious.push("Life-threatening");
    if (event.seriousnessdisabling === "1") serious.push("Disabling");
    if (event.seriousnessother === "1") serious.push("Other serious outcome");
    return serious.length > 0 ? serious : ["Non-serious"];
  }

  static extractDrugs(event) {
    if (event.patient && event.patient.drug) {
      return event.patient.drug.slice(0, 5).map(drug => ({
        name: drug.medicinalproduct || 'Unknown drug',
        indication: drug.drugindication || 'Unknown indication',
        dosage: drug.drugdosagetext || 'Dosage not specified'
      }));
    }
    return [{ name: 'No drugs listed', indication: '', dosage: '' }];
  }

  static getOutcomeText(outcome) {
    const outcomes = {
      '1': 'Recovered',
      '2': 'Recovering',
      '3': 'Not recovered',
      '4': 'Recovered with sequelae',
      '5': 'Fatal',
      '6': 'Unknown'
    };
    return outcomes[outcome] || 'Unknown outcome';
  }

  static categorizeInteractionSeverity(warnings, adverseEvents) {
    const interactions = {
      Major: [],
      Moderate: [],
      Minor: [],
      Minimum: []
    };

    if (warnings.length === 0 && adverseEvents.length === 0) {
      return interactions;
    }

    if (adverseEvents.length > 0) {
      const seriousEvents = adverseEvents.filter(event => 
        event.serious === "1" || 
        (event.seriousnessother === "1") ||
        (event.seriousnesshospitalization === "1")
      );

      if (seriousEvents.length > 0) {
        // Extract actual adverse event details
        const eventDetails = this.extractAdverseEventDetails(seriousEvents);
        
        interactions.Major.push({
          supplement: "Supplement",
          drug: "Medication",
          summary: `${seriousEvents.length} serious adverse events reported`,
          details: `Serious adverse events reported: ${seriousEvents.length} cases found in FDA database.`,
          adverseEvents: eventDetails,
          recommendation: "🚨 SERIOUS: Multiple serious adverse events reported. Consult your healthcare provider immediately before combining these substances.",
          source: "OpenFDA Adverse Events"
        });
      } else if (adverseEvents.length > 5) {
        const eventDetails = this.extractAdverseEventDetails(adverseEvents.slice(0, 5));
        
        interactions.Moderate.push({
          supplement: "Supplement",
          drug: "Medication", 
          summary: `${adverseEvents.length} adverse events reported`,
          details: `Multiple adverse events reported: ${adverseEvents.length} cases found.`,
          adverseEvents: eventDetails,
          recommendation: "⚠️ MONITOR: Multiple adverse events reported. Monitor for side effects and inform your healthcare provider.",
          source: "OpenFDA Adverse Events"
        });
      }
    }

    for (const warning of warnings) {
      const content = warning.content.toLowerCase();
      
      if (content.includes('contraindicated') || 
          content.includes('severe') || 
          content.includes('life-threatening') ||
          content.includes('black box')) {
        interactions.Major.push({
          supplement: "Supplement",
          drug: "Medication",
          details: `${warning.section}: ${warning.content.substring(0, 200)}...`,
          source: "FDA Drug Label"
        });
      } else if (content.includes('caution') || 
                 content.includes('monitor') ||
                 content.includes('may increase') ||
                 content.includes('may decrease')) {
        interactions.Moderate.push({
          supplement: "Supplement", 
          drug: "Medication",
          details: `${warning.section}: ${warning.content.substring(0, 200)}...`,
          source: "FDA Drug Label"
        });
      } else {
        interactions.Minor.push({
          supplement: "Supplement",
          drug: "Medication", 
          details: `${warning.section}: ${warning.content.substring(0, 200)}...`,
          source: "FDA Drug Label"
        });
      }
    }

    return interactions;
  }

  static async checkInteractions(userDrugs, supplementIngredients) {
    const allInteractions = {
      Major: [],
      Moderate: [],
      Minor: [],
      Minimum: []
    };

    for (const drug of userDrugs) {
      for (const ingredient of supplementIngredients) {
        try {
          const [fdaLabelData, adverseEvents] = await Promise.all([
            this.getFDADrugLabelInteractions(drug.name),
            this.searchOpenFDAAdverseEvents(drug.name, ingredient)
          ]);

          // Check if supplement ingredients are mentioned in FDA drug interactions
          if (fdaLabelData && fdaLabelData.drug_interactions) {
            const interactionTexts = Array.isArray(fdaLabelData.drug_interactions) 
              ? fdaLabelData.drug_interactions 
              : [fdaLabelData.drug_interactions];
            
            for (const interactionText of interactionTexts) {
              const foundInteractions = this.checkSupplementInInteractions(interactionText, [ingredient]);
              
              for (const found of foundInteractions) {
                allInteractions[found.severity].push({
                  supplement: ingredient,
                  drug: drug.name,
                  summary: `${found.severity} interaction between ${ingredient} and ${drug.name}`,
                  details: found.context,
                  riskScore: found.riskScore,
                  riskLevel: found.riskLevel,
                  mechanism: found.mechanism,
                  recommendation: found.recommendation,
                  source: "FDA Drug Label",
                  isRelevant: true
                });
              }
            }
          }

          // Only add adverse events if we found real interactions or if there were actual adverse events
          if (adverseEvents.results && adverseEvents.results.length > 0) {
            const interactions = this.categorizeInteractionSeverity(
              [], // Don't use warnings that aren't specifically about the supplement
              adverseEvents.results
            );

            for (const [severity, interactionList] of Object.entries(interactions)) {
              for (const interaction of interactionList) {
                allInteractions[severity].push({
                  ...interaction,
                  supplement: ingredient,
                  drug: drug.name,
                  summary: `Adverse events reported for ${ingredient} + ${drug.name}`,
                  isRelevant: true
                });
              }
            }
          }

          await new Promise(resolve => setTimeout(resolve, 100));
          
        } catch (error) {
          console.error(`Error checking interaction between ${drug.name} and ${ingredient}:`, error);
        }
      }
    }

    return allInteractions;
  }
}

export default InteractionService;