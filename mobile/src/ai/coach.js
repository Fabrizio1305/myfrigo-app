// Logique IA du Coach nutrition : contexte complet (inventaire numéroté, repas déjà
// validés du jour, objectifs, Health Connect, consignes personnelles), conversation
// multi-tours avec photo optionnelle, et sortie structurée (réponse + proposition de
// repas optionnelle à valider par l'utilisateur). Pur et testé.
import { CATEGORIES } from "@/lib/categories";
import { summarizeDayMeals } from "../data/meals.js";
import { formatHealthContext, inferMealType } from "../platform/healthConnect.js";

const LANG_NAMES = { fr: "français", en: "English", it: "italiano", de: "Deutsch" };
const UNIT_FACTORS = { g: ["g", 1], kg: ["g", 1000], ml: ["ml", 1], cl: ["ml", 10], dl: ["ml", 100], l: ["ml", 1000], pcs: ["pcs", 1] };
const COUNT_UNIT_RE = /^(?:pcs?|u\.?|unit[eé]s?|pi[èe]ces?|st[üu]ck|stueck|pezz[oi]|sachets?|tranches?|bo[îi]tes?|paquets?|bouteilles?|pots?|capsules?|doses?|portions?|morceaux?|gousses?|feuilles?|b[âa]tons?|barres?|conserves?|bocaux|bocal|cannettes?|canettes?|tubes?|bags?|packs?|slices?|cans?|bottles?|jars?|beutel|scheiben?|dosen?|packungen?|bustine?|fette?|scatole?|lattine?)$/i;
const MEAL_TYPES = new Set(["breakfast", "lunch", "dinner", "snack", "unknown"]);
const normalizeName = (s) => String(s || "").normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");

function normalizeQty(qty, unit) {
  const n = typeof qty === "number" ? qty : parseFloat(qty);
  if (!Number.isFinite(n) || n <= 0) return null;
  const u = String(unit || "").trim().toLowerCase();
  const f = UNIT_FACTORS[u];
  if (f) return { baseQty: n * f[1], baseUnit: f[0] };
  if (COUNT_UNIT_RE.test(u)) return { baseQty: n, baseUnit: "pcs" };
  return null;
}

export const COACH_SCHEMA = {
  type: "object",
  properties: {
    reply: { type: "string" },
    meal: {
      type: ["object", "null"],
      properties: {
        name: { type: "string" },
        meal_type: { type: "string", enum: ["breakfast", "lunch", "dinner", "snack", "unknown"] },
        calories: { type: "number" },
        protein: { type: ["number", "null"] },
        carbs: { type: ["number", "null"] },
        fat: { type: ["number", "null"] },
        fiber: { type: ["number", "null"] },
        sugar: { type: ["number", "null"] },
        sodium: { type: ["number", "null"] },
        ingredients: {
          type: "array",
          items: {
            type: "object",
            properties: {
              stock: { type: ["integer", "null"] },
              name: { type: "string" },
              quantity: { type: "string" },
              qty: { type: ["number", "null"] },
              unit: { type: ["string", "null"] },
            },
            required: ["name"],
          },
        },
      },
      required: ["name", "calories"],
    },
  },
  required: ["reply"],
};

