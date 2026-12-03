// App Android, usage personnel (23/10) : tâches IA préparées dans l'app, appel direct à Gemini
// avec la clé de l'utilisateur, copies du carnet dans kDrive. Faux Gemini et faux kDrive :
// aucune requête ne sort. Voir docs/ARRET-2026-10.md.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Alias `@/` (racine du dépôt), comme Vite et jsconfig.json.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("@/")) return nextResolve(specifier, context);
    const base = new URL(`../${specifier.slice(2)}`, import.meta.url);
    for (const ext of ["", ".js", ".jsx", "/index.js"]) {
      const candidate = new URL(base.href + ext);
      const path = fileURLToPath(candidate);
      if (existsSync(path) && (ext !== "" || /\.(m?js|jsx)$/.test(path))) return nextResolve(candidate.href, context);
    }
    return nextResolve(specifier, context);
  },
});

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };

const tasks = await import("../mobile/src/ai/tasks.js");
const gemini = await import("../mobile/src/platform/gemini.js");
const { kdriveRemote, setupKdrive, kdriveConfig } = await import("../mobile/src/platform/kdrive.js");
const cloud = await import("../mobile/src/data/cloudBackup.js");
const { createNodeDriver } = await import("../mobile/src/db/nodeDriver.js");
const { runMigrations } = await import("../mobile/src/db/migrations.js");
const { addIngredient } = await import("../mobile/src/data/inventory.js");
const { notebookFingerprint } = await import("../mobile/src/data/exportImport.js");

async function freshDb() {
  const db = createNodeDriver();
  await runMigrations(db);
  return db;
}

