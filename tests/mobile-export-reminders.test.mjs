// App Android (lot A1) : export/restauration vérifiés et plan des rappels de
// péremption. Voir docs/ANDROID-LOCAL-FIRST-2026-09.md.
import test from "node:test";
import assert from "node:assert/strict";
import { createNodeDriver } from "../mobile/src/db/nodeDriver.js";
import { runMigrations } from "../mobile/src/db/migrations.js";
import { addIngredient, finishIngredient } from "../mobile/src/data/inventory.js";
import { addShopping } from "../mobile/src/data/shopping.js";
import { addSavedRecipe } from "../mobile/src/data/recipes.js";
import { addCustomLocation } from "../mobile/src/data/settings.js";
import { buildExportBundle, verifyBundle, restoreBundle, notebookFingerprint } from "../mobile/src/data/exportImport.js";
import { planExpiryReminders, reminderText, reminderIdFor } from "../mobile/src/platform/reminders.js";

async function freshDb() {
  const db = createNodeDriver();
  await runMigrations(db);
  return db;
}

async function filledDb() {
  const db = await freshDb();
  await addCustomLocation(db, { label: "Cave", icon: "🍷" });
  for (let i = 0; i < 40; i++) await addIngredient(db, { name: `Article ${i}`, quantity: `${i}00g`, expiry: i % 3 ? "2026-10-0" + (1 + (i % 9)) : null, expiry_estimated: i % 2 === 0 });
  const fini = await addIngredient(db, { name: "Lait", quantity: "1l" });
  await finishIngredient(db, fini);
  await addShopping(db, [{ name: "Pain" }, { name: "Beurre", quantity: "250g" }]);
  await addSavedRecipe(db, { title: "Soupe", content: "**Soupe**\n- 2 carottes", servings: 2 });
  return db;
}

test("export → restauration dans un autre carnet : données identiques au bit près, copie de secours d'abord", async () => {
  const source = await filledDb();
  const bundle = JSON.parse(JSON.stringify(await buildExportBundle(source, { platform: "node" })));
  assert.equal(bundle.format, "myfrigo-local-export");
  assert.equal(bundle.manifest.counts.ingredients, 40);
  const target = await freshDb();
  await addIngredient(target, { name: "Sera remplacé" });
  let backup = null;
  const counts = await restoreBundle(target, bundle, { openTempDb: async () => createNodeDriver(), backup: async (b) => { backup = b; } });
  assert.equal(counts.ingredients, 40);
  assert.equal(backup.manifest.counts.ingredients, 1, "l'ancien carnet est copié avant remplacement");
  assert.equal(await notebookFingerprint(target), await notebookFingerprint(source));
});

test("paquet altéré, tronqué, d'une version plus récente ou d'une autre app : refusé sans toucher la base", async () => {
  const source = await filledDb();
  const bundle = await buildExportBundle(source);
  const tampered = structuredClone(bundle);
  tampered.data.ingredients[0].name = "Modifié";
  await assert.rejects(verifyBundle(tampered), (e) => e.code === "hash_mismatch");
  const truncated = structuredClone(bundle);
  truncated.data.ingredients.pop();
  await assert.rejects(verifyBundle(truncated), (e) => e.code === "count_mismatch");
  await assert.rejects(verifyBundle({ ...structuredClone(bundle), schemaVersion: 99 }), (e) => e.code === "app_too_old");
  await assert.rejects(verifyBundle({ ...structuredClone(bundle), format: "fermpal-local-export" }), (e) => e.code === "bad_format");
  const target = await freshDb();
  const keep = await addIngredient(target, { name: "Intact" });
  await assert.rejects(restoreBundle(target, tampered, { openTempDb: async () => createNodeDriver() }));
  assert.equal((await target.query("select id from ingredients"))[0].id, keep.id);
});

test("rappels : 9 h deux jours avant, groupés par matin, pas de rappel pour ce qui expire déjà", () => {
  const now = new Date(2026, 8, 23, 10, 30); // 23/09 10:30
  const plan = planExpiryReminders([
    { id: "a", name: "Yaourt", expiry: "2026-09-27" }, // → 25/09 9:00
    { id: "b", name: "Lait", expiry: "2026-09-27" }, // même matin
    { id: "c", name: "Poulet", expiry: "2026-09-24" }, // 22/09 passé → 24/09 9:00 (demain matin, jour J)
    { id: "d", name: "Crème", expiry: "2026-09-23" }, // expire aujourd'hui après 9 h → rien
    { id: "e", name: "Vieux", expiry: "2026-09-01" }, // périmé → rien
    { id: "f", name: "Sans date", expiry: null },
    { id: "g", name: "Lointain", expiry: "2027-06-01" }, // hors horizon
  ], now);
  assert.deepEqual(plan.map((p) => [p.day, p.names]), [["2026-09-24", ["Poulet"]], ["2026-09-25", ["Lait", "Yaourt"]]]);
  assert.equal(plan[1].at.getHours(), 9);
  assert.equal(plan[1].id, reminderIdFor("2026-09-25"));
  assert.equal(plan[1].id, 20260925);
  // Avant 9 h, un article qui expire aujourd'hui a son rappel ce matin.
  const early = planExpiryReminders([{ id: "d", name: "Crème", expiry: "2026-09-23" }], new Date(2026, 8, 23, 7, 0));
  assert.deepEqual(early.map((p) => p.day), ["2026-09-23"]);
});

test("rappels : texte à 4 noms au plus", () => {
  const t = (key, values) => (key === "reminders.title" ? "T" : `${values.count}:${values.names}`);
  const text = reminderText({ count: 6, names: ["a", "b", "c", "d", "e", "f"] }, t);
  assert.deepEqual(text, { title: "T", body: "6:a, b, c, d, …" });
});