export function buildCoachSystem({
  inventory = [],
  todayMeals = [],
  previousMeals = [],
  healthContext = null,
  customPrompt = "",
  calorieGoal = null,
  proteinGoal = null,
  language = "fr",
  today = "",
  nowTime = "",
}) {
  const lang = LANG_NAMES[language] || "français";
  const invList = inventory
    .slice(0, 300)
    .filter((i) => String(i?.name || "").trim())
    .map((i, idx) => {
      const loc = CATEGORIES[i.location]?.label || i.location;
      return `${idx + 1}. ${i.name}${i.quantity ? ` (${i.quantity})` : ""} [${loc}]${i.expiry ? ` expire ${i.expiry}` : ""}`;
    })
    .join("\n");

  const summary = summarizeDayMeals(todayMeals);
  const mealsLines = todayMeals.length
    ? todayMeals.map((m) => `- ${m.name} (${m.meal_type}) : ${m.calories} kcal, P ${m.protein ?? "?"}g, G ${m.carbs ?? "?"}g, L ${m.fat ?? "?"}g`).join("\n")
    : "(aucun repas validé pour l'instant aujourd'hui)";

  const goalParts = [];
  if (calorieGoal) {
    const rem = calorieGoal - summary.calories;
    goalParts.push(`Objectif calories : ${calorieGoal} kcal (consommé : ${summary.calories} kcal, reste : ${rem} kcal)`);
  }
  if (proteinGoal) {
    const rem = Math.round((proteinGoal - summary.protein) * 10) / 10;
    goalParts.push(`Objectif protéines : ${proteinGoal} g (consommé : ${summary.protein} g, reste : ${rem} g)`);
  }

  const healthBlock = formatHealthContext(healthContext);
  const recentBlock = previousMeals.length
    ? previousMeals
        .slice(-15)
        .map((m) => `- ${m.logged_date} (${m.meal_type}) : ${m.name} (${m.calories} kcal, P ${m.protein ?? "?"}g)`)
        .join("\n")
    : "";

  const sections = [
    `Tu es un coach nutrition personnel bienveillant, précis et structuré. Réponds en ${lang}.`,
    customPrompt?.trim() ? `CONSIGNES PERSONNELLES DE L'UTILISATEUR (prioritaires) :\n${customPrompt.trim()}` : "",
    `DATE ET HEURE LOCALES : ${today}${nowTime ? ` ${nowTime}` : ""}`,
    `REPAS DÉJÀ ENREGISTRÉS AUJOURD'HUI (${summary.calories} kcal · P ${summary.protein}g · G ${summary.carbs}g · L ${summary.fat}g) :\n${mealsLines}` +
      (goalParts.length ? `\n${goalParts.join("\n")}` : ""),
    recentBlock ? `REPAS DES DERNIERS JOURS (varie les ingrédients et les sources de protéines pour éviter les répétitions) :\n${recentBlock}` : "",
    healthBlock ? `DONNÉES SANTÉ RÉCENTES (Health Connect) :\n${healthBlock}` : "",
    `INVENTAIRE DU FRIGO / PLACARD (numéroté) :\n${invList || "(inventaire vide)"}`,
    `FORMAT DE RÉPONSE (JSON strict, sans markdown autour) :\n` +
      `- "reply" : réponse structurée et actionnable en ${lang}, sans bla-bla inutile ni roman théorique. ` +
      `Pour toute recette ou idée de repas retenue : donne les ingrédients avec leurs **grammages exacts** en puces courtes, puis des **étapes numérotées séquentielles** (une action claire par étape, facile à suivre en cuisinant) et 1 à 2 phrases d'éclairage nutritionnel si pertinent. ` +
      `Ne récite pas la liste complète des calories et macronutriments dans "reply" quand "meal" est rempli (ils s'affichent déjà dans la carte sous ta réponse) ; cite un chiffre uniquement s'il éclaire une décision.\n` +
      `- "meal" : mets null si tu discutes, proposes plusieurs idées, réponds à une question, ou si l'utilisateur mentionne un repas déjà enregistré / juste pour info. ` +
      `Remplis "meal" UNIQUEMENT quand il y a un repas concret non encore enregistré à valider (repas qu'il vient de manger, photo d'assiette ou d'étiquette à logger, ou repas choisi et ajusté prêt à enregistrer). ` +
      `Calcule les calories et macros de "meal" rigoureusement en additionnant chaque ingrédient selon son grammage exact (pas d'approximation globale). ` +
      `L'utilisateur validera toujours la carte avant l'envoi vers Google Health.\n` +
      `Dans "meal" : calories (kcal), protein/carbs/fat/fiber/sugar (g), sodium (mg), meal_type (breakfast|lunch|dinner|snack|unknown). ` +
      `Dans "meal.ingredients", liste les ingrédients provenant du stock numéroté ci-dessus avec "stock" (le numéro exact, ou null si hors stock / restaurant), "name", "quantity" (ex "200g"), "qty" (nombre) et "unit" (g|kg|ml|cl|dl|l|pcs ou null).`,
  ].filter(Boolean);

  return sections.join("\n\n");
}

