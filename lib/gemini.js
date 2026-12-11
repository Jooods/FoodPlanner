const GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

function extractJson(text) {
  if (!text) throw new Error("Gemini returned an empty response.");
  const cleaned = text.replace(/```json/gi, "```").trim();
  const fenced = cleaned.match(/```([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : cleaned;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("Gemini did not return JSON.");
  return JSON.parse(candidate.slice(start, end + 1));
}

async function generateMealPlan({ apiKey, model, profile, products, nutrition, dailyBudget }) {
  const catalog = products.slice(0, 250);
  const prompt = `You are a Filipino registered-dietitian meal planner.
Build a ${profile.days}-day meal plan with breakfast, lunch, and dinner each day.

USER
- Budget: PHP ${profile.budget} total for ${profile.days} days (about PHP ${dailyBudget} per day)
- Allergy / foods to avoid: ${profile.allergy || "none"}
- Fat preference: ${profile.fatPreference} fat
- Age: ${profile.age}
- Weight: ${profile.weightKg} kg
- Height: ${profile.heightCm} cm
- Sex: ${profile.sex || "unspecified"}
- Daily calorie target: about ${nutrition.calories} kcal
- BMI: ${nutrition.bmi} (${nutrition.bmiCategory})

RULES
1. Use ONLY foods from CATALOG. Copy id, name, and location exactly. Do not invent products.
2. Spend PHP 200-250 per day. Total must stay between PHP ${profile.days * 200} and PHP ${profile.days * 250}. Each day's meal cost should land in that daily range.
3. Respect allergy: never include matching allergens or ingredients.
4. Match fat preference using catalog fatBand when possible.
5. 3 meals/day for every day from 1 to ${profile.days}. Vary meals across days.
6. Quantities must be realistic grocery servings (1-3 units).
7. Prices are in Philippine pesos. Multiply unit price by qty for item cost.
8. Return JSON only, no markdown.

CATALOG (JSON):
${JSON.stringify(catalog)}

JSON SHAPE:
{
  "notes": "short advice",
  "days": [
    {
      "day": 1,
      "meals": {
        "breakfast": {
          "title": "string",
          "items": [{"id":"catalog id","name":"exact food_product name","location":"exact aisle/location","qty":1,"unit":"serving","price":0,"calories":0,"fat":0,"protein":0,"carbs":0}],
          "why": "one sentence"
        },
        "lunch": { "title": "string", "items": [], "why": "" },
        "dinner": { "title": "string", "items": [], "why": "" }
      }
    }
  ]
}`;

  const url = `${GEMINI_ENDPOINT}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 8192,
        responseMimeType: "application/json"
      }
    })
  });

  const payload = await response.json();
  if (!response.ok) {
    const message = payload?.error?.message || JSON.stringify(payload);
    throw new Error(`Gemini error: ${message}`);
  }

  const text = payload?.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "";
  return extractJson(text);
}

module.exports = { generateMealPlan };
