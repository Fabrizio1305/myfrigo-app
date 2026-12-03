// Dictionnaires de l'app embarquée : ceux du site (messages/*.json, espaces
// app, categories, moments, cuisines) + les textes propres au mobile
// (mobile/messages/*.json, espace `mobile`, `settings.locations` et quelques surcharges de `app`,
// par ex. les invitations à passer « Cook » qui n'ont pas de sens ici).
import { app as frApp, categories as frCategories, moments as frMoments, cuisines as frCuisines } from "@/messages/fr.json";
import { app as enApp, categories as enCategories, moments as enMoments, cuisines as enCuisines } from "@/messages/en.json";
import { app as deApp, categories as deCategories, moments as deMoments, cuisines as deCuisines } from "@/messages/de.json";
import { app as itApp, categories as itCategories, moments as itMoments, cuisines as itCuisines } from "@/messages/it.json";
import frMobile from "../messages/fr.json";
import enMobile from "../messages/en.json";
import deMobile from "../messages/de.json";
import itMobile from "../messages/it.json";

export const LOCALES = ["fr", "en", "de", "it"];

const WEB = {
  fr: { app: frApp, categories: frCategories, moments: frMoments, cuisines: frCuisines },
  en: { app: enApp, categories: enCategories, moments: enMoments, cuisines: enCuisines },
  de: { app: deApp, categories: deCategories, moments: deMoments, cuisines: deCuisines },
  it: { app: itApp, categories: itCategories, moments: itMoments, cuisines: itCuisines },
};
const MOBILE = { fr: frMobile, en: enMobile, de: deMobile, it: itMobile };

function merge(base, extra) {
  const out = { ...base };
  for (const [k, v] of Object.entries(extra || {})) {
    out[k] = v && typeof v === "object" && !Array.isArray(v) ? merge(base?.[k] || {}, v) : v;
  }
  return out;
}

const cache = new Map();
export function messagesFor(locale) {
  const l = LOCALES.includes(locale) ? locale : "en";
  if (!cache.has(l)) cache.set(l, merge(WEB[l], MOBILE[l]));
  return cache.get(l);
}

// Choix enregistré, sinon langue du téléphone, sinon anglais (défaut du site).
export function resolveLocale(stored) {
  if (LOCALES.includes(stored)) return stored;
  const prefs = typeof navigator !== "undefined" ? navigator.languages || [navigator.language] : [];
  for (const p of prefs) {
    const l = String(p || "").slice(0, 2).toLowerCase();
    if (LOCALES.includes(l)) return l;
  }
  return "en";
}

export const TIME_ZONE = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Zurich";
  } catch {
    return "Europe/Zurich";
  }
})();
