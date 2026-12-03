// Stock du carnet local (frigo, congélateur, placard, emplacements perso).
//
// Même contrat que le web (`stockMutation` de app/[locale]/app/page.jsx) : une
// modification ou suppression ne s'applique que si l'article a encore la
// quantité affichée, sinon StockChangedError. Chaque geste composé (article
// fini → retiré + journal + courses) est UNE transaction : tout ou rien.
import { newId, nowIso, cleanExpiry, localDate, toIngredient, StockChangedError } from "./rows.js";
import { insertExitEvents } from "./events.js";
import { insertShoppingDeduped } from "./shopping.js";
import { rememberItem } from "./memory.js";

const COLS = "id, name, quantity, location, expiry, expiry_estimated, created_at";

export async function listIngredients(db) {
  return (await db.query(`select ${COLS} from ingredients order by created_at, rowid`)).map(toIngredient);
}

export async function getIngredient(db, id) {
  const rows = await db.query(`select ${COLS} from ingredients where id = ?`, [id]);
  return rows[0] ? toIngredient(rows[0]) : null;
}

function rowFrom(item, id) {
  const expiry = cleanExpiry(item.expiry);
  return {
    id: id || newId(),
    name: (item.name || "").trim(),
    quantity: (item.quantity || "").trim(),
    location: item.location || "frigo",
    expiry,
    // Date proposée (estimation), pas encore confirmée par l'utilisateur.
    expiry_estimated: item.expiry_estimated === true && !!expiry ? 1 : 0,
    created_at: nowIso(),
  };
}

async function insertIngredient(db, item, id) {
  if (id) {
    const existing = await getIngredient(db, id);
    if (existing) return existing; // rejeu : même identifiant, pas de doublon
  }
  const row = rowFrom(item, id);
  if (!row.name) throw new Error("nom vide");
  await db.run(`insert into ingredients (${COLS}) values (?, ?, ?, ?, ?, ?, ?)`, [row.id, row.name, row.quantity, row.location, row.expiry, row.expiry_estimated, row.created_at]);
  const added = toIngredient(row);
  await rememberItem(db, added, { barcode: item.barcode || null });
  return added;
}

export async function addIngredient(db, item, { id } = {}) {
  return db.transaction(() => insertIngredient(db, item, id));
}

// Suppression conditionnelle (quantité inchangée depuis l'affichage).
async function deleteIfUnchanged(db, item) {
  const { changes } = await db.run("delete from ingredients where id = ? and quantity = ?", [item.id, item.quantity ?? ""]);
  if (changes !== 1) throw new StockChangedError();
}

export async function updateIngredient(db, expected, patch) {
  const expiry = cleanExpiry(patch.expiry);
  const next = {
    name: (patch.name || "").trim(),
    quantity: (patch.quantity || "").trim(),
    location: patch.location || "frigo",
    expiry,
    // Passage par le formulaire d'édition = date vue par l'utilisateur.
    expiry_estimated: patch.expiry_estimated === true && !!expiry ? 1 : 0,
  };
  if (!next.name) throw new Error("nom vide");
  return db.transaction(async () => {
    const { changes } = await db.run(
      "update ingredients set name = ?, quantity = ?, location = ?, expiry = ?, expiry_estimated = ? where id = ? and quantity = ?",
      [next.name, next.quantity, next.location, next.expiry, next.expiry_estimated, expected.id, expected.quantity ?? ""],
    );
    if (changes !== 1) throw new StockChangedError();
    const row = await getIngredient(db, expected.id);
    await rememberItem(db, row, { addedOn: localDate(new Date(row.created_at)) });
    return row;
  });
}

export async function moveIngredients(db, ids, location) {
  return db.transaction(async () => {
    for (const id of ids) {
      const { changes } = await db.run("update ingredients set location = ? where id = ?", [location, id]);
      if (changes !== 1) throw new StockChangedError();
    }
    const out = [];
    for (const id of ids) out.push(await getIngredient(db, id));
    return out;
  });
}

// « Utilisé » : l'article sort du stock, entre au journal et part en courses.
export async function finishIngredient(db, item) {
  return db.transaction(async () => {
    await deleteIfUnchanged(db, item);
    await insertExitEvents(db, [item], "finished");
    const shopping = await insertShoppingDeduped(db, [{ name: item.name, source: "fini" }]);
    return { shopping };
  });
}

// Suppression groupée (sélection) : tout ou rien.
export async function deleteIngredients(db, items) {
  return db.transaction(async () => {
    for (const item of items) await deleteIfUnchanged(db, item);
    await insertExitEvents(db, items, "deleted");
  });
}

// Déstockage d'une recette : `actions` = [{ item, action: { type, newQty } }]
// (computeConsumeAction de l'app web). « reduce » réduit la quantité, le reste
// retire l'article, l'inscrit au journal (« cooked ») et l'ajoute aux courses.
export async function consumeIngredients(db, actions) {
  return db.transaction(async () => {
    const updated = [];
    const removed = [];
    for (const { item, action } of actions) {
      if (action.type === "reduce") {
        const { changes } = await db.run("update ingredients set quantity = ? where id = ? and quantity = ?", [action.newQty, item.id, item.quantity ?? ""]);
        if (changes !== 1) throw new StockChangedError();
        updated.push(await getIngredient(db, item.id));
      } else {
        await deleteIfUnchanged(db, item);
        removed.push(item);
      }
    }
    await insertExitEvents(db, removed, "cooked");
    const shopping = await insertShoppingDeduped(db, removed.map((i) => ({ name: i.name, source: "fini" })));
    return { updated, removedIds: removed.map((i) => i.id), shopping };
  });
}

// Écran de vérification (courses cochées → stock) : les articles retenus
// entrent au stock et quittent la liste de courses dans la même transaction.
export async function transferToStock(db, items) {
  return db.transaction(async () => {
    const added = [];
    const removedShoppingIds = [];
    for (const it of items) {
      added.push(await insertIngredient(db, it));
      if (it.shoppingId) {
        await db.run("delete from shopping_list where id = ?", [it.shoppingId]);
        removedShoppingIds.push(it.shoppingId);
      }
    }
    return { added, removedShoppingIds };
  });
}

export async function countIngredients(db) {
  return Number((await db.query("select count(*) as n from ingredients"))[0].n);
}
