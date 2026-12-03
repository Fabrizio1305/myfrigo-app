// Mémoire par article (refonte téléphone, 25/10) : pour chaque nom d'article, l'emplacement,
// la quantité et la durée de conservation habituels, et son code-barres. Apprise à chaque
// ajout ou modification (dates confirmées seulement, jamais les estimations), elle préremplit
// courses → stock, la saisie à la main et le scan (issues #44 et #45 du site).
import { addDays, cleanExpiry, localDate, nowIso } from "./rows.js";

export const nameKey = (name) => String(name || "").normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");

function dayDiff(fromDate, toDate) {
  const [a, b] = [fromDate, toDate].map((d) => {
    const [y, m, day] = d.split("-").map(Number);
    return Date.UTC(y, m - 1, day);
  });
  return Math.round((b - a) / 86400000);
}

// Durée de conservation apprise : date réellement saisie, comptée depuis le jour d'ajout.
export function shelfDays(item, addedOn) {
  const expiry = cleanExpiry(item.expiry);
  if (!expiry || item.expiry_estimated) return null;
  const days = dayDiff(addedOn, expiry);
  return days >= 1 && days <= 730 ? days : null;
}

// Sans transaction propre : appelée à l'intérieur du geste qui ajoute ou modifie l'article.
export async function rememberItem(db, item, { addedOn = localDate(), barcode = null } = {}) {
  const key = nameKey(item.name);
  if (!key) return;
  const code = barcode || item.barcode || null;
  await db.run(
    `insert into item_memory (name_key, name, location, quantity, shelf_days, barcode, updated_at) values (?, ?, ?, ?, ?, ?, ?)
     on conflict(name_key) do update set
       name = excluded.name,
       location = excluded.location,
       quantity = case when excluded.quantity <> '' then excluded.quantity else item_memory.quantity end,
       shelf_days = coalesce(excluded.shelf_days, item_memory.shelf_days),
       barcode = coalesce(excluded.barcode, item_memory.barcode),
       updated_at = excluded.updated_at`,
    [key, String(item.name).trim(), item.location || "placard", (item.quantity || "").trim(), shelfDays(item, addedOn), code, nowIso()],
  );
}

export async function recall(db, name) {
  const key = nameKey(name);
  if (!key) return null;
  return (await db.query("select * from item_memory where name_key = ?", [key]))[0] || null;
}

export async function recallBarcode(db, code) {
  if (!code) return null;
  return (await db.query("select * from item_memory where barcode = ? order by updated_at desc limit 1", [String(code)]))[0] || null;
}

// Noms connus (suggestions de saisie), les plus récents d'abord.
export async function knownNames(db, limit = 500) {
  return (await db.query("select name from item_memory order by updated_at desc limit ?", [limit])).map((r) => r.name);
}

// Complète un article avec la mémoire, sans jamais écraser ce qui est déjà saisi (pur, testé).
// `locations` : emplacements existants (un emplacement perso supprimé ne revient pas).
export function prefill(item, memory, { today = localDate(), locations } = {}) {
  if (!memory) return item;
  const locationOk = !locations || locations.includes(memory.location);
  const fromMemory = !item.expiry && Number.isInteger(memory.shelf_days) && memory.shelf_days > 0;
  return {
    ...item,
    location: item.location || (locationOk ? memory.location : item.location),
    quantity: item.quantity || memory.quantity || "",
    expiry: item.expiry || (fromMemory ? addDays(today, memory.shelf_days) : null),
    expiry_estimated: item.expiry ? !!item.expiry_estimated : fromMemory,
  };
}

// Migration v2 : la mémoire part du stock existant (le plus récent l'emporte).
export async function seedMemoryFromStock(db) {
  const rows = await db.query("select name, quantity, location, expiry, expiry_estimated, created_at from ingredients order by created_at, rowid");
  for (const r of rows) {
    await rememberItem(db, { ...r, expiry_estimated: !!r.expiry_estimated }, { addedOn: localDate(new Date(r.created_at)) });
  }
}
