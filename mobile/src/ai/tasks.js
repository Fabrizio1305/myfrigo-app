// Les quatre tâches IA de MyFrigo, préparées et vérifiées DANS l'app (usage personnel, 23/10) :
// l'app appelle Gemini avec la clé de l'utilisateur (platform/gemini.js), sans serveur ni quota.
// Consignes, schémas et contrôles de sortie sont ceux du site (lib/systemPrompt.js,
// lib/llm/schemas.js, lib/llm/validation.js) ; la préparation et le nettoyage reprennent
// app/api/{parse,scan,recipes,saved-recipes/check}/route.js. Tout ici est pur et testé.
import { ITEMS_SCHEMA, INGREDIENTS_SCHEMA } from "@/lib/llm/schemas";
import { parseSystem, buildRecipeSystem, EXPIRY_ESTIMATE_PROMPT } from "@/lib/systemPrompt";
import { parseItemsOutput, parseIngredientsOutput, validateTextOutput } from "@/lib/llm/validation";
import { CATEGORIES } from "@/lib/categories";
import { cuisineLabel } from "@/lib/cuisines";
import { MOMENT_PROMPT, MOMENT_IDS } from "@/lib/moments";
import { addDays } from "../data/rows.js";

const LOCATIONS = new Set(["frigo", "congelateur", "placard"]);
const LANG_NAMES = { fr: "français", en: "English", it: "italiano", de: "Deutsch" };
export const MAX_TEXT_LENGTH = 4000;
export const MAX_RECIPE_LENGTH = 8000;

// Articles proposés par l'IA → articles prêts pour le stock. Pas de date lisible : la date est
// calculée depuis l'estimation en jours (jamais l'inverse) et marquée « estimée ».
export function cleanItems(items, today, { forceAdd = false } = {}) {
  return items
    .map((i) => {
      const expiry = typeof i?.expiry === "string" && /^\d{4}-\d{2}-\d{2}$/.test(i.expiry) ? i.expiry : null;
      const days = Number.isInteger(i?.expiry_days_estimate) ? i.expiry_days_estimate : null;
      const estimated = !expiry && days !== null && days > 0 && days <= 730;
      return {
        name: String(i?.name || "").trim(),
        quantity: i?.quantity ? String(i.quantity).trim() : "",
        location: LOCATIONS.has(i?.location) ? i.location : "placard",
        expiry: estimated ? addDays(today, days) : expiry,
        expiry_estimated: estimated,
        // Retrait dicté seulement s'il est explicite ; une photo n'exprime jamais un retrait.
        action: !forceAdd && i?.action === "remove" ? "remove" : "add",
      };
    })
    .filter((i) => i.name);
}

// ── Dictée ou texte libre → articles ──
export function parseRequest(text, today) {
  const t = String(text || "").trim();
  if (!t) return null;
  if (t.length > MAX_TEXT_LENGTH) throw Object.assign(new Error("text_too_long"), { code: "text_too_long" });
  return { kind: "parse", system: parseSystem(today), prompt: t, schema: ITEMS_SCHEMA, thinking: "minimal" };
}

export const parseResult = (raw, today) => cleanItems(parseItemsOutput(raw), today);

// ── Photo d'un ticket ou d'articles → articles ──
export function scanSystem(mode, language) {
  const lang = LANG_NAMES[language] || "français";
  const common =
    "Réponds UNIQUEMENT avec du JSON valide, sans markdown : " +
    '{"items":[{"name":"...","quantity":"...","location":"frigo|congelateur|placard","expiry":null,"expiry_days_estimate":null}]}\n' +
    `- name : nom d'aliment simple et lisible, en ${lang} (ex "tomates", "lait entier").\n` +
    '- quantity : quantité utile pour un stock de cuisine ("500g", "1l", "6"…), "" si inconnue.\n' +
    '- location : "congelateur" pour les surgelés, "frigo" pour les produits frais (laitages, viande, poisson, légumes fragiles), "placard" sinon.\n' +
    "- expiry : date limite au format YYYY-MM-DD UNIQUEMENT si elle est lisible sur l'image, sinon null.\n" +
    EXPIRY_ESTIMATE_PROMPT + "\n" +
    "N'invente rien : n'inclus que ce qui est réellement visible ou lisible sur l'image (l'estimation de durée est la seule exception autorisée).";
  if (mode === "receipt") {
    return (
      "Tu lis la photo d'un ticket de caisse. Extrais uniquement les ALIMENTS et boissons " +
      "(ignore les prix, totaux, rabais, sacs, produits ménagers et non alimentaires). " +
      "Déchiffre les libellés abrégés du ticket en noms de produits compréhensibles.\n" + common
    );
  }
  return (
    "Tu identifies les aliments visibles sur une photo (courses posées sur une table, contenu d'un frigo ou d'un placard, produit unique…). " +
    "Un item par produit distinct.\n" + common
  );
}

