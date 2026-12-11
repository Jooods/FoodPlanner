require("dotenv").config();
const path = require("path");
const express = require("express");
const { createClient } = require("@supabase/supabase-js");
const {
  normalizeProduct,
  fatPreferenceMatches,
  allergyMatches,
  compactProduct,
  fetchAllRows
} = require("./lib/catalog");
const { bmi, bmiCategory, calorieTarget } = require("./lib/nutrition");
const { generateMealPlan } = require("./lib/gemini");
const { fallbackPlan } = require("./lib/fallback");
const { validateBudget } = require("./lib/budget");

const PORT = Number(process.env.PORT) || 3000;
const SUPABASE_URL = (process.env.SUPABASE_URL || "").trim();
const SUPABASE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
const TABLE = process.env.SUPABASE_TABLE || "food_products";
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || "").trim();
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
});

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

let catalogCache = { at: 0, products: [], columns: [], error: null };

async function loadCatalog(force = false) {
  const fresh = Date.now() - catalogCache.at < 60_000;
  if (!force && catalogCache.products.length && fresh) return catalogCache;

  try {
    const rows = await fetchAllRows(supabase, TABLE);
    const products = rows.map((row, index) => normalizeProduct(row, index));
    catalogCache = {
      at: Date.now(),
      products,
      columns: rows[0] ? Object.keys(rows[0]) : [],
      error: null
    };
  } catch (error) {
    catalogCache = {
      at: Date.now(),
      products: [],
      columns: [],
      error: humanizeSupabaseError(error)
    };
  }
  return catalogCache;
}

function humanizeSupabaseError(error) {
  const cause = error?.cause ? `${error.cause.code || ""} ${error.cause.message || ""}` : "";
  const message = `${error?.message || error} ${cause}`;
  if (/ENOTFOUND|getaddrinfo|Could not resolve|fetch failed/i.test(message) || error?.code === "ENOTFOUND") {
    return `Cannot reach ${SUPABASE_URL}. That host does not exist. Open Supabase Dashboard → Project Settings → Data API and paste the real Project URL into .env as SUPABASE_URL. It looks like https://abcdefghijklmnop.supabase.co — not the project name FoodBev.`;
  }
  return error?.message || String(error);
}

function totalsForPlan(plan) {
  let totalCost = 0;
  let totalCalories = 0;
  const days = (plan.days || []).map((day) => {
    let dayCost = 0;
    let dayCalories = 0;
    const meals = {};
    for (const [slot, meal] of Object.entries(day.meals || {})) {
      const items = (meal.items || []).map((item) => {
        const qty = Number(item.qty) || 1;
        const price = Number(item.price) || 0;
        const calories = Number(item.calories) || 0;
        const cost = price * qty;
        return { ...item, qty, cost, calories: calories * qty };
      });
      const mealCost = items.reduce((sum, item) => sum + item.cost, 0);
      const mealCalories = items.reduce((sum, item) => sum + item.calories, 0);
      dayCost += mealCost;
      dayCalories += mealCalories;
      meals[slot] = { ...meal, items, cost: mealCost, calories: mealCalories };
    }
    totalCost += dayCost;
    totalCalories += dayCalories;
    return { ...day, meals, dayCost, dayCalories };
  });
  return { ...plan, days, totalCost, totalCalories };
}

function attachCatalogFacts(plan, products) {
  const byId = new Map(products.map((item) => [String(item.id), item]));
  const byName = new Map(products.map((item) => [item.name.toLowerCase(), item]));
  for (const day of plan.days || []) {
    for (const meal of Object.values(day.meals || {})) {
      meal.items = (meal.items || []).map((item) => {
        const match = byId.get(String(item.id)) || byName.get(String(item.name || "").toLowerCase());
        if (!match) return { ...item, fromCatalog: false };
        return {
          ...item,
          id: match.id,
          name: match.name,
          location: match.location || item.location || "",
          unit: item.unit || match.unit,
          price: match.price ?? item.price,
          calories: match.calories ?? item.calories,
          fat: match.fat ?? item.fat,
          protein: match.protein ?? item.protein,
          carbs: match.carbs ?? item.carbs,
          fromCatalog: true
        };
      });
    }
  }
  return plan;
}