test("dictée : articles nettoyés, date estimée calculée depuis les jours, retrait seulement explicite", () => {
  const req = tasks.parseRequest("  2 litres de lait, j'ai fini le beurre ", "2026-10-23");
  assert.equal(req.prompt, "2 litres de lait, j'ai fini le beurre");
  assert.equal(req.thinking, "minimal");
  assert.ok(req.schema);
  const raw = JSON.stringify({ items: [
    { name: "lait", quantity: "2l", location: "frigo", expiry: null, expiry_days_estimate: 7, action: "add" },
    { name: "beurre", quantity: "", location: "frigo", expiry: null, expiry_days_estimate: null, action: "remove" },
  ] });
  const items = tasks.parseResult(raw, "2026-10-23");
  assert.deepEqual(items[0], { name: "lait", quantity: "2l", location: "frigo", expiry: "2026-10-30", expiry_estimated: true, action: "add" });
  assert.equal(items[1].action, "remove");
  // Date dite (« jusqu'au 3 novembre ») : gardée telle quelle, pas marquée « estimée ».
  assert.match(req.system, /aujourd'hui 2026-10-23\. Date sans année ou sans mois : la prochaine occurrence/);
  const dated = tasks.parseResult(JSON.stringify({ items: [{ name: "yaourts", quantity: "2", location: "frigo", expiry: "2026-11-03", expiry_days_estimate: 10, action: "add" }] }), "2026-10-23");
  assert.deepEqual([dated[0].expiry, dated[0].expiry_estimated], ["2026-11-03", false]);
  assert.equal(tasks.parseRequest("   ", "2026-10-23"), null);
  assert.throws(() => tasks.parseRequest("x".repeat(4001), "2026-10-23"), /text_too_long/);
  assert.throws(() => tasks.parseResult("{\"items\":[{\"name\":\"x\",\"location\":\"cave\"}]}", "2026-10-23"));
});

test("photo : jamais de retrait, même si l'IA en propose un", () => {
  const req = tasks.scanRequest("receipt", "fr", { data: "AAAA", mimeType: "image/jpeg" });
  assert.match(req.system, /ticket de caisse/);
  const items = tasks.scanResult(JSON.stringify({ items: [{ name: "pain", quantity: "", location: "placard", expiry: null, expiry_days_estimate: null, action: "remove" }] }), "2026-10-23");
  assert.equal(items[0].action, "add");
});

test("recettes : inventaire, moment et nombre de personnes dans la consigne ; inventaire vide = rien", () => {
  const req = tasks.recipesRequest({ inventory: [{ name: "Riz", quantity: "500g", location: "placard", expiry: null }], moments: ["soir"], persons: 3, today: "2026-10-23", language: "fr" });
  assert.match(req.prompt, /- Riz \(500g\)/);
  assert.match(req.prompt, /3 personnes/);
  assert.equal(req.thinking, "low");
  assert.equal(tasks.recipesRequest({ inventory: [], today: "2026-10-23" }), null);
});

test("vérification de stock : correspondance unique déstockable, homonymes ambigus, absents manquants", () => {
  const inv = [{ id: "a", name: "Riz" }, { id: "b", name: "Tomates" }, { id: "c", name: "Tomates" }];
  const req = tasks.checkRequest("- 200 g de riz\n- 2 tomates\n- 1 oignon", inv);
  assert.match(req.prompt, /1\. Riz/);
  const raw = JSON.stringify({ ingredients: [
    { name: "riz", quantity: "200 g", qty: 200, unit: "g", staple: false, stock: 1 },
    { name: "tomates", quantity: "2", qty: 2, unit: "pcs", staple: false, stock: 2 },
    { name: "oignon", quantity: "1", qty: 1, unit: "pcs", staple: false, stock: null },
  ] });
  const res = tasks.checkResult(raw, req.inv);
  assert.deepEqual(res.matched.map((m) => [m.inventoryId, m.baseQty, m.baseUnit]), [["a", 200, "g"]]);
  assert.deepEqual(res.ambiguous.map((m) => m.name), ["tomates"]);
  assert.deepEqual(res.missing.map((m) => m.name), ["oignon"]);
});

function fakeFetch(handler) {
  const calls = [];
  const impl = async (url, init = {}) => {
    calls.push({ url, init });
    const { status = 200, json } = await handler(url, init, calls.length);
    return { ok: status >= 200 && status < 300, status, json: async () => json };
  };
  return { impl, calls };
}

test("Gemini : clé exigée, routage par tâche, repli 404/429, timeout et thinkingLevel", async () => {
  await assert.rejects(gemini.runGemini({ system: "s", prompt: "p" }, { key: "" }), (e) => e.code === "no_key");

  // Routage par tâche : parse → MODEL_FAST d'abord ; recipes → MODEL_SMART d'abord.
  const parseCall = fakeFetch(() => ({ json: { candidates: [{ finishReason: "STOP", content: { parts: [{ text: "ok" }] } }] } }));
  await gemini.runGemini({ kind: "parse", system: "s", prompt: "p", thinking: "minimal" }, { key: "k", fetchImpl: parseCall.impl });
  assert.match(parseCall.calls[0].url, new RegExp(`/models/${gemini.MODEL_FAST}:generateContent`));
  assert.deepEqual(JSON.parse(parseCall.calls[0].init.body).generationConfig.thinkingConfig, { thinkingLevel: "minimal" });

  // Repli sur 404 : recipes commence par MODEL_SMART puis bascule sur MODEL_FAST.
  const ok = fakeFetch((url) => (url.includes(gemini.MODEL_SMART) ? { status: 404, json: {} } : { json: { candidates: [{ finishReason: "STOP", content: { parts: [{ text: "pensée", thought: true }, { text: "réponse" }] } }] } }));
  assert.equal(await gemini.runGemini({ kind: "recipes", system: "s", prompt: "p", thinking: "low" }, { key: "k", fetchImpl: ok.impl }), "réponse");
  assert.equal(ok.calls.length, 2);
  assert.match(ok.calls[0].url, new RegExp(`/models/${gemini.MODEL_SMART}:generateContent`));
  assert.match(ok.calls[1].url, new RegExp(`/models/${gemini.MODEL_FAST}:generateContent`));
  const body = JSON.parse(ok.calls[0].init.body);
  assert.deepEqual(body.generationConfig.thinkingConfig, { thinkingLevel: "low" });
  assert.equal(ok.calls[0].init.headers["x-goog-api-key"], "k");

  // Repli sur 429 : si le 1er modèle atteint son quota, bascule sur le 2e ; si les deux échouent → quota_exceeded.
  const fallback429 = fakeFetch((url) => (url.includes(gemini.MODEL_SMART) ? { status: 429, json: {} } : { json: { candidates: [{ finishReason: "STOP", content: { parts: [{ text: "repli 429" }] } }] } }));
  assert.equal(await gemini.runGemini({ kind: "recipes", system: "s", prompt: "p" }, { key: "k", fetchImpl: fallback429.impl }), "repli 429");
  assert.equal(fallback429.calls.length, 2);

  const bad = fakeFetch(() => ({ status: 400, json: { error: { message: "API key not valid" } } }));
  await assert.rejects(gemini.runGemini({ system: "s", prompt: "p" }, { key: "k", fetchImpl: bad.impl }), (e) => e.code === "bad_key");
  const quota = fakeFetch(() => ({ status: 429, json: {} }));
  await assert.rejects(gemini.runGemini({ system: "s", prompt: "p" }, { key: "k", fetchImpl: quota.impl }), (e) => e.code === "quota_exceeded");
  assert.equal(quota.calls.length, 2);

  // Timeout via AbortController → ai_failed avec reason: "timeout".
  const slowFetch = (_url, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
  });
  await assert.rejects(
    gemini.runGemini({ system: "s", prompt: "p" }, { key: "k", fetchImpl: slowFetch, timeout: 15 }),
    (e) => e.code === "ai_failed" && e.reason === "timeout",
  );

  // checkGeminiKey : repli sur MODELS[1] si MODELS[0] renvoie 404.
  const keyFallback = fakeFetch((url) => (url.includes(gemini.MODELS[0]) ? { status: 404, json: {} } : { json: { name: `models/${gemini.MODELS[1]}` } }));
  assert.equal(await gemini.checkGeminiKey("k", { fetchImpl: keyFallback.impl }), true);
  assert.equal(keyFallback.calls.length, 2);

  gemini.setGeminiKey(" ma-clé ");
  assert.equal(gemini.geminiKey(), "ma-clé");
  gemini.setGeminiKey("");
  assert.equal(gemini.hasGeminiKey(), false);
});

