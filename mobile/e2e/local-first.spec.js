// Preuve A1 en mode web (docs/ANDROID-LOCAL-FIRST-2026-09.md §3) : zéro requête
// externe, persistance après arrêt/relance, gestes composés (utilisé → courses,
// courses → stock, suppression annulable), réglages, export/restauration à
// l'identique, fichier altéré refusé, migration interrompue sans dégât.
// Un seul contexte de navigateur partagé : l'IndexedDB (= « le téléphone »)
// survit entre les tests.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { SCHEMA_VERSION, DATA_TABLES } from "../src/db/schema.js";

test.describe.configure({ mode: "serial" });

let context;
let page;
let base;
const externalRequests = [];

test.beforeAll(async ({ browser, baseURL }) => {
  base = baseURL;
  context = await browser.newContext({ ...test.info().project.use, locale: "fr-CH", acceptDownloads: true });
  page = await context.newPage();
  page.on("request", (req) => {
    if (!req.url().startsWith(base) && !req.url().startsWith("data:") && !req.url().startsWith("blob:")) externalRequests.push(req.url());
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

test("premier lancement : carnet vide, base ouverte, aucune requête externe", async () => {
  await page.goto(`${base}/`);
  await expect(header()).toHaveText("0 ingrédient");
  await ready();
  expect(await page.evaluate(() => window.__myfrigo.version())).toBe(SCHEMA_VERSION);
  // Pas d'invitation à « Cook » ni à l'IA dans l'app gratuite.
  await expect(page.getByText(/plan Cook|L'IA te propose/)).toHaveCount(0);
  expect(externalRequests).toEqual([]);
});

test("ajouter un article (bouton ＋, à la main), le retrouver après un arrêt/relance", async () => {
  await page.getByTestId("add-fab").click();
  await page.getByTestId("add-manual").click();
  await page.getByPlaceholder("Nom de l'ingrédient").fill("Yaourt nature");
  await page.getByPlaceholder("Quantité (optionnel)").fill("4");
  await page.getByTestId("manual-add").click();
  await expect(header()).toHaveText("1 ingrédient");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("add-sheet")).toHaveCount(0);
  await page.reload();
  await expect(header()).toHaveText("1 ingrédient");
  await expect(page.getByText("Yaourt nature")).toBeVisible();
});

test("téléphone : les 4 onglets tiennent sur une ligne en bas, toucher un article l'ouvre en modification", async () => {
  const tops = await Promise.all(["inventory", "recipes", "favorites", "shopping"].map((k) => page.getByTestId(`tab-${k}`).evaluate((el) => el.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
  const viewport = page.viewportSize();
  expect(tops[0]).toBeGreaterThan(viewport.height / 2);
  await expect(page.getByRole("button", { name: /^✏️/ }).filter({ hasText: "✏️" })).toHaveCount(0);
  await page.getByText("Yaourt nature").click();
  await expect(page.getByText("✏️ Modifier — Yaourt nature")).toBeVisible();
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByText("✏️ Modifier — Yaourt nature")).toHaveCount(0);
});

test("exemples en un geste, « Utilisé » : retiré, compté au bilan, ajouté aux courses", async () => {
  await page.evaluate(() => window.__myfrigo.run("delete from ingredients"));
  await page.reload();
  await page.getByRole("button", { name: /Ajoute 3 articles d'exemple/ }).click();
  await expect(header()).toHaveText("3 ingrédients");
  // La ligne de l'article = celle qui porte son bouton « Modifier … Lait ».
  // (le plus profond des blocs qui le contiennent, d'où le dernier).
  const lait = page.getByTestId("inventory-row").filter({ hasText: "Lait" }).getByRole("button", { name: "✓ Utilisé" });
  await lait.click();
  await expect(header()).toHaveText("2 ingrédients");
  await expect(page.getByText(/1 article utilisé à temps|1 .*sauvé/)).toBeVisible();
  await expect(page.getByTestId("shopping-badge")).toHaveText("1");
  // Double appui impossible : l'article n'existe plus, rien n'est ajouté deux fois.
  expect(await page.evaluate(() => window.__myfrigo.query("select count(*) as n from shopping_list"))).toEqual([{ n: 1 }]);
});

test("courses cochées → vérification → stock, dans la même transaction", async () => {
  await page.getByTestId("tab-shopping").click();
  await page.getByPlaceholder("Article (ex : lait)").fill("Beurre");
  await page.getByRole("button", { name: "Ajouter à la liste" }).click();
  // Case contrôlée : l'état suit l'écriture en base (asynchrone), d'où click + attente.
  for (const name of ["Lait", "Beurre"]) {
    await page.getByRole("checkbox", { name }).click();
    await expect(page.getByRole("checkbox", { name })).toBeChecked();
  }
  await page.getByRole("button", { name: /Acheté ! Transférer au stock \(2\)/ }).click();
  await page.getByRole("button", { name: /Ajouter au stock \(2\)/ }).click();
  await expect(page.getByTestId("shopping-badge")).toHaveCount(0);
  await page.getByTestId("tab-inventory").click();
  await expect(header()).toHaveText("4 ingrédients");
  expect(await page.evaluate(() => window.__myfrigo.query("select count(*) as n from shopping_list"))).toEqual([{ n: 0 }]);
});

test("suppression groupée annulable, puis appliquée", async () => {
  await page.getByRole("button", { name: "Sélectionner" }).click();
  await page.getByRole("checkbox", { name: "Beurre" }).click();
  await page.getByRole("button", { name: "🗑️ Supprimer" }).click();
  await page.getByRole("button", { name: /Annuler/ }).click();
  await expect(header()).toHaveText("4 ingrédients");
  await page.getByRole("button", { name: "Sélectionner" }).click();
  await page.getByRole("checkbox", { name: "Beurre" }).click();
  await page.getByRole("button", { name: "🗑️ Supprimer" }).click();
  await expect(header()).toHaveText("3 ingrédients", { timeout: 15_000 });
  await page.reload();
  await expect(header()).toHaveText("3 ingrédients");
});

test("recette perso : enregistrée, portions adaptables sans IA ni abonnement", async () => {
  await page.getByTestId("tab-favorites").click();
  await page.getByRole("button", { name: /Ajouter ma propre recette/ }).click();
  await page.getByPlaceholder("Nom de la recette").fill("Riz aux tomates");
  await page.getByPlaceholder(/Ingrédients et étapes/).fill("- 200 g de riz\n- 2 tomates\n1. Cuire le riz");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await page.getByRole("button", { name: "Riz aux tomates", exact: true }).click();
  await expect(page.getByText(/Personnes :/)).toBeVisible();
  await expect(page.getByText(/plan Cook/)).toHaveCount(0);
  await expect(page.getByText(/ajoute ta clé Gemini/)).toBeVisible();
});

test("réglages : emplacement perso, langue, rappels indisponibles hors Android", async () => {
  await page.getByTestId("tab-inventory").click();
  await page.getByTestId("open-settings").click();
  await expect(page.getByText("Réglages", { exact: true })).toBeVisible();
  await expect(page.getByTestId("reminders-status")).toHaveText("Disponible dans l'app Android uniquement.");
  await page.getByLabel("Nom de l'emplacement").fill("Cave");
  await page.getByRole("button", { name: "+ Ajouter" }).click();
  await expect(page.getByText("Cave", { exact: true })).toBeVisible();
  await expect(page.getByTestId("version")).toContainText(`schéma v${SCHEMA_VERSION}`);
  await page.getByTestId("language").selectOption("de");
  await expect(page.getByText("Einstellungen", { exact: true })).toBeVisible();
  await page.getByTestId("language").selectOption("");
  await expect(page.getByText("Réglages", { exact: true })).toBeVisible();
  await page.getByTestId("settings-back").click();
  await expect(page.getByRole("button", { name: /Cave/ }).first()).toBeVisible();
});

test("200 articles, export puis restauration à l'identique (empreinte SHA-256)", async () => {
  expect(await page.evaluate(() => window.__myfrigo.seed(200))).toBe(203);
  await page.reload();
  await expect(header()).toHaveText("203 ingrédients");
  const before = await page.evaluate(() => window.__myfrigo.fingerprint());
  await page.getByTestId("open-settings").click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export").click()]);
  const file = test.info().outputPath("export.json");
  await download.saveAs(file);
  const bundle = JSON.parse(fs.readFileSync(file, "utf8"));
  expect(bundle.format).toBe("myfrigo-local-export");
  expect(Object.keys(bundle.data).sort()).toEqual([...DATA_TABLES].sort());
  expect(bundle.manifest.counts.ingredients).toBe(203);

  // Le carnet change, puis on restaure le fichier : retour exact à l'état exporté.
  await page.evaluate(() => window.__myfrigo.run("delete from ingredients where name like 'Article 1%'"));
  await page.reload();
  await expect(page.getByTestId("counts")).toContainText("103 articles");
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("restore-input").setInputFiles(file);
  await expect(page.getByText("Carnet restauré : 203 articles")).toBeVisible();
  await expect(page.getByTestId("counts")).toContainText("203 articles");
  expect(await page.evaluate(() => window.__myfrigo.fingerprint())).toBe(before);
  // Une copie « avant-restauration » a été faite.
  await expect(page.getByTestId("backup-row").first()).toContainText("avant-restauration");

  // Fichier altéré : refusé, carnet intact.
  bundle.data.ingredients[0].name = "Modifié";
  const bad = test.info().outputPath("altere.json");
  fs.writeFileSync(bad, JSON.stringify(bundle));
  await page.getByTestId("restore-input").setInputFiles(bad);
  await expect(page.getByText(/Restauration impossible : Empreinte/)).toBeVisible();
  expect(await page.evaluate(() => window.__myfrigo.fingerprint())).toBe(before);
});

test("migration interrompue : version et données intactes, copie préalable, réouverture normale", async () => {
  const res = await page.evaluate(() => window.__myfrigo.simulateInterruptedMigration());
  expect(res.error).toMatch(/panne simulée/);
  expect(res.versionAfter).toBe(res.versionBefore);
  expect(res.countAfter).toBe(res.countBefore);
  expect(res.tableCreated).toBe(false);
  expect(res.backupsAfter).toBe(res.backupsBefore + 1);
  await page.goto(`${base}/`);
  await expect(header()).toHaveText(`${res.countBefore} ingrédients`);
  expect(externalRequests).toEqual([]);
});
