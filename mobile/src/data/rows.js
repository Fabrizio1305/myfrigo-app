// Petits utilitaires partagés par la couche données du carnet local.

export function newId() {
  return globalThis.crypto.randomUUID();
}

export function nowIso() {
  return new Date().toISOString();
}

// Date du jour « AAAA-MM-JJ » en heure LOCALE (pas toISOString, qui est en UTC
// et change de jour entre minuit et 2 h en Suisse l'été).
export function localDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return localDate(new Date(y, m - 1, d + days));
}

// Date de péremption acceptée : « AAAA-MM-JJ » réelle, sinon null.
export function cleanExpiry(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? value : null;
}

// SQLite stocke les booléens en 0/1 : les composants de l'app web attendent
// de vrais booléens (ExpiryBadge « ≈ », cases de la liste de courses).
export const toIngredient = (r) => ({ ...r, expiry_estimated: !!r.expiry_estimated });
export const toShopping = (r) => ({ ...r, checked: !!r.checked });
export const toEvent = (r) => ({ ...r, expiry_estimated: !!r.expiry_estimated, wasted: !!r.wasted });

// Une modification conditionnelle n'a touché aucune ligne : l'article a changé
// ou disparu depuis qu'il a été affiché (double appui, autre écran).
export class StockChangedError extends Error {
  constructor(message = "stock_changed") {
    super(message);
    this.name = "StockChangedError";
    this.code = "stock_changed";
  }
}
