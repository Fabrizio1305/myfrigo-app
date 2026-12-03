// Usage personnel (docs/ARRET-2026-10.md), en mode web : IA avec la clé de l'utilisateur
// (faux Gemini) et copies du carnet dans kDrive (faux kDrive, mêmes routes que l'API
// Infomaniak). Les deux hôtes sont interceptés : aucune requête ne sort, et aucune autre
// adresse que ces deux-là n'est appelée.
import { test, expect } from "@playwright/test";

test.describe.configure({ mode: "serial" });

const GEMINI = "https://generativelanguage.googleapis.com";
const KDRIVE = "https://api.infomaniak.com";
let context;
let page;
let base;
const external = [];
const geminiKeys = [];

// Faux kDrive en mémoire : espace privé (5), dossiers, envois, téléchargements, suppressions.
function fakeKdrive() {
  let nextId = 100;
  const nodes = new Map([[1, { id: 1, type: "dir", name: "root", parent: 0 }], [5, { id: 5, type: "dir", name: "Private", parent: 1, visibility: "is_private_space" }]]);
  return async (route) => {
    const req = route.request();
    if (req.headers().authorization !== "Bearer bon-jeton") return route.fulfill({ status: 401, json: { result: "error" } });
    const u = new URL(req.url());
    const method = req.method();
    let m;
    if (method === "GET" && (m = u.pathname.match(/\/files\/(\d+)\/files$/))) {
      const data = [...nodes.values()].filter((n) => n.parent === Number(m[1])).map((n) => ({ id: n.id, name: n.name, type: n.type, visibility: n.visibility, size: n.bytes?.length, added_at: 1 }));
      return route.fulfill({ json: { result: "success", data, has_more: false } });
    }
    if (method === "POST" && (m = u.pathname.match(/\/files\/(\d+)\/directory$/))) {
      const id = nextId++;
      nodes.set(id, { id, type: "dir", name: JSON.parse(req.postData()).name, parent: Number(m[1]) });
      return route.fulfill({ json: { result: "success", data: { id } } });
    }
    if (method === "POST" && u.pathname.endsWith("/upload")) {
      const id = nextId++;
      nodes.set(id, { id, type: "file", name: u.searchParams.get("file_name"), parent: Number(u.searchParams.get("directory_id")), bytes: req.postDataBuffer() });
      return route.fulfill({ json: { result: "success", data: { id } } });
    }
    if (method === "GET" && (m = u.pathname.match(/\/files\/(\d+)\/download$/))) return route.fulfill({ body: nodes.get(Number(m[1])).bytes, contentType: "application/octet-stream" });
    if (method === "DELETE" && (m = u.pathname.match(/\/files\/(\d+)$/))) {
      nodes.delete(Number(m[1]));
      return route.fulfill({ json: { result: "success" } });
    }
    return route.fulfill({ status: 404, json: { result: "error" } });
  };
}

// Faux Gemini : vérification de clé (GET) et réponses selon la tâche (schéma demandé).
async function fakeGemini(route) {
  const req = route.request();
  geminiKeys.push(req.headers()["x-goog-api-key"]);
  if (req.method() === "GET") return route.fulfill({ json: { name: "models/gemini-3.6-flash" } });
  const body = JSON.parse(req.postData());
  const schema = JSON.stringify(body.generationConfig.responseJsonSchema || {});
  let text;
  if (schema.includes('"meal"')) {
    text = JSON.stringify({
      reply: "Bon choix ! Voici l'estimation pour ton omelette.",
      meal: {
        name: "Omelette 3 oeufs",
        meal_type: "lunch",
        calories: 380,
        protein: 28,
        carbs: 4,
        fat: 26,
        fiber: 0,
        ingredients: [{ stock: 2, name: "Oeufs", quantity: "3", qty: 3, unit: "pcs" }],
      },
    });
  } else if (schema.includes("ingredients")) {
    text = JSON.stringify({ ingredients: [{ name: "lait", quantity: "2 dl", qty: 2, unit: "dl", staple: false, stock: 1 }, { name: "farine", quantity: "100 g", qty: 100, unit: "g", staple: false, stock: null }] });
  } else if (schema.includes("items")) {
    text = JSON.stringify({ items: [
      { name: "Lait", quantity: "1l", location: "frigo", expiry: null, expiry_days_estimate: 6, action: "add" },
      { name: "Oeufs", quantity: "6", location: "frigo", expiry: null, expiry_days_estimate: 20, action: "add" },
    ] });
  } else {
    text = "**Crêpes du soir**\n\n⏱ Temps : 20 min\n\n🧂 Ingrédients :\n- Lait (2 dl)\n- farine (100 g)\n\n📋 Étapes :\n1. Mélanger.\n2. Cuire.";
  }
  return route.fulfill({ json: { candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }] } });
}

