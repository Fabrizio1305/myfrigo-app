import test from "node:test";
import assert from "node:assert/strict";
import { createNodeDriver } from "../mobile/src/db/nodeDriver.js";
import { runMigrations, currentSchemaVersion } from "../mobile/src/db/migrations.js";
import { SCHEMA_VERSION } from "../mobile/src/db/schema.js";
import { addMealLog, listMealsForDate, listRecentMeals, mergeHealthMeals, deleteMealLog, summarizeDayMeals } from "../mobile/src/data/meals.js";
import { getSettings, setSetting } from "../mobile/src/data/settings.js";
import { buildExportBundle, restoreBundle } from "../mobile/src/data/exportImport.js";
import { formatHealthContext, inferMealType } from "../mobile/src/platform/healthConnect.js";
import { cleanTextForSpeech } from "../mobile/src/platform/tts.js";
import { coachRequest, parseCoachResult } from "../mobile/src/ai/coach.js";
import { geminiBody } from "../mobile/src/platform/gemini.js";

async function freshDb(targetVersion) {
  const db = createNodeDriver();
  await runMigrations(db, targetVersion ? { targetVersion } : undefined);
  return db;
}

test("journal repas : ajout, résumé du jour, suppression et export/restauration v3", async () => {
  const db = await freshDb();
  assert.equal(await currentSchemaVersion(db), SCHEMA_VERSION);

  const m1 = await addMealLog(db, {
    logged_date: "2026-12-03",
    meal_type: "lunch",
    name: "Poulet et riz",
    calories: 620.4,
    protein: 52.34,
    carbs: 65,
    fat: 14.2,
    fiber: 4,
    health_connect_id: "hc-1",
  });
  const m2 = await addMealLog(db, {
    logged_date: "2026-12-03",
    meal_type: "snack",
    name: "Skyr",
    calories: 150,
    protein: 20,
    carbs: 8,
    fat: 0.5,
  });
  await addMealLog(db, { logged_date: "2026-12-02", meal_type: "dinner", name: "Hier", calories: 500 });

  const today = await listMealsForDate(db, "2026-12-03");
  assert.equal(today.length, 2);
  assert.deepEqual(summarizeDayMeals(today), {
    count: 2,
    calories: 770,
    protein: 72.3,
    carbs: 73,
    fat: 14.7,
    fiber: 4,
  });

  // Export v3 → restauration dans une base neuve
  const bundle = await buildExportBundle(db);
  assert.equal(bundle.schemaVersion, 3);
  assert.equal(bundle.manifest.counts.meal_logs, 3);
  const db2 = await freshDb();
  const counts = await restoreBundle(db2, JSON.parse(JSON.stringify(bundle)), { openTempDb: async () => createNodeDriver() });
  assert.equal(counts.meal_logs, 3);

  await deleteMealLog(db, m1.id);
  const after = await listMealsForDate(db, "2026-12-03");
  assert.equal(after.length, 1);
  assert.equal(after[0].id, m2.id);

  // Fusion SQLite + Health Connect sans doublon et séparation aujourd'hui / jours précédents
  const recent = await listRecentMeals(db, { days: 3, today: "2026-12-03" });
  const merged = mergeHealthMeals(
    recent,
    [
      { id: "hc-1", logged_date: "2026-12-03", meal_type: "lunch", name: "Doublon déjà en local", calories: 620 },
      { id: "hc-ext", logged_date: "2026-12-03", meal_type: "breakfast", name: "Repas Google Health", calories: 350, protein: 25 },
      { id: "hc-old", logged_date: "2026-12-01", meal_type: "dinner", name: "Saumon riz", calories: 600, protein: 45 },
    ],
    "2026-12-03",
  );
  assert.equal(merged.todayMeals.some((m) => m.name === "Repas Google Health"), true);
  assert.equal(merged.previousMeals.some((m) => m.name === "Saumon riz"), true);
});

