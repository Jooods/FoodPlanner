const DAILY_MIN = 200;
const DAILY_MAX = 250;

function budgetLimits(days) {
  const safeDays = Math.max(1, Math.min(14, Number(days) || 1));
  return {
    days: safeDays,
    dailyMin: DAILY_MIN,
    dailyMax: DAILY_MAX,
    min: safeDays * DAILY_MIN,
    max: safeDays * DAILY_MAX
  };
}

function validateBudget(budget, days) {
  const limits = budgetLimits(days);
  if (!Number.isFinite(budget)) {
    return { ok: false, error: "Enter a budget in pesos.", limits };
  }
  if (budget < limits.min || budget > limits.max) {
    return {
      ok: false,
      error: `For ${limits.days} day${limits.days === 1 ? "" : "s"}, the total budget must be ₱${limits.min}–₱${limits.max} (₱${limits.dailyMin}–₱${limits.dailyMax} per day).`,
      limits
    };
  }
  return { ok: true, limits };
}

module.exports = { DAILY_MIN, DAILY_MAX, budgetLimits, validateBudget };