// Construit la requête multi-tours Gemini (les images ne sont jointes qu'au dernier message
// pour éviter de ré-envoyer des Mo à chaque tour).
export function coachRequest({
  messages = [],
  userText = "",
  image = null,
  inventory = [],
  todayMeals = [],
  previousMeals = [],
  healthContext = null,
  customPrompt = "",
  calorieGoal = null,
  proteinGoal = null,
  language = "fr",
  today = "",
  nowTime = "",
}) {
  const text = String(userText || "").trim();
  if (!text && !image) return null;
  if (text.length > 4000) throw Object.assign(new Error("text_too_long"), { code: "text_too_long" });

  const inv = (inventory || []).slice(0, 300).map((i) => ({ id: i.id, name: i.name, quantity: i.quantity || "" }));
  const system = buildCoachSystem({
    inventory,
    todayMeals,
    previousMeals,
    healthContext,
    customPrompt,
    calorieGoal,
    proteinGoal,
    language,
    today,
    nowTime,
  });

  // On garde les 12 derniers tours pour maîtriser le contexte et les jetons.
  const history = (messages || []).slice(-12).map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.role === "assistant" ? m.text : m.text || "[Photo]" }],
  }));
  const currentParts = [
    ...(image ? [{ inlineData: { mimeType: image.mimeType, data: image.data } }] : []),
    { text: text || "Analyse cette photo (repas ou étiquette nutritionnelle) et estime les calories et macros." },
  ];

  return {
    kind: "coach",
    system,
    contents: [...history, { role: "user", parts: currentParts }],
    schema: COACH_SCHEMA,
    thinking: "medium",
    maxTokens: 8192,
    inv,
  };
}

function cleanNum(v, { int = false } = {}) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return int ? Math.round(n) : Math.round(n * 10) / 10;
}

export function parseCoachResult(raw, inv = [], now = new Date()) {
  let parsed;
  try {
    const cleaned = String(raw || "").trim().replace(/^```json\s*/i, "").replace(/```$/, "").trim();
    parsed = JSON.parse(cleaned);
  } catch {
    const text = String(raw || "").trim();
    if (!text) throw Object.assign(new Error("ai_failed"), { code: "ai_failed" });
    return { reply: text, meal: null };
  }

  const reply = String(parsed?.reply || "").trim();
  if (!reply) throw Object.assign(new Error("ai_failed"), { code: "ai_failed" });

  const m = parsed?.meal;
  if (!m || typeof m !== "object" || !String(m.name || "").trim()) {
    return { reply, meal: null };
  }

  const calories = cleanNum(m.calories, { int: true });
  if (!calories || calories <= 0) {
    return { reply, meal: null };
  }

  // Correspondance sûre avec le stock (même garde-fou que checkResult : aucun déstockage ambigu).
  const matched = [];
  const seenIds = new Set();
  for (const ing of Array.isArray(m.ingredients) ? m.ingredients : []) {
    const name = String(ing?.name || "").trim();
    if (!name) continue;
    const stockIdx = Number.isInteger(ing?.stock) && ing.stock >= 1 && ing.stock <= inv.length ? ing.stock - 1 : -1;
    const proposed = stockIdx >= 0 ? inv[stockIdx] : null;
    const needle = normalizeName(proposed ? proposed.name : name);
    const candidates = inv.filter((item) => normalizeName(item.name) === needle);
    if (candidates.length === 1 && !seenIds.has(candidates[0].id)) {
      seenIds.add(candidates[0].id);
      const norm = normalizeQty(ing?.qty, ing?.unit);
      matched.push({
        inventoryId: candidates[0].id,
        inventoryName: candidates[0].name,
        recipeName: name,
        quantity: ing?.quantity ? String(ing.quantity).trim() : "",
        baseQty: norm?.baseQty ?? null,
        baseUnit: norm?.baseUnit ?? null,
        staple: false,
      });
    }
  }

  return {
    reply,
    meal: {
      name: String(m.name).trim().slice(0, 200),
      meal_type: MEAL_TYPES.has(m.meal_type) && m.meal_type !== "unknown" ? m.meal_type : inferMealType(now),
      calories,
      protein: cleanNum(m.protein),
      carbs: cleanNum(m.carbs),
      fat: cleanNum(m.fat),
      fiber: cleanNum(m.fiber),
      sugar: cleanNum(m.sugar),
      sodium: cleanNum(m.sodium),
      matched,
    },
  };
}
