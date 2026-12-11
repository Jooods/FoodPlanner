function pick(row, names) {
  const keys = Object.keys(row);
  for (const name of names) {
    if (row[name] !== undefined && row[name] !== null && row[name] !== "") {
      return row[name];
    }
    const wanted = name.toLowerCase().replace(/[\s_]+/g, "");
    const match = keys.find((key) => key.toLowerCase().replace(/[\s_]+/g, "") === wanted);
    if (match && row[match] !== undefined && row[match] !== null && row[match] !== "") {
      return row[match];
    }
  }
  return null;
}

function toNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const cleaned = String(value).replace(/[₱,\s]/g, "").replace(/php/gi, "");
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

function toText(value) {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value).trim();
}

function fatBand(fatG, calories) {
  if (fatG === null || calories === null || calories <= 0) return "unknown";
  const pct = ((fatG * 9) / calories) * 100;
  if (pct < 20) return "low";
  if (pct <= 35) return "mid";
  return "high";
}

function normalizeProduct(row, index) {
  const id = toText(pick(row, ["product_id", "id", "sku", "code"])) || `row-${index}`;
  const name = toText(
    pick(row, [
      "food_product",
      "product_name",
      "food_name",
      "item_name",
      "name",
      "product",
      "item",
      "title"
    ])
  );
  const location = toText(
    pick(row, ["location", "aisle", "store_location", "store", "section"])
  );
  const category = toText(pick(row, ["category", "food_category", "type", "diet_tags"]));
  const brand = toText(pick(row, ["brand", "manufacturer"]));
  const unit = toText(pick(row, ["unit", "typical_serving", "serving_size", "pack_size"])) || "serving";
  const packSize = toNumber(pick(row, ["pack_size", "typical_serving"]));
  const servingsPerPack = toNumber(pick(row, ["servings_per_pack", "quantity_packs"]));
  const price = toNumber(
    pick(row, ["estimated_price_php", "price_per_serving_php", "price", "unit_price", "cost"])
  );
  const calories = toNumber(pick(row, ["calories_kcal", "calories", "kcal", "energy"]));
  const fat = toNumber(pick(row, ["fat_g", "fat", "total_fat"]));
  const protein = toNumber(pick(row, ["protein_g", "protein"]));
  const carbs = toNumber(pick(row, ["carbohydrates_g", "carbs", "carbohydrate"]));
  const fiber = toNumber(pick(row, ["fiber_g", "fiber"]));
  const sugar = toNumber(pick(row, ["sugar_g", "sugar"]));
  const sodium = toNumber(pick(row, ["sodium_mg", "sodium"]));
  const allergens = toText(
    pick(row, ["allergen_notes", "allergens", "allergy", "allergen_info"])
  );
  const dietTags = toText(pick(row, ["diet_tags"]));
  const storage = toText(pick(row, ["storage"]));

  return {
    id,
    name: name || id || `Unnamed product ${index + 1}`,
    location,
    brand,
    category,
    unit,
    packSize,
    servingsPerPack,
    price,
    calories,
    fat,
    protein,
    carbs,
    fiber,
    sugar,
    sodium,
    allergens,
    dietTags,
    storage,
    fatBand: fatBand(fat, calories)
  };
}

function fatPreferenceMatches(product, preference) {
  if (!preference || preference === "any") return true;
  if (product.fatBand === "unknown") return true;
  if (preference === "low") return product.fatBand === "low";
  if (preference === "mid") return product.fatBand === "mid" || product.fatBand === "low";
  if (preference === "high") return product.fatBand === "high" || product.fatBand === "mid";
  return true;
}

function allergyMatches(product, allergyText) {
  const allergy = (allergyText || "").trim().toLowerCase();
  if (!allergy || allergy === "none" || allergy === "n/a" || allergy === "no") return true;
  const tokens = allergy
    .split(/[,;/]| and /i)
    .map((part) => part.trim())
    .filter((part) => part && part !== "none");
  if (!tokens.length) return true;
  const haystack = `${product.name} ${product.category} ${product.allergens} ${product.dietTags}`.toLowerCase();
  return !tokens.some((token) => haystack.includes(token));
}

function compactProduct(product) {
  return {
    id: product.id,
    name: product.name,
    location: product.location || undefined,
    category: product.category || undefined,
    unit: product.unit,
    price: product.price,
    calories: product.calories,
    fat: product.fat,
    protein: product.protein,
    carbs: product.carbs,
    allergens: product.allergens || undefined,
    fatBand: product.fatBand
  };
}

async function fetchAllRows(supabase, table) {
  const pageSize = 1000;
  const rows = [];
  for (let from = 0; from < 10000; from += pageSize) {
    const to = from + pageSize - 1;
    const { data, error } = await supabase.from(table).select("*").range(from, to);
    if (error) throw error;
    if (!data || !data.length) break;
    rows.push(...data);
    if (data.length < pageSize) break;
  }
  return rows;
}

module.exports = {
  normalizeProduct,
  fatPreferenceMatches,
  allergyMatches,
  compactProduct,
  fetchAllRows
};
