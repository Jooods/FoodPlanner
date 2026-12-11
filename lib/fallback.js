function scoreProduct(product, fatPreference, remainingCalories) {
  let score = 0;
  if (product.price === null || product.price < 0) score -= 50;
  if (product.calories && remainingCalories > 0) {
    const closeness = Math.abs(product.calories - remainingCalories / 3);
    score -= closeness / 20;
  }
  if (fatPreference === "low" && product.fatBand === "low") score += 8;
  if (fatPreference === "mid" && product.fatBand === "mid") score += 8;
  if (fatPreference === "high" && product.fatBand === "high") score += 8;
  if (product.protein) score += Math.min(product.protein, 20) / 5;
  return score;
}

function pickMeal(pool, usedNames, calorieSlice, budgetSlice, fatPreference, titleHint) {
  const candidates = pool
    .filter((item) => !usedNames.has(item.name))
    .sort((a, b) => scoreProduct(b, fatPreference, calorieSlice) - scoreProduct(a, fatPreference, calorieSlice));

  const items = [];
  let calories = 0;
  let cost = 0;
  for (const product of candidates) {
    if (items.length >= 3) break;
    const price = product.price || 0;
    if (budgetSlice > 0 && cost + price > budgetSlice && items.length) continue;
    items.push({
      id: product.id,
      name: product.name,
      location: product.location || "",
      qty: 1,
      unit: product.unit,
      price,
      calories: product.calories || 0,
      fat: product.fat || 0,
      protein: product.protein || 0,
      carbs: product.carbs || 0
    });
    usedNames.add(product.name);
    calories += product.calories || 0;
    cost += price;
    if (calories >= calorieSlice * 0.7) break;
  }

  return {
    title: titleHint,
    items,
    why: "Selected from your catalog to fit budget, allergy filter, and fat preference."
  };
}

function fallbackPlan({ products, profile, nutrition, dailyBudget }) {
  const used = new Set();
  const days = [];
  for (let day = 1; day <= profile.days; day += 1) {
    days.push({
      day,
      meals: {
        breakfast: pickMeal(products, used, nutrition.calories * 0.3, dailyBudget * 0.3, profile.fatPreference, "Breakfast plate"),
        lunch: pickMeal(products, used, nutrition.calories * 0.4, dailyBudget * 0.4, profile.fatPreference, "Lunch plate"),
        dinner: pickMeal(products, used, nutrition.calories * 0.3, dailyBudget * 0.3, profile.fatPreference, "Dinner plate")
      }
    });
    if (used.size > products.length * 0.8) used.clear();
  }
  return {
    notes: "Gemini was unavailable, so this plan was assembled directly from your food_products table.",
    fallback: true,
    days
  };
}

module.exports = { fallbackPlan };