export function scanRequest(mode, language, image) {
  const receipt = mode === "receipt";
  return {
    kind: "vision",
    system: scanSystem(receipt ? "receipt" : "items", language),
    prompt: receipt ? "Voici le ticket de caisse." : "Voici la photo.",
    schema: ITEMS_SCHEMA,
    image,
    thinking: "low",
    maxTokens: 4096,
  };
}

export const scanResult = (raw, today) => cleanItems(parseItemsOutput(raw), today, { forceAdd: true });

// ── Recettes à partir du stock ──
export function recipesRequest({ inventory, cuisines = [], moments = [], persons = 1, wish = "", singleRecipe, batchCooking, drinkPairing, strictStock, language, today }) {
  const list = (inventory || [])
    .slice(0, 300)
    .filter((i) => String(i?.name || "").trim())
    .map((i) => {
      const loc = CATEGORIES[i.location]?.label || i.location;
      return `- ${i.name}${i.quantity ? ` (${i.quantity})` : ""} [${loc}]${i.expiry ? ` expire ${i.expiry}` : ""}`;
    })
    .join("\n");
  if (!list) return null;
  const chosenMoments = [...new Set(moments.filter((m) => MOMENT_IDS.has(m)))];
  const n = Math.min(20, Math.max(1, parseInt(persons) || 1));
  const w = String(wish || "").trim().slice(0, 400);
  const personsNote = ` Adapte toutes les quantités de chaque recette pour ${n} personne${n > 1 ? "s" : ""}.`;
  let task;
  if (w) {
    task =
      `L'utilisateur a une envie ou une idée : "${w}"\n` +
      `Réponds en chef cuisinier bienveillant.${personsNote} ` +
      `Utilise l'inventaire ci-dessous comme ressources disponibles. ` +
      `Si un ingrédient clé manque, signale-le brièvement et propose tout de même. ` +
      `Pour chaque recette ou préparation : nom, kcal estimées, temps, étapes courtes.`;
  } else if (chosenMoments.length === 1) {
    task = singleRecipe
      ? `Propose une seule recette détaillée pour le ${MOMENT_PROMPT[chosenMoments[0]]}.${personsNote}`
      : `Propose 2-3 recettes au choix pour le ${MOMENT_PROMPT[chosenMoments[0]]}.${personsNote}`;
  } else if (chosenMoments.length > 1) {
    task = `Propose une recette adaptée pour chacun de ces moments : ${chosenMoments.map((m) => MOMENT_PROMPT[m]).join(", ")}.${personsNote}`;
  } else {
    task = singleRecipe ? `Propose une seule recette détaillée pour aujourd'hui.${personsNote}` : `Propose 2-3 recettes pour aujourd'hui.${personsNote}`;
  }
  const system = buildRecipeSystem({ cuisineLabels: cuisines.slice(0, 30).map(cuisineLabel), language, tier: "tier2", drinkPairing: drinkPairing === true });
  const batchNote = batchCooking ? " Organise une préparation groupée (batch cooking) : mutualise les découpes et les cuissons, en respectant le nombre de personnes demandé pour chaque recette." : "";
  const strictNote = strictStock
    ? " Mode zéro achat : l'utilisateur ne veut rien acheter. Utilise seulement les ingrédients de l'inventaire ci-dessus, plus eau, sel, poivre et un filet d'huile ; si un plat classique exigerait un ingrédient absent, adapte la recette ou choisis-en une autre."
    : "";
  const prompt =
    `Aujourd'hui : ${today}\n\nMon inventaire :\n${list}\n\n${task}` +
    (w ? "" : " Priorité aux ingrédients qui expirent bientôt.") +
    batchNote +
    strictNote +
    " Utilise les noms d'ingrédients exacts tels qu'ils apparaissent dans l'inventaire ci-dessus.";
  return { kind: "recipes", system, prompt, thinking: "low" };
}

export const recipesResult = (raw) => validateTextOutput(raw);

