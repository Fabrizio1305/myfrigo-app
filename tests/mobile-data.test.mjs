// App Android (lot A1) : couche données du carnet local sur un vrai SQLite
// (node:sqlite), sans émulateur. Voir docs/ANDROID-LOCAL-FIRST-2026-09.md.
import test from "node:test";
import assert from "node:assert/strict";
import { createNodeDriver } from "../mobile/src/db/nodeDriver.js";
import { runMigrations, verifyDatabase, currentSchemaVersion } from "../mobile/src/db/migrations.js";
import { MIGRATIONS, DATA_TABLES, SCHEMA_VERSION } from "../mobile/src/db/schema.js";
import {
  addIngredient, listIngredients, updateIngredient, moveIngredients, finishIngredient,
  deleteIngredients, consumeIngredients, transferToStock, getIngredient,
} from "../mobile/src/data/inventory.js";
import { addShopping, listShopping, toggleShopping } from "../mobile/src/data/shopping.js";
import { addSavedRecipe, listSavedRecipes, deleteSavedRecipe } from "../mobile/src/data/recipes.js";
import { monthStats } from "../mobile/src/data/events.js";
import { getSettings, setSetting, addCustomLocation, removeCustomLocation } from "../mobile/src/data/settings.js";
import { localDate, addDays, cleanExpiry } from "../mobile/src/data/rows.js";

async function freshDb() {
  const db = createNodeDriver();
  await runMigrations(db);
  return db;
}

const today = () => localDate();

test("migrations : tables créées, base vérifiée", async () => {
  const db = await freshDb();
  assert.equal(await currentSchemaVersion(db), SCHEMA_VERSION);
  await verifyDatabase(db, { expectedTables: [...DATA_TABLES, "schema_migrations"] });
});

test("migration interrompue : version et données intactes, copie préalable faite", async () => {
  const db = await freshDb();
  await addIngredient(db, { name: "Lait", quantity: "1l" });
  let backups = 0;
  await assert.rejects(
    runMigrations(db, {
      migrations: [...MIGRATIONS, { version: SCHEMA_VERSION + 1, name: "panne", sql: "create table panne (id text);", up: async () => { throw new Error("panne simulée"); } }],
      beforeMigrate: async () => { backups++; },
    }),
    /panne simulée/,
  );
  assert.equal(backups, 1);
  assert.equal(await currentSchemaVersion(db), SCHEMA_VERSION);
  assert.equal((await db.query("select name from sqlite_master where name = 'panne'")).length, 0);
  assert.equal((await listIngredients(db)).length, 1);
});

test("base plus récente que l'app : refus explicite, jamais de rétrogradation", async () => {
  const db = await freshDb();
  await db.run("insert into schema_migrations (version, name, applied_at) values (9, 'futur', 'x')");
  await assert.rejects(runMigrations(db), (e) => e.code === "schema_too_new");
});

test("ajout : rejeu idempotent par identifiant, date invalide ignorée, estimation seulement avec une date", async () => {
  const db = await freshDb();
  const id = globalThis.crypto.randomUUID();
  const a = await addIngredient(db, { name: " Yaourt ", quantity: "4", expiry: "2026-02-30", expiry_estimated: true }, { id });
  const b = await addIngredient(db, { name: "Yaourt" }, { id });
  assert.equal(a.id, b.id);
  assert.equal(a.name, "Yaourt");
  assert.equal(a.expiry, null);
  assert.equal(a.expiry_estimated, false);
  assert.equal((await listIngredients(db)).length, 1);
  assert.equal(cleanExpiry("2026-09-31"), null);
  assert.equal(cleanExpiry("2026-09-30"), "2026-09-30");
  const c = await addIngredient(db, { name: "Poulet", expiry: "2026-10-01", expiry_estimated: true });
  assert.equal(c.expiry_estimated, true);
});

test("modification conditionnelle : quantité changée entre-temps → refus, rien modifié", async () => {
  const db = await freshDb();
  const item = await addIngredient(db, { name: "Riz", quantity: "500g" });
  const updated = await updateIngredient(db, item, { name: "Riz basmati", quantity: "400g", location: "placard" });
  assert.equal(updated.name, "Riz basmati");
  await assert.rejects(updateIngredient(db, item, { name: "Riz", quantity: "1kg" }), (e) => e.code === "stock_changed");
  assert.equal((await getIngredient(db, item.id)).quantity, "400g");
});

test("article utilisé : retiré, journalisé, ajouté aux courses sans doublon — tout ou rien", async () => {
  const db = await freshDb();
  const lait = await addIngredient(db, { name: "Lait", quantity: "1l", expiry: addDays(today(), -1) });
  const lait2 = await addIngredient(db, { name: "lait", quantity: "1l" });
  const r1 = await finishIngredient(db, lait);
  assert.equal(r1.shopping.length, 1);
  const r2 = await finishIngredient(db, lait2);
  assert.equal(r2.shopping.length, 0, "déjà dans la liste (non coché) : pas de doublon");
  assert.equal((await listIngredients(db)).length, 0);
  const events = await db.query("select reason, wasted from inventory_events order by rowid");
  assert.deepEqual(events.map((e) => [e.reason, e.wasted]), [["finished", 1], ["finished", 0]]);
  // Double appui : l'article n'existe plus → refus, ni journal ni course en plus.
  await assert.rejects(finishIngredient(db, lait), (e) => e.code === "stock_changed");
  assert.equal((await db.query("select count(*) as n from inventory_events"))[0].n, 2);
  assert.equal((await listShopping(db)).length, 1);
});

