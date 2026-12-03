import { extractJson } from "@/lib/extractJson";

const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value, max, required = false) => typeof value === "string" && value.length <= max && (!required || !!value.trim());

export function validateTextOutput(value) {
  if (!text(value, 64000, true)) throw new Error("llm_invalid_output");
  return value.trim();
}

export function parseItemsOutput(raw) {
  const parsed = extractJson(validateTextOutput(raw));
  if (!object(parsed) || !Array.isArray(parsed.items) || parsed.items.length > 300 ||
    parsed.items.some((item) => !object(item) || !text(item.name, 120, true) ||
      !text(item.quantity, 40) || !["frigo", "congelateur", "placard"].includes(item.location) ||
      (item.action !== undefined && !["add", "remove"].includes(item.action)))) {
    throw new Error("llm_invalid_output");
  }
  // Date fields deliberately retain the routes' existing cleanup/estimation rules.
  return parsed.items;
}

export function parseIngredientsOutput(raw, stockCount) {
  const parsed = extractJson(validateTextOutput(raw));
  if (!object(parsed) || !Array.isArray(parsed.ingredients) || parsed.ingredients.length > 300 ||
    parsed.ingredients.some((item) => !object(item) || !text(item.name, 120, true) ||
      !text(item.quantity, 40) || typeof item.staple !== "boolean" ||
      !(item.qty === null || (typeof item.qty === "number" && Number.isFinite(item.qty) && item.qty > 0 && Number.isFinite(item.qty * 1000))) ||
      ![null, "g", "kg", "ml", "cl", "dl", "l", "pcs"].includes(item.unit) ||
      !(item.stock === null || (Number.isInteger(item.stock) && item.stock >= 1 && item.stock <= stockCount)))) {
    throw new Error("llm_invalid_output");
  }
  return parsed.ingredients.map(({ name, quantity, qty, unit, staple, stock }) => ({ name, quantity, qty, unit, staple, stock }));
}

// Reject rather than silently remove persisted preferences (including health notes).
// These checks run at use time, also covering direct writes bypassing settings PUT.
export function validatePromptSettings(settings) {
  const s = settings || {};
  for (const [key, max] of Object.entries({ nutrition_profile: 2000, custom_prompt: 1000, language: 40, llm_model_fast: 120, llm_model_smart: 120 })) {
    if (s[key] != null && !text(s[key], max)) throw new Error("invalid_prompt_settings");
  }
  if (s.preferred_cuisines != null && (!Array.isArray(s.preferred_cuisines) || s.preferred_cuisines.length > 30 ||
    s.preferred_cuisines.some((c) => !text(c, 40)))) throw new Error("invalid_prompt_settings");
  if (s.recipe_options != null && (!object(s.recipe_options) || JSON.stringify(s.recipe_options).length > 4000)) {
    throw new Error("invalid_prompt_settings");
  }
  if (s.profile_structured != null) {
    const p = s.profile_structured;
    if (!object(p) || JSON.stringify(p).length > 4000 ||
      (p.notes != null && !text(p.notes, 1000)) ||
      (p.diet != null && (!Array.isArray(p.diet) || p.diet.length > 20 || p.diet.some((d) => !text(d, 40)))) ||
      ["sex", "age", "height", "weight", "weight_goal", "activity"].some((k) =>
        p[k] != null && !(text(p[k], 120) || (typeof p[k] === "number" && Number.isFinite(p[k]))))) {
      throw new Error("invalid_prompt_settings");
    }
  }
  return s;
}

export function validateCheckInventory(inventory) {
  if (!Array.isArray(inventory) || inventory.length > 300 || inventory.some((i) =>
    !object(i) || !text(i.name, 120, true))) throw new Error("invalid_prompt_inventory");
  return inventory;
}
