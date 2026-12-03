// Liste de courses du carnet local.
import { newId, nowIso, toShopping, StockChangedError } from "./rows.js";

const COLS = "id, name, quantity, source, checked, created_at";
const SOURCES = new Set(["manual", "fini", "recette"]);

export async function listShopping(db) {
  return (await db.query(`select ${COLS} from shopping_list order by created_at, rowid`)).map(toShopping);
}

// Ajoute des articles en dédoublonnant contre ceux déjà présents non cochés
// (même règle que le web). Sans transaction propre : appelé seul via
// addShopping, ou à l'intérieur d'un geste composé (article fini → courses).
export async function insertShoppingDeduped(db, entries) {
  const open = await db.query("select name from shopping_list where checked = 0");
  const existing = new Set(open.map((r) => r.name.toLowerCase().trim()));
  const inserted = [];
  for (const e of entries) {
    const name = (e?.name || "").trim();
    const key = name.toLowerCase();
    if (!name || existing.has(key)) continue;
    existing.add(key);
    const row = {
      id: newId(),
      name,
      quantity: (e.quantity || "").trim(),
      source: SOURCES.has(e.source) ? e.source : "manual",
      checked: 0,
      created_at: nowIso(),
    };
    await db.run(`insert into shopping_list (${COLS}) values (?, ?, ?, ?, ?, ?)`, [row.id, row.name, row.quantity, row.source, row.checked, row.created_at]);
    inserted.push(toShopping(row));
  }
  return inserted;
}

export async function addShopping(db, entries) {
  return db.transaction(() => insertShoppingDeduped(db, entries));
}

export async function toggleShopping(db, item) {
  const next = item.checked ? 0 : 1;
  const { changes } = await db.run("update shopping_list set checked = ? where id = ? and checked = ?", [next, item.id, item.checked ? 1 : 0]);
  if (changes !== 1) throw new StockChangedError();
  await db.persist();
  return { ...item, checked: !!next };
}

export async function removeShopping(db, id) {
  await db.run("delete from shopping_list where id = ?", [id]);
  await db.persist();
}
