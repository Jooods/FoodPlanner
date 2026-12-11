function bmi(weightKg, heightCm) {
  const heightM = heightCm / 100;
  if (!heightM) return 0;
  return Number((weightKg / (heightM * heightM)).toFixed(1));
}

function bmiCategory(value) {
  if (value < 18.5) return "Underweight";
  if (value < 25) return "Normal";
  if (value < 30) return "Overweight";
  return "Obese";
}

function calorieTarget({ age, weightKg, heightCm, sex }) {
  const s = (sex || "").toLowerCase();
  const male = 10 * weightKg + 6.25 * heightCm - 5 * age + 5;
  const female = 10 * weightKg + 6.25 * heightCm - 5 * age - 161;
  let bmr = (male + female) / 2;
  if (s === "male" || s === "m") bmr = male;
  if (s === "female" || s === "f") bmr = female;
  const tdee = bmr * 1.375;
  return Math.round(tdee);
}

module.exports = { bmi, bmiCategory, calorieTarget };
