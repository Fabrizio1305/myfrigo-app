// Fonctions utilitaires pures partagées par les onglets et les handlers de page.jsx.
// Aucune dépendance React / next-intl ici : juste du calcul.

export function upsertById(list, row) {
  const i = list.findIndex((x) => x.id === row.id);
  if (i === -1) return [...list, row];
  const copy = [...list];
  copy[i] = row;
  return copy;
}

const NUMBER = String.raw`(?:\d+[ \t]+\d+[ \t]*\/[ \t]*\d+|\d+[ \t]*[¼½¾⅓⅔⅛⅜⅝⅞]|\d+[ \t]*\/[ \t]*\d+|\d+(?:[.,]\d+)?|[¼½¾⅓⅔⅛⅜⅝⅞])`;

function quantityNumber(value) {
  const fractions = { "¼": 1 / 4, "½": 1 / 2, "¾": 3 / 4, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 1 / 8, "⅜": 3 / 8, "⅝": 5 / 8, "⅞": 7 / 8 };
  if (fractions[value] != null) return fractions[value];
  const mixed = value.match(/^(\d+)\s*([¼½¾⅓⅔⅛⅜⅝⅞])$/);
  if (mixed) return Number(mixed[1]) + fractions[mixed[2]];
  const fraction = value.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/);
  if (fraction) return Number(fraction[1] || 0) + Number(fraction[2]) / Number(fraction[3]);
  return Number(value.replace(",", "."));
}

const COUNT_WORDS =
  "sachets?|tranches?|bo[îi]tes?|paquets?|bouteilles?|pots?|capsules?|doses?|portions?|morceaux?|gousses?|feuilles?|b[âa]tons?|barres?|conserves?|bocaux|bocal|cannettes?|canettes?|tubes?|bags?|packs?|slices?|cans?|bottles?|jars?|beutel|scheiben?|dosen?|packungen?|bustine?|fette?|scatole?|lattine?";

const QTY_RE = new RegExp(
  `^(${NUMBER})\\s*(g|kg|mg|ml|cl|dl|l|pcs?|u\\.?|unit[eé]s?|pi[èe]ces?|st[üu]ck|stueck|pezz[oi]|${COUNT_WORDS})?$`,
  "i",
);
const COUNT_WORD_RE = new RegExp(`^(?:${COUNT_WORDS})$`, "i");

export function parseQty(str) {
  if (!str || !str.trim()) return null;
  const s = str.trim().replace(",", ".");
  const m = s.match(QTY_RE);
  if (!m) return null;
  const val = quantityNumber(m[1]);
  if (!Number.isFinite(val) || val < 0) return null;
  const rawUnit = (m[2] || "").trim();
  const unit = rawUnit.toLowerCase().replace(/s$/, "").replace(".", "").replace("é", "e");
  if (unit === "kg")  return { baseVal: val * 1000, baseUnit: "g" };
  if (unit === "g")   return { baseVal: val,         baseUnit: "g" };
  if (unit === "mg")  return { baseVal: val / 1000,  baseUnit: "g" };
  if (unit === "l")   return { baseVal: val * 1000,  baseUnit: "ml" };
  if (unit === "dl")  return { baseVal: val * 100,   baseUnit: "ml" };
  if (unit === "cl")  return { baseVal: val * 10,    baseUnit: "ml" };
  if (unit === "ml")  return { baseVal: val,          baseUnit: "ml" };
  return { baseVal: val, baseUnit: "pcs", ...(COUNT_WORD_RE.test(rawUnit) ? { label: rawUnit.toLowerCase() } : {}) };
}

export function formatQty(baseVal, baseUnit, label) {
  if (baseUnit === "g")  return baseVal >= 1000 ? `${+(baseVal / 1000).toFixed(6)}kg` : `${+baseVal.toFixed(6)}g`;
  if (baseUnit === "ml") return baseVal >= 1000 ? `${+(baseVal / 1000).toFixed(6)}l` : `${+baseVal.toFixed(6)}ml`;
  const n = +baseVal.toFixed(6);
  if (label) {
    const unit = n === 1 && /s$/i.test(label) && !/pcs$/i.test(label) ? label.slice(0, -1) : label;
    return `${n} ${unit}`;
  }
  return `${n}`;
}

// Décide quoi faire d'un ingrédient consommé par une recette :
// - "reduce"  : quantités comparables → on soustrait (ex : 500g − 150g = 350g, 10 sachets − 1 = 9 sachets)
// - "empty"   : quantités comparables mais stock épuisé → suppression (cochée par défaut)
// - "manual"  : pas de déduction fiable possible (basique type épices/huile, quantité
//               absente ou unités incomparables) → JAMAIS touché par défaut ; si
//               l'utilisateur coche, ça veut dire "je l'ai fini" → suppression.
export function computeConsumeAction(m, stockItem) {
  if (!stockItem || m.staple) return { type: "manual" };
  const stock = parseQty(stockItem.quantity || "");
  if (!stock || !Number.isFinite(m.baseQty) || m.baseQty <= 0 || !m.baseUnit || stock.baseUnit !== m.baseUnit)
    return { type: "manual" };
  const remaining = stock.baseVal - m.baseQty;
  if (remaining <= 0) return { type: "empty" };
  return { type: "reduce", newQty: formatQty(remaining, stock.baseUnit, stock.label) };
}

// One stock row can appear in several ingredients/recipes. Ambiguous sums stay manual.
export function aggregateMatched(matched = []) {
  const rows = new Map();
  for (const item of matched) {
    if (!item.inventoryId) continue;
    const previous = rows.get(item.inventoryId);
    if (!previous) { rows.set(item.inventoryId, { ...item }); continue; }
    const comparable = previous.baseUnit === item.baseUnit &&
      Number.isFinite(previous.baseQty) && previous.baseQty > 0 && Number.isFinite(item.baseQty) && item.baseQty > 0;
    previous.baseQty = comparable ? previous.baseQty + item.baseQty : null;
    previous.staple = previous.staple || item.staple;
    previous.quantity = [previous.quantity, item.quantity].filter(Boolean).join(" + ");
  }
  return [...rows.values()];
}