// ── Recette cuisinée → ingrédients du stock à déstocker / manquants ──
const UNIT_FACTORS = { g: ["g", 1], kg: ["g", 1000], ml: ["ml", 1], cl: ["ml", 10], dl: ["ml", 100], l: ["ml", 1000], pcs: ["pcs", 1] };
const COUNT_UNIT_RE = /^(?:pcs?|u\.?|unit[eé]s?|pi[èe]ces?|st[üu]ck|stueck|pezz[oi]|sachets?|tranches?|bo[îi]tes?|paquets?|bouteilles?|pots?|capsules?|doses?|portions?|morceaux?|gousses?|feuilles?|b[âa]tons?|barres?|conserves?|bocaux|bocal|cannettes?|canettes?|tubes?|bags?|packs?|slices?|cans?|bottles?|jars?|beutel|scheiben?|dosen?|packungen?|bustine?|fette?|scatole?|lattine?)$/i;

function normalizeQty(qty, unit) {
  const n = typeof qty === "number" ? qty : parseFloat(qty);
  if (!Number.isFinite(n) || n <= 0) return null;
  const u = String(unit || "").trim().toLowerCase();
  const f = UNIT_FACTORS[u];
  if (f) return { baseQty: n * f[1], baseUnit: f[0] };
  if (COUNT_UNIT_RE.test(u)) return { baseQty: n, baseUnit: "pcs" };
  return null;
}

const normalizeName = (name) => name.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");

const CHECK_SYSTEM =
  "Tu analyses une recette qu'une personne vient de cuisiner pour mettre à jour son stock de cuisine. " +
  "On te donne la recette, puis la liste numérotée de son stock. " +
  "Réponds UNIQUEMENT avec du JSON valide, sans markdown : " +
  '{"ingredients":[{"name":"...","quantity":"...","qty":250,"unit":"g","staple":false,"stock":3}]} ' +
  "Pour CHAQUE ingrédient de la recette (cherche dans la liste d'ingrédients ET dans les étapes) : " +
  '- name : nom simple (ex "poulet", pas "poulet finement haché rôti"). ' +
  '- quantity : la quantité telle qu\'écrite dans la recette, "" si absente. ' +
  "- qty + unit : la quantité convertie en nombre + unité parmi g, kg, ml, cl, dl, l, pcs. " +
  'pcs = pièces entières (ex "2 oeufs" → qty 2, unit "pcs"). ' +
  'Si la quantité n\'est pas convertible en poids/volume/pièces (cuillères, pincée, "un peu", "au goût"), mets qty null et unit null. ' +
  "- staple : true si c'est un basique utilisé en petite quantité (sel, poivre, épices, herbes, huile, vinaigre, moutarde, sauces, condiments, bouillon cube), sinon false. " +
  "- stock : le numéro de l'article du stock correspondant (même produit — tolère pluriels, synonymes et variantes de langue), ou null si aucun ne correspond.";

export function checkRequest(content, inventory) {
  const c = String(content || "");
  if (!c.trim()) return null;
  if (c.length > MAX_RECIPE_LENGTH) throw Object.assign(new Error("content_too_long"), { code: "content_too_long" });
  // Numéros courts plutôt qu'identifiants : moins de jetons, et un numéro hors plage se repère.
  const inv = (inventory || []).slice(0, 300).map((i) => ({ id: i.id, name: i.name }));
  const stockList = inv.map((item, i) => `${i + 1}. ${item.name}`).join("\n");
  return { kind: "parse", system: CHECK_SYSTEM, prompt: `RECETTE :\n${c}\n\nSTOCK :\n${stockList || "(vide)"}`, schema: INGREDIENTS_SCHEMA, thinking: "minimal", maxTokens: 4096, inv };
}

// Un index proposé par l'IA ne prouve pas lequel de deux lots homonymes a servi : sans
// correspondance unique, l'ingrédient n'est ni déstocké ni proposé à l'achat (ambigu).
export function checkResult(raw, inv) {
  const extracted = parseIngredientsOutput(raw, inv.length);
  const matched = [];
  const missing = [];
  const ambiguous = [];
  for (const ing of extracted) {
    const name = String(ing?.name || "").trim();
    if (!name) continue;
    const staple = ing?.staple === true;
    const quantity = ing?.quantity ? String(ing.quantity).trim() : "";
    const norm = normalizeQty(ing?.qty, ing?.unit);
    const proposed = ing.stock === null ? null : inv[ing.stock - 1];
    const needle = normalizeName(proposed ? proposed.name : name);
    const candidates = inv.filter((item) => normalizeName(item.name) === needle);
    if (candidates.length === 1) {
      const found = candidates[0];
      matched.push({ inventoryId: found.id, inventoryName: found.name, recipeName: name, quantity, baseQty: norm?.baseQty ?? null, baseUnit: norm?.baseUnit ?? null, staple });
    } else if (candidates.length > 1) ambiguous.push({ name, quantity, staple });
    else missing.push({ name, quantity, staple });
  }
  return { matched, missing, ambiguous };
}
