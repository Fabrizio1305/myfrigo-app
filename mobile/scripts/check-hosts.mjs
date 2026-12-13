// Garde-fou : le bundle embarqué ne doit nommer aucun service distant (Supabase,
// Vercel, Sentry, Creem, myfrigo.ch…) ni contenir de secret ou clé d'API. Seuls
// sont tolérés les services de l'usage personnel (Gemini, Infomaniak kDrive,
// Open Food Facts) et des URL de documentation inertes des bibliothèques.
//
// Usage : node mobile/scripts/check-hosts.mjs [dossier dist]
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..", "..");
const dist = process.argv[2] || path.join(here, "..", "dist");

const allowed = new Set([
  "generativelanguage.googleapis.com",
  "api.infomaniak.com",
  "world.openfoodfacts.org",
  // Liens de documentation inertes (React, W3C, Markdown…) et, en mode web
  // seulement (absent de l'APK), jeep-sqlite/Stencil.
  "www.w3.org",
  "react.dev",
  "reactjs.org",
  "github.com",
  "mozilla.github.io",
  "stuk.github.io",
  "stenciljs.com",
  "chat.stenciljs.com",
  "capacitorjs.com",
]);

const FORBIDDEN_INFRA = [
  /myfrigo\.ch/i,
  /supabase\.co/i,
  /vercel\.app/i,
  /sentry\.io/i,
  /creem\.io/i,
];

const SECRET_PATTERNS = [
  { name: "Google API key (AIza…)", re: /AIza[0-9A-Za-z_-]{20,}/ },
  { name: "Anthropic key (sk-ant-…)", re: /sk-ant-/ },
  { name: "OpenAI key (sk-proj-…)", re: /sk-proj-/ },
  { name: "JWT (eyJhbGciOi…)", re: /eyJhbGciOi/ },
];

// Valeurs exactes de .env.local (noms uniquement en cas d'alerte, jamais la valeur).
function loadEnvSecrets() {
  const envPath = path.join(repoRoot, ".env.local");
  if (!existsSync(envPath)) return [];
  const entries = [];
  for (const rawLine of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (val.length < 12 || val.startsWith("http://localhost")) continue;
    entries.push([key, val]);
  }
  return entries;
}

const filesToScan = [];
if (existsSync(path.join(dist, "index.html"))) {
  filesToScan.push({ label: "index.html", path: path.join(dist, "index.html") });
}
const assetsDir = path.join(dist, "assets");
if (existsSync(assetsDir)) {
  for (const file of readdirSync(assetsDir)) {
    if (/\.(js|css|html)$/.test(file)) {
      filesToScan.push({ label: `assets/${file}`, path: path.join(assetsDir, file) });
    }
  }
}

const envSecrets = loadEnvSecrets();
const found = new Map();
const issues = [];

for (const { label, path: filePath } of filesToScan) {
  const text = readFileSync(filePath, "utf8");
  for (const m of text.matchAll(/https?:\/\/([a-z0-9][a-z0-9.-]*\.[a-z]{2,})(?=[/"'`\s)?#:]|$)/gi)) {
    const host = m[1].toLowerCase();
    if (!found.has(host)) found.set(host, new Set());
    found.get(host).add(label);
  }
  for (const re of FORBIDDEN_INFRA) {
    if (re.test(text)) issues.push(`Référence infra interdite (${re.source}) dans ${label}`);
  }
  for (const { name, re } of SECRET_PATTERNS) {
    if (re.test(text)) issues.push(`Motif de secret détecté (${name}) dans ${label}`);
  }
  for (const [key, val] of envSecrets) {
    if (text.includes(val)) issues.push(`Valeur de .env.local (${key}) présente dans ${label}`);
  }
}

if (existsSync(path.join(repoRoot, "android", "app", "google-services.json"))) {
  issues.push("android/app/google-services.json présent (dépendance Firebase/Google Services interdite)");
}

const unexpected = [...found].filter(([host]) => !allowed.has(host));
if (unexpected.length) {
  console.error("Hôtes distants inattendus dans le bundle :");
  for (const [host, files] of unexpected) console.error(`  ${host}  (${[...files].join(", ")})`);
  process.exit(1);
}
if (issues.length) {
  console.error("Contrôle sécurité/indépendance échoué :");
  for (const msg of issues) console.error(`  - ${msg}`);
  process.exit(1);
}
console.log(`hôtes du bundle : ${[...found.keys()].join(", ") || "aucun"} — tous autorisés (0 secret, 0 infra)`);