// Close undo before dispatch, never when an older network response completes.
export function createPendingWrite({ onChange, onError, delay = 6000, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let pending = null;
  let current = null;
  const inFlight = new Map();
  const flush = () => {
    const entry = pending;
    if (!entry) return;
    clearTimer(entry.timer);
    pending = null;
    onChange(null);
    const result = Promise.resolve().then(() => entry.commit(() => current === entry)).catch((error) => {
      onError(error, current === entry);
      return false;
    });
    inFlight.set(result, entry);
    result.finally(() => inFlight.delete(result));
    return result;
  };
  return {
    flush,
    hasWork: () => !!pending || inFlight.size > 0,
    hasConflict: (ids) => [pending, ...inFlight.values()].some((entry) => entry && ids.some((id) => entry.ids.includes(id))),
    async drain() {
      flush();
      const results = await Promise.all([...inFlight.keys()]);
      return results.every((result) => result !== false);
    },
    schedule(commit, ids = []) {
      flush();
      const entry = { commit, ids };
      pending = current = entry;
      entry.timer = setTimer(flush, delay);
      onChange(() => {
        if (pending !== entry) return false;
        clearTimer(entry.timer);
        pending = null;
        onChange(null);
        return true;
      });
    },
    cancel() {
      if (pending) clearTimer(pending.timer);
      pending = current = null;
      onChange(null);
    },
  };
}

// Retry the parsed batch, not the original prose; stable IDs also cover a lost insert response.
export async function applyDictationBatch(batch, execute) {
  for (const entry of batch.entries) {
    if (entry.done) continue;
    try { entry.done = !!await execute(entry); }
    catch { entry.done = false; }
  }
  return {
    added: batch.entries.filter((entry) => entry.done && entry.item.action !== "remove").length,
    removed: batch.entries.filter((entry) => entry.done && entry.item.action === "remove").length,
    failed: batch.entries.filter((entry) => !entry.done).length,
  };
}

// L11: session-local retry only. Two sessions still need a DB transaction/idempotency key.
export async function transferReviewItems(items, insert, removeSource) {
  const remaining = [];
  let completed = 0;
  for (const item of items) {
    if (!item.checked || !item.name.trim()) { remaining.push(item); continue; }
    let row = item;
    try {
      if (!row.inventoryId) {
        const inserted = await insert(row);
        if (!inserted) { remaining.push(row); continue; }
        row = { ...row, inventoryId: inserted.id };
      }
      if (row.shoppingId && !await removeSource(row)) { remaining.push(row); continue; }
      completed++;
    } catch { remaining.push(row); }
  }
  return { remaining, completed };
}

// Compresse la photo côté client avant envoi (les routes serverless refusent les gros corps).
export async function compressImage(file, maxDim = 1600) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  return { data: dataUrl.split(",")[1], mimeType: "image/jpeg" };
}

// Découpe le markdown généré en recettes individuelles (titres au format **Nom**).
export function splitRecipes(md) {
  if (!md) return [];
  return md
    .split(/\n(?=\*\*[^*\n]+\*\*)/)
    .map((b) => b.trim())
    .filter(Boolean)
    .map((b) => {
      const m = b.match(/^\*\*([^*\n]+)\*\*/);
      return m ? { title: m[1].trim(), content: b } : null;
    })
    .filter(Boolean);
}

// Valeur moyenne estimée d'un article sauvé, pour le bilan anti-gaspi (~600 CHF /
// 90 kg jetés par ménage suisse et par an → ordre de grandeur par article).
// Même montant quelle que soit la devise affichée (CHF ≈ EUR à cet ordre de
// grandeur — le bilan est une estimation, marquée bêta).
export const WASTE_VALUE_CHF_PER_ITEM = 3;

// Adaptation hybride des portions (#43) : multiplie les quantités chiffrées —
// unités de masse/volume, et comptes en début de ligne d'ingrédient — et laisse
// tout le reste tel quel. Jamais les durées ni températures (min, h, °C…).
// Shared by display and stock checks; the stored original is never rewritten.
export function scaleRecipeText(text, factor, locale = "fr") {
  if (!Number.isFinite(factor) || factor <= 0 || factor === 1) return text;
  const fmt = (n) => new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 6 }).format(n);
  const pattern = new RegExp(`(^[ \\t]*[-*][ \\t]+)?(${NUMBER})(?![\\d.,/])([ \\t]*(?:kg|mg|g|ml|dl|cl|l)\\b)?`, "gim");
  return String(text).replace(pattern, (match, prefix, number, unit, offset, source) => {
    // Only ingredient counts or explicit mass/volume. Never numbered steps or durations.
    if (!prefix && !unit) return match;
    if (!prefix && (/[\p{L}\d/.,]/u.test(source[offset - 1] || "") || /\d\s*[–-]\s*$/.test(source.slice(0, offset)))) return match;
    const after = source.slice(offset + match.length);
    if (!unit && /^\s*(?:min(?:utes?|uten|uti)?\b|h(?:ours?|eures?)?\b|std\b|stunden?\b|ore\b|sec(?:onds?|ondes?|ondi)?\b|secondes?\b|sekunden?\b|[°%]|[–-]\s*\d)/i.test(after)) return match;
    const value = quantityNumber(number) * factor;
    return Number.isFinite(value) ? (prefix || "") + fmt(value) + (unit || "") : match;
  });
}
