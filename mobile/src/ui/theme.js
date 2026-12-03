// Apparence de l'app (Réglages → Apparence) : auto (suit le téléphone), clair ou sombre.
// Préférence propre à l'appareil (localStorage), appliquée par data-theme sur <html>, et barre
// de navigation Android accordée au fond (texte sombre sur clair, clair sur sombre).
import { Capacitor, SystemBars, SystemBarType, SystemBarsStyle } from "@capacitor/core";

const KEY = "myfrigo.theme";
export const THEMES = ["auto", "light", "dark"];

export function themePref() {
  try {
    const v = globalThis.localStorage?.getItem(KEY);
    return THEMES.includes(v) ? v : "auto";
  } catch {
    return "auto";
  }
}

const media = () => globalThis.matchMedia?.("(prefers-color-scheme: dark)");

export function isDark(pref = themePref()) {
  return pref === "dark" || (pref === "auto" && !!media()?.matches);
}

export function applyTheme(pref = themePref()) {
  const dark = isDark(pref);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  if (Capacitor.isNativePlatform()) {
    SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light, bar: SystemBarType.NavigationBar }).catch(() => {});
  }
  return dark;
}

export function setThemePref(pref) {
  try {
    if (pref === "auto") globalThis.localStorage?.removeItem(KEY);
    else globalThis.localStorage?.setItem(KEY, pref);
  } catch {
    /* non mémorisé */
  }
  return applyTheme(pref);
}

// Mode « auto » : suit le changement clair/sombre du téléphone sans relancer l'app.
export function watchSystemTheme() {
  const m = media();
  if (!m) return () => {};
  const onChange = () => themePref() === "auto" && applyTheme("auto");
  m.addEventListener?.("change", onChange);
  return () => m.removeEventListener?.("change", onChange);
}