test("réglages coach : consignes, objectifs bornés, lecture auto et Health Connect", async () => {
  const db = await freshDb();
  await setSetting(db, "coach_prompt", "Objectif 150g protéines/jour.");
  await setSetting(db, "coach_calorie_goal", 2200);
  await setSetting(db, "coach_protein_goal", 150);
  await setSetting(db, "coach_auto_speak", true);
  await setSetting(db, "coach_health_enabled", false);

  const s = await getSettings(db);
  assert.equal(s.coach_prompt, "Objectif 150g protéines/jour.");
  assert.equal(s.coach_calorie_goal, 2200);
  assert.equal(s.coach_protein_goal, 150);
  assert.equal(s.coach_auto_speak, true);
  assert.equal(s.coach_health_enabled, false);

  // Valeurs hors bornes ignorées → null
  await setSetting(db, "coach_calorie_goal", 50);
  await setSetting(db, "coach_protein_goal", 9999);
  const s2 = await getSettings(db);
  assert.equal(s2.coach_calorie_goal, null);
  assert.equal(s2.coach_protein_goal, null);
});

test("Health Connect & TTS : formatage contexte santé, moment du repas et nettoyage vocal", () => {
  const txt = formatHealthContext({
    available: true,
    weight: { latestKg: 78.4, latestDate: "2026-12-03", delta30dKg: -1.2 },
    sleep: { lastNightMinutes: 440, avg7dMinutes: 420 },
    activity: { steps: 6420, activeCalories: 410, totalCalories: 2350 },
  });
  assert.match(txt, /78\.4 kg.*-1\.2 kg sur 30 j/);
  assert.match(txt, /7h20.*7h/);
  assert.match(txt, /6420 pas.*410 kcal actives.*2350 kcal totales/);
  assert.equal(formatHealthContext({ available: false }), "");

  assert.equal(inferMealType(new Date("2026-12-03T08:00:00")), "breakfast");
  assert.equal(inferMealType(new Date("2026-12-03T12:30:00")), "lunch");
  assert.equal(inferMealType(new Date("2026-12-03T16:00:00")), "snack");
  assert.equal(inferMealType(new Date("2026-12-03T20:00:00")), "dinner");

  assert.equal(cleanTextForSpeech("### **Poulet** _rôti_ — `200g`"), "Poulet rôti 200g");
});

