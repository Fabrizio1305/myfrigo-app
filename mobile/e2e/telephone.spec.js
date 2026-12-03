// Refonte téléphone (R1-R3, 25/10) en mode web : ménage d'un emplacement (tout sélectionner),
// « À consommer en priorité », mode sombre, mémoire par article (courses → stock prérempli),
// code-barres (Open Food Facts intercepté, puis retrouvé sans réseau), cuisines gardées.
import { test, expect } from "@playwright/test";

test.describe.configure({ mode: "serial" });

const OFF = "https://world.openfoodfacts.org";
let context;
let page;
let base;
let offCalls = 0;
const external = [];

test.beforeAll(async ({ browser, baseURL }) => {
  base = baseURL;
  context = await browser.newContext({ ...test.info().project.use, locale: "fr-CH" });
  await context.route(`${OFF}/**`, (route) => {
    offCalls++;
    return route.fulfill({ json: { product: { product_name: "Nutella", quantity: "400 g", categories_tags: ["en:spreads"] } } });
  });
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
const ready = () => page.waitForFunction(() => window.__myfrigo?.ready === true);

async function addManual(name, { qty = "", location, expiry } = {}) {
  await page.getByTestId("add-fab").click();
  await page.getByTestId("add-manual").click();
  await page.getByPlaceholder("Nom de l'ingrédient").fill(name);
  if (qty) await page.getByPlaceholder("Quantité (optionnel)").fill(qty);
  if (location) await page.getByRole("combobox", { name: /Choisir la destination/ }).selectOption(location);
  if (expiry) await page.getByLabel("Date d'expiration (optionnel)").fill(expiry);
  await page.getByTestId("manual-add").click();
  // Ajout enregistré (le formulaire se vide pour enchaîner), puis on ferme la feuille.
  await expect(page.getByPlaceholder("Nom de l'ingrédient")).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("add-sheet")).toHaveCount(0);
}

const inDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

test("« À consommer en priorité » en tête, puis ménage d'un emplacement en deux gestes", async () => {
  await page.goto(`${base}/`);
  await ready();
  await page.evaluate(() => window.__myfrigo.seed(9)); // 9 articles répartis frigo / congélateur / placard
  await page.reload();
  await expect(header()).toHaveText("9 ingrédients");
  await expect(page.getByTestId("priority-title")).toBeVisible();
  // Ménage : filtre Frigo, tout sélectionner, supprimer.
  await page.getByRole("button", { name: "🌡️ Frigo" }).click();
  await page.getByRole("button", { name: "Sélectionner" }).click();
  await page.getByTestId("select-all").click();
  await expect(page.getByText("3 sélectionnés")).toBeVisible();
  await page.getByRole("button", { name: "🗑️ Supprimer" }).click();
  await expect(header()).toHaveText("6 ingrédients", { timeout: 15_000 });
  await page.getByRole("button", { name: "Tout", exact: true }).click();
});

test("mode sombre choisi dans Réglages, gardé au redémarrage", async () => {
  await page.getByTestId("open-settings").click();
  await page.getByTestId("theme").selectOption("dark");
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("dark");
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("dark");
  await page.getByTestId("theme").selectOption("light");
  await page.getByTestId("settings-back").click();
});

test("mémoire : un article déjà connu revient des courses avec son emplacement et sa date estimée", async () => {
  await addManual("Yaourt grec", { qty: "4", location: "frigo", expiry: inDays(12) });
  await page.getByTestId("inventory-row").filter({ hasText: "Yaourt grec" }).getByRole("button", { name: "✓ Utilisé" }).click();
  await page.getByTestId("tab-shopping").click();
  await page.getByRole("checkbox", { name: "Yaourt grec" }).click();
  await expect(page.getByRole("checkbox", { name: "Yaourt grec" })).toBeChecked();
  await page.getByRole("button", { name: /Acheté ! Transférer au stock/ }).click();
  const sheet = page.getByTestId("review-sheet");
  await expect(sheet.getByText(/Prérempli d'après tes ajouts précédents/)).toBeVisible();
  await expect(sheet.getByRole("combobox")).toHaveValue("frigo");
  await expect(sheet.getByLabel("Date d'expiration (optionnel)")).toHaveValue(inDays(12));
  await sheet.getByRole("button", { name: /Ajouter au stock/ }).click();
  await page.getByTestId("tab-inventory").click();
  await expect(page.getByTestId("inventory-row").filter({ hasText: "Yaourt grec" })).toHaveCount(1);
});

test("saisie à la main : un nom connu préremplit emplacement et quantité", async () => {
  await page.getByTestId("add-fab").click();
  await page.getByTestId("add-manual").click();
  await page.getByPlaceholder("Nom de l'ingrédient").fill("yaourt grec");
  await page.getByPlaceholder("Quantité (optionnel)").focus(); // quitter le nom
  await expect(page.getByPlaceholder("Quantité (optionnel)")).toHaveValue("4");
  await expect(page.getByText("Prérempli d'après tes ajouts précédents.")).toBeVisible();
  await page.keyboard.press("Escape");
});

test("code-barres : fiche Open Food Facts, puis le même code retrouvé sans réseau", async () => {
  await page.evaluate(() => { window.__myfrigoNextBarcode = "3017620422003"; });
  await page.getByTestId("add-fab").click();
  await page.getByTestId("add-barcode").click();
  const sheet = page.getByTestId("review-sheet");
  await expect(sheet.getByRole("textbox", { name: "Nom de l'ingrédient" })).toHaveValue("Nutella");
  await sheet.getByRole("button", { name: /Ajouter au stock \(1\)/ }).click();
  await expect(page.getByTestId("inventory-row").filter({ hasText: "Nutella" })).toHaveCount(1);
  expect(offCalls).toBe(1);
  await page.evaluate(() => { window.__myfrigoNextBarcode = "3017620422003"; });
  await page.getByTestId("add-fab").click();
  await page.getByTestId("add-barcode").click();
  await expect(page.getByText("Déjà scanné : retrouvé sans réseau.")).toBeVisible();
  expect(offCalls).toBe(1);
  await page.getByTestId("review-sheet").getByRole("button", { name: "Annuler" }).click();
  expect([...new Set(external)]).toEqual(["world.openfoodfacts.org"]);
});

test("recettes : options repliées, cuisines cochées gardées après redémarrage", async () => {
  await page.evaluate(() => localStorage.setItem("myfrigo.gemini.key", "cle-de-test"));
  await page.reload();
  await page.getByTestId("tab-recipes").click();
  await expect(page.getByRole("button", { name: "Que puis-je cuisiner ?" })).toBeVisible();
  await expect(page.getByTestId("recipes-options")).toHaveCount(0);
  await page.getByTestId("recipes-refine").click();
  await page.getByRole("button", { name: /Suisse/ }).click();
  // Enregistré dans le carnet (et écrit sur le stockage du navigateur) avant de relancer.
  await expect.poll(() => page.evaluate(() => window.__myfrigo.query("select value from settings where key = 'preferred_cuisines'"))).toEqual([{ value: '["suisse"]' }]);
  await page.waitForTimeout(300);
  await page.reload();
  await page.getByTestId("tab-recipes").click();
  await expect(page.getByTestId("recipes-active")).toContainText("Suisse");
});
