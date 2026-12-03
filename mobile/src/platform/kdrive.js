// Sauvegarde dans le kDrive de l'utilisateur (usage personnel, 23/10 — remplace Supabase) : un
// dossier « MyFrigo app » dans son espace privé, avec « snapshots » (copies du carnet). Accès :
// un jeton d'API Infomaniak (droit « kDrive ») et le n° du kDrive, gardés sur le téléphone
// seulement. kDrive refuse les appels d'une page web : tout passe par platform/http.js (canal
// natif). Le dépôt distant a la forme attendue par data/cloudBackup.js (list, upload, download,
// remove). Repris d'HortusPal (mobile/src/platform/kdrive.js), sans le dossier photos.
import { request as defaultRequest } from "./http.js";

const KEY = "myfrigo.kdrive"; // { token, driveId, folders: { root, snapshots } }
export const KDRIVE_API = "https://api.infomaniak.com";
export const APP_FOLDER = "MyFrigo app";

function read() {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(KEY) || "null");
  } catch {
    return null;
  }
}
function write(value) {
  try {
    if (value) globalThis.localStorage?.setItem(KEY, JSON.stringify(value));
    else globalThis.localStorage?.removeItem(KEY);
  } catch {
    /* non mémorisé */
  }
}

export const kdriveConfig = () => read();
export const kdriveConfigured = () => !!read()?.folders?.snapshots;
export const forgetKdrive = () => write(null);

const fail = (code, extra) => Object.assign(new Error(code), { code, ...extra });

function client({ token, driveId, request = defaultRequest }) {
  const call = async (method, path, { body, responseType = "json", headers = {} } = {}) => {
    let res;
    try {
      res = await request({ method, url: `${KDRIVE_API}${path}`, headers: { Authorization: `Bearer ${token}`, ...headers }, body, responseType });
    } catch {
      throw fail("network");
    }
    if (res.status === 401 || res.status === 403) throw fail("bad_token");
    if (responseType === "json" && res.data?.result === "error") throw fail(res.data.error?.code || "kdrive_error", { status: res.status });
    if (res.status >= 400) throw fail("kdrive_error", { status: res.status });
    return res.data;
  };
  // Tous les éléments d'un dossier (pages suivies).
  const children = async (dirId) => {
    const out = [];
    let cursor = null;
    do {
      const q = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
      const page = await call("GET", `/3/drive/${driveId}/files/${dirId}/files${q}`);
      out.push(...(page.data || []));
      cursor = page.has_more ? page.cursor : null;
    } while (cursor);
    return out;
  };
  const ensureDir = async (parentId, name) => {
    const found = (await children(parentId)).find((f) => f.type === "dir" && f.name === name);
    if (found) return found.id;
    return (await call("POST", `/3/drive/${driveId}/files/${parentId}/directory`, { body: { name }, headers: { "Content-Type": "application/json" } })).data.id;
  };
  return { call, children, ensureDir };
}

// Première connexion : vérifie le jeton, trouve l'espace privé, crée (ou retrouve) le dossier
// de l'app et son sous-dossier, puis mémorise le tout.
export async function setupKdrive({ token, driveId }, { request } = {}) {
  const t = String(token || "").trim();
  const d = String(driveId || "").trim();
  if (!t || !/^\d+$/.test(d)) throw fail("bad_config");
  const c = client({ token: t, driveId: d, request });
  const top = await c.children(1);
  const privateDir = top.find((f) => f.visibility === "is_private_space") || top.find((f) => f.type === "dir" && f.name === "Private");
  if (!privateDir) throw fail("kdrive_error");
  const root = await c.ensureDir(privateDir.id, APP_FOLDER);
  const folders = { root, snapshots: await c.ensureDir(root, "snapshots") };
  write({ token: t, driveId: d, folders });
  return folders;
}

// Dépôt distant pour data/cloudBackup.js : chemins « snapshots/… ».
export function kdriveRemote({ request, config = read() } = {}) {
  if (!config?.folders) throw fail("not_configured");
  const c = client({ token: config.token, driveId: config.driveId, request });
  const ids = new Map(); // « dossier/nom » → n° de fichier kDrive
  const folderOf = (path) => {
    const [folder, ...rest] = path.split("/");
    const dirId = config.folders[folder];
    if (!dirId) throw fail("bad_path");
    return { folder, dirId, name: rest.join("/") };
  };
  const idOf = async (path) => {
    if (!ids.has(path)) await remote.list(path.split("/")[0]);
    const id = ids.get(path);
    if (!id) throw fail("not_found");
    return id;
  };
  const remote = {
    async list(folder) {
      const { dirId } = folderOf(`${folder}/x`);
      const files = (await c.children(dirId)).filter((f) => f.type === "file");
      for (const f of files) ids.set(`${folder}/${f.name}`, f.id);
      return files.map((f) => ({ name: f.name, size: f.size ?? null, created_at: f.added_at ? new Date(f.added_at * 1000).toISOString() : null }));
    },
    // Toujours en octets bruts : sous Android, un type « application/json » ferait partir
    // le texte base64 au lieu du fichier (CapacitorHttp) ; kDrive déduit le type du nom.
    async upload(path, bytes) {
      const { dirId, name } = folderOf(path);
      const q = new URLSearchParams({ directory_id: String(dirId), file_name: name, total_size: String(bytes.length), conflict: "error" });
      try {
        const res = await c.call("POST", `/3/drive/${config.driveId}/upload?${q}`, { body: bytes, headers: { "Content-Type": "application/octet-stream" } });
        if (res?.data?.id) ids.set(path, res.data.id);
        return { existed: false };
      } catch (e) {
        if (/exist|conflict/i.test(e.code || "")) return { existed: true }; // même empreinte : déjà là
        throw e;
      }
    },
    async download(path) {
      return c.call("GET", `/2/drive/${config.driveId}/files/${await idOf(path)}/download`, { responseType: "bytes" });
    },
    async remove(paths) {
      for (const p of paths) {
        await c.call("DELETE", `/2/drive/${config.driveId}/files/${await idOf(p)}`);
        ids.delete(p);
      }
    },
  };
  return remote;
}
