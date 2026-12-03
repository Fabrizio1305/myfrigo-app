// Copies du carnet dans le kDrive (usage personnel, 23/10). Une copie = l'export complet
// (même format et même empreinte que « Exporter »), déposée dans snapshots/ ; 10 gardées.
// Restaurer passe par le chemin vérifié de l'export (répétition en base temporaire, copie de
// secours locale d'abord). Le dépôt distant est injecté (platform/kdrive.js, ou un faux en test).
import { buildExportBundle, restoreBundle } from "./exportImport.js";

export const KEEP = 10;
export const AUTO_MIN_INTERVAL_MS = 10 * 60 * 1000;
const STATE_KEY = "myfrigo.cloud"; // { auto, lastAt, lastSha, lastAutoStatus }
const PREFIX = "myfrigo-carnet-";

export function readCloudState() {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(STATE_KEY) || "null") || {};
  } catch {
    return {};
  }
}
export function writeCloudState(patch) {
  const next = { ...readCloudState(), ...patch };
  try {
    globalThis.localStorage?.setItem(STATE_KEY, JSON.stringify(next));
  } catch {
    /* non mémorisé */
  }
  return next;
}
export const forgetCloudState = () => {
  try {
    globalThis.localStorage?.removeItem(STATE_KEY);
  } catch {
    /* rien */
  }
};

// Nom horodaté à la milliseconde (deux copies dans la même seconde : leçon FermPal du 12/09).
export function snapshotName(date = new Date()) {
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${PREFIX}${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}${p(date.getMilliseconds(), 3)}.json`;
}

// Copies du carnet, la plus récente d'abord (le nom porte la date).
export async function listSnapshots(remote) {
  const files = await remote.list("snapshots");
  return files.filter((f) => f.name.endsWith(".json")).sort((a, b) => (a.name < b.name ? 1 : -1));
}

export async function backupNow(db, remote, { platform = "unknown", now = new Date() } = {}) {
  const bundle = await buildExportBundle(db, { platform });
  const name = snapshotName(now);
  await remote.upload(`snapshots/${name}`, new TextEncoder().encode(JSON.stringify(bundle)));
  const all = await listSnapshots(remote);
  const extra = all.slice(KEEP).map((f) => `snapshots/${f.name}`);
  if (extra.length) await remote.remove(extra);
  writeCloudState({ lastAt: now.toISOString(), lastSha: bundle.manifest.sha256 });
  return { name, counts: bundle.manifest.counts, removed: extra.length };
}

export async function readSnapshot(remote, name) {
  const bytes = await remote.download(`snapshots/${name}`);
  return JSON.parse(new TextDecoder().decode(bytes));
}

export async function restoreSnapshot(db, remote, name, options) {
  return restoreBundle(db, await readSnapshot(remote, name), options);
}

// Copie automatique (ouverture de l'app, retour au premier plan) : seulement si activée, si le
// carnet a changé depuis la dernière copie et au plus une fois toutes les 10 min. Ne lève jamais :
// renvoie un code d'état affiché dans Réglages.
export async function autoBackupIfDue(db, getRemote, { platform, now = new Date() } = {}) {
  const state = readCloudState();
  let status;
  try {
    if (!state.auto) status = "off";
    else if (state.lastAt && now - new Date(state.lastAt) < AUTO_MIN_INTERVAL_MS) status = "too_soon";
    else {
      const current = (await buildExportBundle(db, { platform })).manifest.sha256;
      if (current === state.lastSha) status = "unchanged";
      else {
        await backupNow(db, getRemote(), { platform, now });
        status = "sent";
      }
    }
  } catch (err) {
    status = err?.code === "network" ? "offline" : "error";
  }
  writeCloudState({ lastAutoStatus: status, lastAutoAt: now.toISOString() });
  return status;
}

// Changements depuis la dernière copie en ligne (empreinte du carnet).
export async function hasUnsavedChanges(db, { platform } = {}) {
  const state = readCloudState();
  if (!state.lastSha) return true;
  return (await buildExportBundle(db, { platform })).manifest.sha256 !== state.lastSha;
}