app.get("/api/health", async (_req, res) => {
  const catalog = await loadCatalog(true);
  res.json({
    ok: !catalog.error,
    supabaseUrl: SUPABASE_URL,
    table: TABLE,
    productCount: catalog.products.length,
    columns: catalog.columns,
    geminiModel: GEMINI_MODEL,
    error: catalog.error
  });
});

app.get("/api/products", async (_req, res) => {
  const catalog = await loadCatalog();
  if (catalog.error) return res.status(502).json({ error: catalog.error });
  res.json({
    count: catalog.products.length,
    columns: catalog.columns,
    sample: catalog.products.slice(0, 12).map(compactProduct)
  });
});

app.post("/api/plan", async (req, res) => {
  try {
    const budget = Number(req.body.budget);
    const days = Math.max(1, Math.min(14, Number(req.body.days) || 1));
    const age = Number(req.body.age);
    const weightKg = Number(req.body.weightKg);
    const heightCm = Number(req.body.heightCm);
    const allergy = String(req.body.allergy || "").trim();
    const fatPreference = String(req.body.fatPreference || "mid").toLowerCase();
    const sex = String(req.body.sex || "").trim();

    const budgetCheck = validateBudget(budget, days);
    if (!budgetCheck.ok) {
      return res.status(400).json({ error: budgetCheck.error, limits: budgetCheck.limits });
    }
    if (![age, weightKg, heightCm].every((n) => Number.isFinite(n) && n > 0)) {
      return res.status(400).json({ error: "Enter valid age, weight (kg), and height (cm)." });
    }
    if (!["low", "mid", "high"].includes(fatPreference)) {
      return res.status(400).json({ error: "Fat preference must be low, mid, or high." });
    }

    const catalog = await loadCatalog();
    if (catalog.error) return res.status(502).json({ error: catalog.error });
    if (!catalog.products.length) {
      return res.status(404).json({ error: `No rows found in ${TABLE}.` });
    }

    const filtered = catalog.products.filter(
      (product) => allergyMatches(product, allergy) && fatPreferenceMatches(product, fatPreference)
    );
    const usable = (filtered.length >= 6 ? filtered : catalog.products).filter((product) => product.name);
    if (!usable.length) {
      return res.status(400).json({ error: "No catalog foods left after allergy and fat filters." });
    }

    const nutrition = {
      bmi: bmi(weightKg, heightCm),
      bmiCategory: bmiCategory(bmi(weightKg, heightCm)),
      calories: calorieTarget({ age, weightKg, heightCm, sex })
    };
    const profile = { budget, days, age, weightKg, heightCm, allergy, fatPreference, sex };
    const dailyBudget = Number((budget / days).toFixed(2));

    let plan;
    let source = "gemini";
    try {
      plan = await generateMealPlan({
        apiKey: GEMINI_API_KEY,
        model: GEMINI_MODEL,
        profile,
        products: usable.map(compactProduct),
        nutrition,
        dailyBudget
      });
    } catch (error) {
      source = "catalog-fallback";
      plan = fallbackPlan({ products: usable, profile, nutrition, dailyBudget });
      plan.notes = `${plan.notes} Gemini said: ${error.message}`;
    }

    plan = totalsForPlan(attachCatalogFacts(plan, catalog.products));
    res.json({
      source,
      model: GEMINI_MODEL,
      profile,
      nutrition,
      dailyBudget,
      catalog: {
        total: catalog.products.length,
        used: usable.length,
        columns: catalog.columns
      },
      plan
    });
  } catch (error) {
    res.status(500).json({ error: error.message || "Could not generate a meal plan." });
  }
});

app.listen(PORT, () => {
  console.log(`Budget Meal Planner running at http://localhost:${PORT}`);
  console.log(`Gemini model (free-tier Flash Lite): ${GEMINI_MODEL}`);
  loadCatalog(true).then((catalog) => {
    if (catalog.error) {
      console.error("Supabase catalog error:", catalog.error);
    } else {
      console.log(`Loaded ${catalog.products.length} rows from ${TABLE}`);
      if (catalog.columns.length) console.log("Columns:", catalog.columns.join(", "));
    }
  });
});
