const DAILY_MIN = 200;
const DAILY_MAX = 250;
const statusEl = document.getElementById("status");
const form = document.getElementById("planner-form");
const result = document.getElementById("result");
const submitBtn = document.getElementById("submit-btn");
const daysInput = document.getElementById("days-input");
const budgetInput = document.getElementById("budget-input");
const budgetRange = document.getElementById("budget-range");
const budgetPrefix = budgetInput.closest(".prefix");

function budgetLimits(days) {
  const safeDays = Math.max(1, Math.min(14, Number(days) || 1));
  return { days: safeDays, min: safeDays * DAILY_MIN, max: safeDays * DAILY_MAX };
}

function updateBudgetLimits() {
  const { days, min, max } = budgetLimits(daysInput.value);
  budgetInput.min = min;
  budgetInput.max = max;
  budgetInput.placeholder = String(min);
  budgetRange.textContent = `For ${days} day${days === 1 ? "" : "s"}, enter ₱${min}–₱${max} (₱${DAILY_MIN}–₱${DAILY_MAX} per day).`;
  const budget = Number(budgetInput.value);
  const outOfRange = budgetInput.value !== "" && (budget < min || budget > max);
  budgetRange.classList.toggle("invalid", outOfRange);
  budgetPrefix.classList.toggle("invalid", outOfRange);
  if (outOfRange) {
    budgetInput.setCustomValidity(`Total budget must be ₱${min}–₱${max} for ${days} day${days === 1 ? "" : "s"}.`);
  } else {
    budgetInput.setCustomValidity("");
  }
}

function peso(n) {
  return `₱${Number(n || 0).toLocaleString("en-PH", { maximumFractionDigits: 2 })}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function checkHealth() {
  try {
    const res = await fetch("/api/health");
    const data = await res.json();
    if (data.ok) {
      statusEl.className = "status ok";
      statusEl.textContent = `${data.productCount} foods ready · ${data.geminiModel}`;
    } else {
      statusEl.className = "status bad";
      statusEl.textContent = data.error || "Catalog is offline.";
    }
  } catch (error) {
    statusEl.className = "status bad";
    statusEl.textContent = error.message;
  }
}

function mealHtml(slot, meal) {
  const items = (meal?.items || [])
    .map(
      (item) => `<li>
        <span class="item-name"><strong>${escapeHtml(item.name)}</strong> · ${escapeHtml(item.qty)} ${escapeHtml(item.unit || "")}</span>
        ${item.location ? `<span class="location">📍 ${escapeHtml(item.location)}</span>` : ""}
        <span class="meta">${peso(item.cost)} · ${Math.round(item.calories || 0)} kcal</span>
      </li>`
    )
    .join("");
  return `<article class="meal ${slot.toLowerCase()}">
    <span class="badge">${escapeHtml(slot)}</span>
    <h4>${escapeHtml(meal?.title || slot)}</h4>
    <ul>${items || "<li>No items</li>"}</ul>
    <p class="meta">${peso(meal?.cost)} · ${Math.round(meal?.calories || 0)} kcal</p>
    <p class="why">${escapeHtml(meal?.why || "")}</p>
  </article>`;
}

function renderPlan(data) {
  const over = data.plan.totalCost > data.profile.budget;
  const days = data.plan.days || [];
  result.className = "result";
  result.innerHTML = `
    <div class="summary">
      <div class="stat"><span>BMI</span><strong>${escapeHtml(data.nutrition.bmi)} ${escapeHtml(data.nutrition.bmiCategory)}</strong></div>
      <div class="stat"><span>Daily calories</span><strong>${escapeHtml(data.nutrition.calories)} kcal</strong></div>
      <div class="stat"><span>Daily budget</span><strong>${peso(data.dailyBudget)}</strong></div>
      <div class="stat"><span>Plan cost</span><strong class="${over ? "over" : ""}">${peso(data.plan.totalCost)}</strong></div>
      <div class="stat"><span>Foods used</span><strong>${escapeHtml(data.catalog.used)} / ${escapeHtml(data.catalog.total)}</strong></div>
    </div>
    ${data.plan.notes ? `<p class="notes">${escapeHtml(data.plan.notes)}</p>` : ""}
    <div class="day-nav" role="tablist">
      ${days
        .map(
          (day, index) =>
            `<button type="button" class="${index === 0 ? "active" : ""}" data-day="${day.day}" role="tab">Day ${day.day}</button>`
        )
        .join("")}
    </div>
    ${days
      .map(
        (day, index) => `<section class="day ${index === 0 ? "active" : ""}" data-day-panel="${day.day}">
          <h3>Day ${day.day} · ${peso(day.dayCost)} · ${Math.round(day.dayCalories)} kcal</h3>
          <div class="meals">
            ${mealHtml("Breakfast", day.meals.breakfast)}
            ${mealHtml("Lunch", day.meals.lunch)}
            ${mealHtml("Dinner", day.meals.dinner)}
          </div>
        </section>`
      )
      .join("")}
  `;

  result.querySelectorAll(".day-nav button").forEach((button) => {
    button.addEventListener("click", () => {
      const day = button.dataset.day;
      result.querySelectorAll(".day-nav button").forEach((el) => el.classList.toggle("active", el === button));
      result.querySelectorAll(".day").forEach((panel) => {
        panel.classList.toggle("active", panel.dataset.dayPanel === day);
      });
    });
  });
}

daysInput.addEventListener("input", updateBudgetLimits);
budgetInput.addEventListener("input", updateBudgetLimits);
updateBudgetLimits();

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  updateBudgetLimits();
  if (!form.reportValidity()) return;
  submitBtn.disabled = true;
  submitBtn.textContent = "Building your plan…";
  result.hidden = false;
  result.className = "result loading";
  result.innerHTML = `<div class="loader"></div><p>Reading your catalog and asking Gemini…</p>`;
  result.scrollIntoView({ behavior: "smooth", block: "start" });

  const body = Object.fromEntries(new FormData(form).entries());
  body.budget = Number(body.budget);
  body.days = Number(body.days);
  body.age = Number(body.age);
  body.weightKg = Number(body.weightKg);
  body.heightCm = Number(body.heightCm);

  try {
    const res = await fetch("/api/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Plan failed");
    renderPlan(data);
  } catch (error) {
    result.className = "result";
    result.innerHTML = `<p class="over">${escapeHtml(error.message)}</p>`;
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "Generate my meal plan";
  }
});

checkHealth();
