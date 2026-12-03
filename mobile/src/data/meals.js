// Journal local des repas validés par le coach nutrition.
// Sert à garder la mémoire de la journée (calories + macros déjà consommées)
// entre deux échanges et à tracer la synchronisation Health Connect.
import { localDate, newId, nowIso } from "./rows.js";

export const MEAL_TYPES = ["breakfast", "lunch", "dinner", "snack", "unknown"];

function cleanNum(v, { int = false } = {}) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return int ? Math.round(n) : Math.round(n * 10) / 10;
}

export async function listMealsForDate(db, date = localDate()) {
  return db.query(
    "select * from meal_logs where logged_date = ? order by created_at asc",
    [date],
  );
}

export async function addMealLog(db, meal) {
  const row = {
    id: newId(),
    logged_date: typeof meal?.logged_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(meal.logged_date) ? meal.logged_date : localDate(),
    meal_type: MEAL_TYPES.includes(meal?.meal_type) ? meal.meal_type : "unknown",
    name: String(meal?.name || "").trim().slice(0, 200) || "Repas",
    calories: cleanNum(meal?.calories, { int: true }) ?? 0,
    protein: cleanNum(meal?.protein),
    carbs: cleanNum(meal?.carbs),
    fat: cleanNum(meal?.fat),
    fiber: cleanNum(meal?.fiber),
    sugar: cleanNum(meal?.sugar),
    sodium: cleanNum(meal?.sodium),
    health_connect_id: meal?.health_connect_id ? String(meal.health_connect_id).slice(0, 120) : null,
    created_at: nowIso(),
  };
  await db.transaction(async () => {
    await db.run(
      `insert into meal_logs (id, logged_date, meal_type, name, calories, protein, carbs, fat, fiber, sugar, sodium, health_connect_id, created_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.id, row.logged_date, row.meal_type, row.name, row.calories,
        row.protein, row.carbs, row.fat, row.fiber, row.sugar, row.sodium,
        row.health_connect_id, row.created_at,
      ],
    );
  });
  return row;
}

export async function deleteMealLog(db, id) {
  await db.transaction(async () => {
    await db.run("delete from meal_logs where id = ?", [id]);
  });
}

export function summarizeDayMeals(meals) {
  const list = Array.isArray(meals) ? meals : [];
  const sum = (field) => Math.round(list.reduce((acc, m) => acc + (Number(m?.[field]) || 0), 0) * 10) / 10;
  return {
    count: list.length,
    calories: Math.round(sum("calories")),
    protein: sum("protein"),
    carbs: sum("carbs"),
    fat: sum("fat"),
    fiber: sum("fiber"),
  };
}