test.beforeAll(async ({ browser, baseURL }) => {
  base = baseURL;
  context = await browser.newContext({ ...test.info().project.use, locale: "fr-CH" });
  await context.route(`${GEMINI}/**`, fakeGemini);
  await context.route(`${KDRIVE}/**`, fakeKdrive());
  page = await context.newPage();
  page.on("request", (req) => {
    const url = req.url();
    if (!url.startsWith(base) && !url.startsWith("data:") && !url.startsWith("blob:")) external.push(new URL(url).host);
  });
  page.on("pageerror", (err) => {
    throw err;
  });
});

test.afterAll(async () => {
  await context?.close();
});

const header = () => page.getByTestId("item-count");

test("sans clé : l'app marche sans IA et l'onglet Recettes renvoie aux réglages", async () => {
  await page.goto(`${base}/`);
  await expect(header()).toHaveText("0 ingrédient");
  await expect(page.getByText("🎙️ Dicte tes ingrédients")).toHaveCount(0);
  await page.getByTestId("tab-recipes").click();
  await expect(page.getByTestId("ai-no-key")).toBeVisible();
  expect(external).toEqual([]);
});

test("clé Gemini vérifiée puis gardée sur le téléphone ; la dictée analysée ajoute les articles", async () => {
  await page.getByRole("button", { name: "Ouvrir les réglages" }).click();
  await page.getByTestId("ai-key").fill("ma-cle-de-test");
  await page.getByTestId("ai-save").click();
  await expect(page.getByTestId("ai-status")).toHaveText("Clé enregistrée ✓");
  expect(geminiKeys).toEqual(["ma-cle-de-test"]);
  await page.getByTestId("settings-back").click();
  await page.getByTestId("tab-inventory").click();
  await page.getByTestId("add-fab").click();
  await page.getByTestId("add-voice").click();
  await page.getByRole("textbox", { name: "🎙️ Dicte tes ingrédients" }).fill("un litre de lait et six oeufs");
  await page.getByRole("button", { name: "Analyser et ajouter" }).click();
  await expect(header()).toHaveText("2 ingrédients");
  await expect(page.getByTestId("add-sheet")).toHaveCount(0);
  // Dates estimées par l'IA, marquées comme telles (≈).
  expect(await page.evaluate(() => window.__myfrigo.query("select name, expiry_estimated from ingredients order by name"))).toEqual([
    { name: "Lait", expiry_estimated: 1 },
    { name: "Oeufs", expiry_estimated: 1 },
  ]);
});

test("recettes depuis le stock, sauvegarde en favori, vérification du stock de la recette", async () => {
  await page.getByTestId("tab-recipes").click();
  // Options repliées ; moments et cuisines traduits (régression du 25/10 : « moments.matin »).
  await expect(page.getByTestId("recipes-options")).toHaveCount(0);
  await page.getByTestId("recipes-refine").click();
  await expect(page.getByText(/moments\.|cuisines\./)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Suisse/ })).toBeVisible();
  await page.getByRole("button", { name: "Que puis-je cuisiner ?" }).click();
  await expect(page.getByText("Crêpes du soir").first()).toBeVisible();
  await page.getByRole("button", { name: "⭐ Sauvegarder" }).click();
  await page.getByRole("button", { name: /Sauvegarder|Enregistrer/ }).last().click();
  await page.getByTestId("tab-favorites").click();
  await page.getByRole("button", { name: /Recettes du/ }).first().click();
  await page.getByRole("button", { name: "🔍 Vérifier mon stock" }).first().click();
  // « lait » est en stock (déstockable), « farine » manque.
  await expect(page.getByText(/farine/i).last()).toBeVisible();
  await expect(page.getByRole("button", { name: /Ajouter les manquants/ })).toBeVisible();
  expect(new Set(geminiKeys)).toEqual(new Set(["ma-cle-de-test"]));
});