// Faux kDrive : dossiers et fichiers en mémoire, mêmes routes que l'API Infomaniak.
function fakeKdrive() {
  let nextId = 100;
  const nodes = new Map([[1, { id: 1, type: "dir", name: "root", parent: 0 }], [5, { id: 5, type: "dir", name: "Private", parent: 1, visibility: "is_private_space" }]]);
  const request = async ({ method, url, headers, body }) => {
    if (headers.Authorization !== "Bearer bon-jeton") return { status: 401, data: { result: "error" } };
    const u = new URL(url);
    let m;
    if (method === "GET" && (m = u.pathname.match(/\/files\/(\d+)\/files$/))) {
      return { status: 200, data: { result: "success", data: [...nodes.values()].filter((n) => n.parent === Number(m[1])).map((n) => ({ id: n.id, name: n.name, type: n.type, visibility: n.visibility, size: n.bytes?.length, added_at: 1 })), has_more: false } };
    }
    if (method === "POST" && (m = u.pathname.match(/\/files\/(\d+)\/directory$/))) {
      const id = nextId++;
      nodes.set(id, { id, type: "dir", name: body.name, parent: Number(m[1]) });
      return { status: 200, data: { result: "success", data: { id } } };
    }
    if (method === "POST" && u.pathname.endsWith("/upload")) {
      const parent = Number(u.searchParams.get("directory_id"));
      const name = u.searchParams.get("file_name");
      if ([...nodes.values()].some((n) => n.parent === parent && n.name === name)) return { status: 400, data: { result: "error", error: { code: "conflict_error" } } };
      const id = nextId++;
      nodes.set(id, { id, type: "file", name, parent, bytes: body });
      return { status: 200, data: { result: "success", data: { id } } };
    }
    if (method === "GET" && (m = u.pathname.match(/\/files\/(\d+)\/download$/))) return { status: 200, data: nodes.get(Number(m[1])).bytes };
    if (method === "DELETE" && (m = u.pathname.match(/\/files\/(\d+)$/))) {
      nodes.delete(Number(m[1]));
      return { status: 200, data: { result: "success" } };
    }
    return { status: 404, data: { result: "error" } };
  };
  return { request, nodes };
}