test("suppression groupée : un article modifié entre-temps annule tout le lot", async () => {
  const db = await freshDb();
  const a = await addIngredient(db, { name: "A", quantity: "1" });
  const b = await addIngredient(db, { name: "B", quantity: "1" });
  await updateIngredient(db, b, { name: "B", quantity: "2" });
  await assert.rejects(deleteIngredients(db, [a, b]), (e) => e.code === "stock_changed");
  assert.equal((await listIngredients(db)).length, 2);
  assert.equal((await db.query("select count(*) as n from inventory_events"))[0].n, 0);
  await deleteIngredients(db, [a]);
  assert.equal((await listIngredients(db)).length, 1);
});

test("déplacement groupé vers un emplacement", async () => {
  const db = await freshDb();
  const a = await addIngredient(db, { name: "A", location: "frigo" });
  const b = await addIngredient(db, { name: "B", location: "frigo" });
  const moved = await moveIngredients(db, [a.id, b.id], "congelateur");
  assert.deepEqual(moved.map((i) => i.location), ["congelateur", "congelateur"]);
  await assert.rejects(moveIngredients(db, [a.id, "inconnu"], "placard"), (e) => e.code === "stock_changed");
  assert.equal((await getIngredient(db, a.id)).location, "congelateur");
});

test("déstockage d'une recette : réduction + retrait, journal « cooked » et courses pour les retirés", async () => {
  const db = await freshDb();
  const pates = await addIngredient(db, { name: "Pâtes", quantity: "500g" });
  const creme = await addIngredient(db, { name: "Crème", quantity: "2dl" });
  const res = await consumeIngredients(db, [
    { item: pates, action: { type: "reduce", newQty: "350g" } },
    { item: creme, action: { type: "empty" } },
  ]);
  assert.equal(res.updated[0].quantity, "350g");
  assert.deepEqual(res.removedIds, [creme.id]);
  assert.deepEqual(res.shopping.map((s) => s.name), ["Crème"]);
  const events = await db.query("select name, reason from inventory_events");
  assert.deepEqual(events, [{ name: "Crème", reason: "cooked" }]);
});

test("courses cochées → stock : ajout et retrait de la liste dans la même transaction", async () => {
  const db = await freshDb();
  const [s] = await addShopping(db, [{ name: "Beurre", quantity: "250g" }]);
  await toggleShopping(db, s);
  const res = await transferToStock(db, [{ name: "Beurre", quantity: "250g", location: "frigo", expiry: null, shoppingId: s.id }]);
  assert.equal(res.added.length, 1);
  assert.equal((await listShopping(db)).length, 0);
  // Échec au milieu (nom vide) : rien n'est ajouté, la course reste.
  const [s2] = await addShopping(db, [{ name: "Oeufs" }]);
  await assert.rejects(transferToStock(db, [{ name: "Oeufs", shoppingId: s2.id }, { name: "  " }]));
  assert.equal((await listShopping(db)).length, 1);
  assert.equal((await listIngredients(db)).length, 1);
});

test("bilan du mois : sauvés, gaspillés ; le ménage ne compte pas ; mois précédent exclu", async () => {
  const db = await freshDb();
  const ok = await addIngredient(db, { name: "Frais", expiry: addDays(today(), 3) });
  const old = await addIngredient(db, { name: "Périmé", expiry: addDays(today(), -2) });
  const tidy = await addIngredient(db, { name: "Ménage" });
  await finishIngredient(db, ok);
  await finishIngredient(db, old);
  await deleteIngredients(db, [tidy]);
  await db.run("insert into inventory_events (id, name, reason, wasted, created_at) values ('x', 'Ancien', 'cooked', 0, '2000-01-01T00:00:00.000Z')");
  assert.deepEqual(await monthStats(db), { saved: 1, wasted: 1 });
});

test("favoris et recettes perso", async () => {
  const db = await freshDb();
  const r = await addSavedRecipe(db, { title: "Tarte", content: "**Tarte**\n- 3 pommes", servings: 4 });
  assert.equal((await listSavedRecipes(db))[0].servings, 4);
  await assert.rejects(addSavedRecipe(db, { title: "Vide", content: " " }));
  await deleteSavedRecipe(db, r.id);
  assert.equal((await listSavedRecipes(db)).length, 0);
});

test("réglages : bornes, emplacement perso retiré → ses articles vont au placard", async () => {
  const db = await freshDb();
  assert.equal((await getSettings(db)).bilan_currency, "CHF");
  assert.equal(await setSetting(db, "language", "xx"), null);
  assert.equal(await setSetting(db, "language", "de"), "de");
  const locs = await addCustomLocation(db, { label: "Cave", icon: "🍷" });
  const cave = locs[0];
  assert.match(cave.id, /^loc_/);
  const vin = await addIngredient(db, { name: "Vin", location: cave.id });
  const res = await removeCustomLocation(db, cave.id);
  assert.equal(res.moved, 1);
  assert.equal((await getIngredient(db, vin.id)).location, "placard");
  for (let i = 0; i < 12; i++) await addCustomLocation(db, { label: `L${i}` });
  assert.equal((await getSettings(db)).custom_locations.length, 10);
});