test("coachRequest & parseCoachResult : contexte complet, multi-tours, photo et déstockage sûr", () => {
  const inventory = [
    { id: "i1", name: "Blanc de poulet", quantity: "500g", location: "frigo", expiry: "2026-12-05" },
    { id: "i2", name: "Riz basmati", quantity: "1kg", location: "placard", expiry: null },
    { id: "i3", name: "Yaourt", quantity: "2", location: "frigo", expiry: "2026-12-04" },
    { id: "i4", name: "Yaourt", quantity: "4", location: "frigo", expiry: "2026-12-10" },
  ];
  const req = coachRequest({
    messages: [{ role: "user", text: "J'ai faim" }, { role: "assistant", text: "Que veux-tu ?" }],
    userText: "J'ai mangé 200g de poulet et un yaourt",
    image: { mimeType: "image/jpeg", data: "AAAA" },
    inventory,
    todayMeals: [{ name: "Café + skyr", meal_type: "breakfast", calories: 200, protein: 20, carbs: 10, fat: 2 }],
    previousMeals: [{ logged_date: "2026-12-02", meal_type: "dinner", name: "Saumon riz", calories: 600, protein: 45 }],
    healthContext: { available: true, weight: { latestKg: 78.4 }, sleep: { lastNightMinutes: 450 } },
    customPrompt: "Sois direct et court.",
    calorieGoal: 2200,
    proteinGoal: 150,
    language: "fr",
    today: "2026-12-03",
    nowTime: "12:30",
  });

  assert.match(req.system, /Sois direct et court/);
  assert.match(req.system, /Blanc de poulet \(500g\)/);
  assert.match(req.system, /reste : 2000 kcal/);
  assert.match(req.system, /Saumon riz/);
  assert.match(req.system, /78\.4 kg/);
  assert.equal(req.contents.length, 3);
  assert.equal(req.contents[2].parts[0].inlineData.data, "AAAA");

  // geminiBody passe bien contents en multi-tours
  const body = geminiBody(req);
  assert.equal(body.contents.length, 3);
  assert.equal(body.generationConfig.responseMimeType, "application/json");

  const raw = JSON.stringify({
    reply: "Super repas riche en protéines !",
    meal: {
      name: "Poulet et yaourt",
      meal_type: "lunch",
      calories: 420,
      protein: 52,
      carbs: 12,
      fat: 8,
      ingredients: [
        { stock: 1, name: "poulet", quantity: "200g", qty: 200, unit: "g" },
        { stock: 3, name: "yaourt", quantity: "1", qty: 1, unit: "pcs" }, // ambigu (2 lots homonymes) → ignoré
      ],
    },
  });
  const parsed = parseCoachResult(raw, req.inv, new Date("2026-12-03T12:35:00"));
  assert.equal(parsed.reply, "Super repas riche en protéines !");
  assert.equal(parsed.meal.calories, 420);
  assert.equal(parsed.meal.protein, 52);
  assert.equal(parsed.meal.matched.length, 1);
  assert.equal(parsed.meal.matched[0].inventoryId, "i1");
  assert.equal(parsed.meal.matched[0].baseQty, 200);
  assert.equal(parsed.meal.matched[0].baseUnit, "g");

  // Discussion sans repas → meal null
  const noMeal = parseCoachResult(JSON.stringify({ reply: "Tu peux faire un poulet au curry.", meal: null }), req.inv);
  assert.equal(noMeal.meal, null);
});

test("déduction stock en sachets / unités nommées : réduit sans supprimer tout l'article", async () => {
  const { parseQty, computeConsumeAction } = await import("../app/[locale]/app/lib.js");

  assert.deepEqual(parseQty("10 sachets"), { baseVal: 10, baseUnit: "pcs", label: "sachets" });
  assert.deepEqual(parseQty("5 sachet"), { baseVal: 5, baseUnit: "pcs", label: "sachet" });
  assert.deepEqual(parseQty("6 tranches"), { baseVal: 6, baseUnit: "pcs", label: "tranches" });

  // 10 sachets − 1 sachet = 9 sachets (pas supprimé !)
  const inv = [{ id: "t1", name: "Tisane camomille", quantity: "10 sachets" }];
  const raw = JSON.stringify({
    reply: "Bonne tisane !",
    meal: {
      name: "Tisane camomille",
      meal_type: "snack",
      calories: 5,
      ingredients: [{ stock: 1, name: "Tisane camomille", quantity: "1 sachet", qty: 1, unit: "sachet" }],
    },
  });
  const parsed = parseCoachResult(raw, inv);
  assert.equal(parsed.meal.matched.length, 1);
  assert.equal(parsed.meal.matched[0].baseQty, 1);
  assert.equal(parsed.meal.matched[0].baseUnit, "pcs");

  const act1 = computeConsumeAction(parsed.meal.matched[0], inv[0]);
  assert.deepEqual(act1, { type: "reduce", newQty: "9 sachets" });

  // 2 sachets − 1 sachet = "1 sachet" (singulier propre)
  const act2 = computeConsumeAction(parsed.meal.matched[0], { id: "t1", name: "Tisane", quantity: "2 sachets" });
  assert.deepEqual(act2, { type: "reduce", newQty: "1 sachet" });

  // 1 sachet − 1 sachet = épuisé
  const act3 = computeConsumeAction(parsed.meal.matched[0], { id: "t1", name: "Tisane", quantity: "1 sachet" });
  assert.deepEqual(act3, { type: "empty" });
});