test("kDrive : liaison (dossier de l'app dans l'espace privé), mauvais jeton refusé", async () => {
  const k = fakeKdrive();
  await assert.rejects(setupKdrive({ token: "faux", driveId: "123456" }, { request: k.request }), (e) => e.code === "bad_token");
  await assert.rejects(setupKdrive({ token: "bon-jeton", driveId: "abc" }, { request: k.request }), (e) => e.code === "bad_config");
  const folders = await setupKdrive({ token: "bon-jeton", driveId: "123456" }, { request: k.request });
  assert.equal(k.nodes.get(folders.root).name, "MyFrigo app");
  assert.equal(k.nodes.get(folders.root).parent, 5);
  assert.equal(k.nodes.get(folders.snapshots).name, "snapshots");
  // Deuxième liaison : mêmes dossiers retrouvés, pas de doublon.
  const again = await setupKdrive({ token: "bon-jeton", driveId: "123456" }, { request: k.request });
  assert.deepEqual(again, folders);
  assert.equal(kdriveConfig().driveId, "123456");
});

test("copies kDrive : envoi, 10 gardées, restauration à l'identique, copie automatique seulement si utile", async () => {
  store.clear();
  const k = fakeKdrive();
  await setupKdrive({ token: "bon-jeton", driveId: "123456" }, { request: k.request });
  const remote = () => kdriveRemote({ request: k.request });
  const db = await freshDb();
  await addIngredient(db, { name: "Lait", quantity: "1l", expiry: "2026-10-30" });
  for (let i = 0; i < 12; i++) await cloud.backupNow(db, remote(), { now: new Date(2026, 9, 23, 10, 0, i) });
  const list = await cloud.listSnapshots(remote());
  assert.equal(list.length, cloud.KEEP);
  assert.equal(list[0].name, "myfrigo-carnet-20261023-100011000.json");

  const target = await freshDb();
  await addIngredient(target, { name: "Sera remplacé" });
  let backup = null;
  await cloud.restoreSnapshot(target, remote(), list[0].name, { openTempDb: async () => createNodeDriver(), backup: async (b) => { backup = b; } });
  assert.equal(await notebookFingerprint(target), await notebookFingerprint(db));
  assert.equal(backup.manifest.counts.ingredients, 1);

  const now = new Date(2026, 9, 23, 12, 0, 0);
  assert.equal(await cloud.autoBackupIfDue(db, remote, { now }), "off");
  cloud.writeCloudState({ auto: true });
  assert.equal(await cloud.autoBackupIfDue(db, remote, { now }), "unchanged");
  await addIngredient(db, { name: "Beurre" });
  assert.equal(await cloud.hasUnsavedChanges(db), true);
  assert.equal(await cloud.autoBackupIfDue(db, remote, { now }), "sent");
  await addIngredient(db, { name: "Pain" });
  assert.equal(await cloud.autoBackupIfDue(db, remote, { now: new Date(now.getTime() + 60_000) }), "too_soon");
  const offline = () => kdriveRemote({ request: async () => { throw new Error("hors ligne"); } });
  assert.equal(await cloud.autoBackupIfDue(db, offline, { now: new Date(now.getTime() + 11 * 60_000) }), "offline");
});
