// Refonte téléphone (25/10) : mémoire par article (emplacement, quantité, durée de conservation,
// code-barres), migration v1 → v2 qui l'amorce avec le stock, restauration d'un ancien export.
import test from "node:test";
import assert from "node:assert/strict";
import { createNodeDriver } from "../mobile/src/db/nodeDriver.js";
import { runMigrations, currentSchemaVersion } from "../mobile/src/db/migrations.js";
import { addIngredient, updateIngredient, transferToStock } from "../mobile/src/data/inventory.js";
import { recall, recallBarcode, knownNames, prefill, nameKey, shelfDays } from "../mobile/src/data/memory.js";
import { buildExportBundle, restoreBundle, bundleFromData } from "../mobile/src/data/exportImport.js";
import { addCustomLocation, removeCustomLocation } from "../mobile/src/data/settings.js";
import { localDate, addDays } from "../mobile/src/data/rows.js";

async function freshDb(targetVersion) {
  const db = createNodeDriver();
  await runMigrations(db, targetVersion ? { targetVersion } : {});
  return db;
}

test("la mémoire apprend l'emplacement, la quantité et la durée confirmée, jamais une estimation", async () => {
  const db = await freshDb();
  const today = localDate();
  await addIngredient(db, { name: "  Yaourt  nature ", quantity: "4", location: "frigo", expiry: addDays(today, 12) });
  let m = await recall(db, "yaourt nature");
  assert.equal(nameKey("  Yaourt  nature "), "yaourt nature");
  assert.deepEqual([m.location, m.quantity, m.shelf_days], ["frigo", "4", 12]);
  // Estimation (IA) : n'efface pas la durée apprise.
  await addIngredient(db, { name: "Yaourt nature", location: "frigo", expiry: addDays(today, 3), expiry_estimated: true });
  m = await recall(db, "Yaourt nature");
  assert.equal(m.shelf_days, 12);
  assert.equal(m.quantity, "4", "une quantité vide ne remplace pas la quantité connue");
  // Une modification confirmée met à jour.
  const pain = await addIngredient(db, { name: "Pain", location: "placard" });
  await updateIngredient(db, pain, { name: "Pain", quantity: "1", location: "congelateur", expiry: addDays(today, 60) });
  m = await recall(db, "pain");
  assert.deepEqual([m.location, m.shelf_days], ["congelateur", 60]);
  assert.deepEqual((await knownNames(db)).sort(), ["Pain", "Yaourt nature"]);
  assert.equal(shelfDays({ expiry: addDays(today, 900) }, today), null);
});

test("préremplissage : complète sans écraser, date marquée estimée, emplacement disparu ignoré", () => {
  const memory = { location: "loc_cave", quantity: "6", shelf_days: 10 };
  const today = "2026-10-25";
  assert.deepEqual(prefill({ name: "Oeufs", quantity: "", location: "", expiry: null }, memory, { today, locations: ["frigo", "loc_cave"] }), {
    name: "Oeufs", quantity: "6", location: "loc_cave", expiry: "2026-11-04", expiry_estimated: true,
  });
  const kept = prefill({ name: "Oeufs", quantity: "12", location: "frigo", expiry: "2026-11-01" }, memory, { today });
  assert.deepEqual([kept.quantity, kept.location, kept.expiry, kept.expiry_estimated], ["12", "frigo", "2026-11-01", false]);
  assert.equal(prefill({ name: "x", location: "" }, memory, { today, locations: ["frigo"] }).location, "");
  assert.equal(prefill({ name: "x" }, null).name, "x");
});

test("code-barres retenu à l'ajout et retrouvé ; emplacement perso retiré → mémoire au placard", async () => {
  const db = await freshDb();
  const [cave] = await addCustomLocation(db, { label: "Cave" });
  await transferToStock(db, [{ name: "Nutella", quantity: "400g", location: cave.id, barcode: "3017620422003" }]);
  assert.equal((await recallBarcode(db, "3017620422003")).name, "Nutella");
  await removeCustomLocation(db, cave.id);
  assert.equal((await recall(db, "nutella")).location, "placard");
});

test("migration v1 → v2 : la mémoire est amorcée avec le stock existant", async () => {
  const db = await freshDb(1);
  const today = localDate();
  await db.run("insert into ingredients (id, name, quantity, location, expiry, expiry_estimated, created_at) values ('a', 'Lait', '1l', 'frigo', ?, 0, ?)", [addDays(today, 7), new Date().toISOString()]);
  await runMigrations(db);
  assert.equal(await currentSchemaVersion(db), 3);
  const m = await recall(db, "lait");
  assert.deepEqual([m.location, m.quantity, m.shelf_days], ["frigo", "1l", 7]);
});

test("un export v1 (ancien APK, carnet du site) se restaure dans l'app courante, mémoire comprise", async () => {
  const data = {
    ingredients: [{ id: "a", name: "Riz", quantity: "1kg", location: "placard", expiry: null, expiry_estimated: 0, created_at: "2026-10-01T10:00:00.000Z" }],
    shopping_list: [], saved_recipes: [], inventory_events: [], settings: [],
  };
  const v1 = await bundleFromData(data, { schemaVersion: 1 });
  const db = await freshDb();
  const counts = await restoreBundle(db, JSON.parse(JSON.stringify(v1)), { openTempDb: async () => createNodeDriver() });
  assert.equal(counts.ingredients, 1);
  assert.equal(counts.item_memory, 1);
  assert.equal((await recall(db, "riz")).quantity, "1kg");
  const exported = await buildExportBundle(db);
  assert.equal(exported.schemaVersion, 3);
  assert.equal(exported.manifest.counts.item_memory, 1);
});

test("Open Food Facts : nom dans la langue, emplacement déduit des catégories, code invalide refusé", async () => {
  const { productToItem, lookupProduct } = await import("../mobile/src/platform/openfoodfacts.js");
  assert.deepEqual(productToItem({ product_name: "Milk", product_name_fr: "Lait entier", quantity: "1 l", categories_tags: ["en:milks"] }, "fr"), { name: "Lait entier", quantity: "1 l", location: "frigo" });
  assert.equal(productToItem({ product_name: "Pizza", categories_tags: ["en:frozen-pizzas"] }, "fr").location, "congelateur");
  assert.equal(productToItem({ product_name: "Riz" }, "fr").location, "placard");
  assert.equal(productToItem({}, "fr"), null);
  let called = false;
  assert.equal(await lookupProduct("abc", "fr", { fetchImpl: async () => { called = true; } }), null);
  assert.equal(called, false);
  assert.equal(await lookupProduct("3017620422003", "fr", { fetchImpl: async () => ({ ok: false }) }), null);
});
