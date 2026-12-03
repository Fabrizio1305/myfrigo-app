// Réglages du carnet (clé → valeur JSON). Mêmes formats et mêmes bornes que
// /api/settings côté web (custom_locations : 10 max, champs tronqués).
export const DEFAULT_SETTINGS = {
  language: null, // null = langue du téléphone
  custom_locations: [],
  bilan_currency: "CHF",
  preferred_cuisines: [], // cuisines cochées dans Recettes, gardées d'une fois sur l'autre
  coach_prompt: "", // consignes personnelles du coach (ex. prompt de Gem), gardées sur le téléphone
  coach_calorie_goal: null, // objectif journalier kcal (optionnel)
  coach_protein_goal: null, // objectif journalier protéines en g (optionnel)
  coach_auto_speak: false, // lire automatiquement les réponses du coach à voix haute
  coach_health_enabled: true, // utiliser Health Connect (lecture poids/sommeil/activité + écriture repas)
};

export const LANGUAGES = ["fr", "en", "de", "it"];
const CURRENCIES = new Set(["CHF", "EUR", "none"]);
export const LOC_COLORS = ["#f59e0b", "#10b981", "#ec4899", "#ef4444", "#78716c", "#6366f1", "#0ea5e9", "#84cc16"];
export const BUILTIN_LOCATIONS = ["frigo", "congelateur", "placard"];
export const MAX_CUSTOM_LOCATIONS = 10;

function clean(key, value) {
  if (key === "language") return LANGUAGES.includes(value) ? value : null;
  if (key === "bilan_currency") return CURRENCIES.has(value) ? value : "CHF";
  if (key === "preferred_cuisines") return (Array.isArray(value) ? value : []).slice(0, 30).map((c) => String(c).slice(0, 40)).filter(Boolean);
  if (key === "custom_locations") {
    return (Array.isArray(value) ? value : [])
      .slice(0, MAX_CUSTOM_LOCATIONS)
      .map((l) => ({
        id: String(l?.id || "").slice(0, 40),
        label: String(l?.label || "").trim().slice(0, 40),
        icon: String(l?.icon || "").slice(0, 8),
        color: String(l?.color || "").slice(0, 24),
      }))
      .filter((l) => l.id && l.label && !BUILTIN_LOCATIONS.includes(l.id));
  }
  if (key === "coach_prompt") return String(value ?? "").slice(0, 8000);
  if (key === "coach_calorie_goal") {
    if (value === null || value === undefined || value === "") return null;
    const n = Math.round(Number(value));
    return Number.isFinite(n) && n >= 500 && n <= 8000 ? n : null;
  }
  if (key === "coach_protein_goal") {
    if (value === null || value === undefined || value === "") return null;
    const n = Math.round(Number(value));
    return Number.isFinite(n) && n >= 10 && n <= 500 ? n : null;
  }
  if (key === "coach_auto_speak") return value === true;
  if (key === "coach_health_enabled") return value !== false;
  throw new Error(`réglage inconnu : ${key}`);
}

export async function getSettings(db) {
  const out = { ...DEFAULT_SETTINGS };
  for (const { key, value } of await db.query("select key, value from settings")) {
    if (!(key in DEFAULT_SETTINGS)) continue;
    try {
      out[key] = clean(key, JSON.parse(value));
    } catch {
      /* valeur illisible : défaut */
    }
  }
  return out;
}

async function writeSetting(db, key, value) {
  const v = clean(key, value);
  await db.run("insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value", [key, JSON.stringify(v)]);
  return v;
}

export async function setSetting(db, key, value) {
  return db.transaction(() => writeSetting(db, key, value));
}

export async function addCustomLocation(db, { label, icon }) {
  return db.transaction(async () => {
    const current = (await getSettings(db)).custom_locations;
    if (!label?.trim() || current.length >= MAX_CUSTOM_LOCATIONS) return current;
    const loc = {
      id: "loc_" + Date.now(),
      label: label.trim().slice(0, 30),
      icon: (icon || "").trim().slice(0, 4) || "📦",
      color: LOC_COLORS[current.length % LOC_COLORS.length],
    };
    return writeSetting(db, "custom_locations", [...current, loc]);
  });
}

// Retirer un emplacement perso renvoie ses articles au placard, comme le web :
// aucun article ne reste rattaché à un emplacement inconnu.
export async function removeCustomLocation(db, id) {
  return db.transaction(async () => {
    const current = (await getSettings(db)).custom_locations;
    const next = await writeSetting(db, "custom_locations", current.filter((l) => l.id !== id));
    const { changes } = await db.run("update ingredients set location = 'placard' where location = ?", [id]);
    await db.run("update item_memory set location = 'placard' where location = ?", [id]);
    return { custom_locations: next, moved: changes };
  });
}