test("kDrive : liaison, copie, restauration du carnet depuis la copie", async () => {
  await page.getByTestId("tab-inventory").click();
  await page.getByTestId("open-settings").click();
  await page.getByTestId("kdrive-token").fill("bon-jeton");
  await page.getByTestId("kdrive-id").fill("123456");
  await page.getByTestId("kdrive-link").click();
  await expect(page.getByText("Relié : Private → MyFrigo app")).toBeVisible();
  await page.getByTestId("kdrive-backup").click();
  await expect(page.getByText("Copie envoyée (2 articles)")).toBeVisible();
  await expect(page.getByTestId("kdrive-row")).toHaveCount(1);
  const before = await page.evaluate(() => window.__myfrigo.fingerprint());

  await page.evaluate(() => window.__myfrigo.run("delete from ingredients"));
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("kdrive-row").getByRole("button", { name: "Restaurer" }).click();
  await expect(page.getByText("Carnet restauré : 2 articles")).toBeVisible();
  expect(await page.evaluate(() => window.__myfrigo.fingerprint())).toBe(before);
  // Aucun autre service que Gemini et kDrive n'a été appelé.
  expect([...new Set(external)].sort()).toEqual(["api.infomaniak.com", "generativelanguage.googleapis.com"]);
});

test("coach nutrition : consignes, Health Connect simulé, validation repas + déstockage", async () => {
  // Simule le pont natif Health Connect dans le navigateur de test.
  await page.evaluate(() => {
    window.__HC_WRITTEN__ = [];
    window.__MYFRIGO_HEALTH_MOCK__ = {
      isAvailable: async () => ({ available: true, status: "available" }),
      checkPermissions: async () => ({
        granted: ["write_nutrition", "read_weight", "read_sleep", "read_steps"],
        canWriteNutrition: true,
        canReadWeight: true,
        canReadSleep: true,
        canReadActivity: true,
        allGranted: true,
      }),
      readContext: async () => ({
        available: true,
        weight: { latestKg: 78.5, latestDate: "2026-12-03", delta30dKg: -0.5 },
        sleep: { lastNightMinutes: 440, avg7dMinutes: 430 },
        activity: { steps: 5200, activeCalories: 350, totalCalories: 2100 },
      }),
      writeNutrition: async (meal) => {
        window.__HC_WRITTEN__.push(meal);
        return { id: "hc-test-1" };
      },
    };
  });

  // Réglages Coach (déjà sur l'écran Réglages après le test kDrive)
  await page.getByTestId("coach-prompt-input").fill("Objectif 140g protéines, réponses courtes.");
  await page.getByTestId("coach-cal-goal").fill("2200");
  await page.getByTestId("coach-prot-goal").fill("140");
  await page.getByTestId("coach-settings-save").click();
  await page.getByTestId("settings-back").click();

  // Onglet Coach : contexte Health Connect visible + échange + validation éditée
  await page.getByTestId("tab-coach").click();
  await expect(page.getByTestId("coach-hc-chips")).toContainText("78.5 kg");
  await expect(page.getByTestId("coach-hc-chips")).toContainText("7h20");

  await page.getByTestId("coach-input").fill("J'ai mangé une omelette avec 3 oeufs");
  await page.getByTestId("coach-send-btn").click();

  await expect(page.getByTestId("meal-validation-card")).toBeVisible();
  // Ajustement manuel avant validation
  await page.getByTestId("meal-kcal-input").fill("400");
  await page.getByTestId("validate-meal-btn").click();

  await expect(page.getByTestId("meal-validated-badge")).toContainText("400 kcal");
  await expect(page.getByTestId("coach-today-summary")).toContainText("400 / 2200 kcal");

  const written = await page.evaluate(() => window.__HC_WRITTEN__);
  expect(written.length).toBe(1);
  expect(written[0].calories).toBe(400);
  expect(written[0].protein).toBe(28);
  expect(written[0].carbs).toBe(4);
  expect(written[0].fat).toBe(26);

  // Une seconde proposition peut être ignorée sans rien envoyer
  await page.getByTestId("coach-input").fill("Une autre idée");
  await page.getByTestId("coach-send-btn").click();
  await expect(page.getByTestId("dismiss-meal-btn")).toBeVisible();
  await page.getByTestId("dismiss-meal-btn").click();
  await expect(page.getByTestId("meal-dismissed-badge")).toBeVisible();
  expect(await page.evaluate(() => window.__HC_WRITTEN__.length)).toBe(1);

  // Aller dans Réglages puis revenir conserve l'onglet Coach et la discussion en cours
  await page.getByTestId("open-settings").click();
  await page.getByTestId("settings-back").click();
  await expect(page.getByTestId("coach-view")).toBeVisible();
  await expect(page.getByTestId("meal-validated-badge")).toContainText("400 kcal");
});
