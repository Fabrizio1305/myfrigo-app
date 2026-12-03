// Pont Health Connect (Android local, sans serveur ni API Fitbit).
// Lit poids/tendance, sommeil et activité du jour pour contextualiser le coach,
// et écrit les repas validés par l'utilisateur (calories + macros) dans Google Health.
import { Capacitor, registerPlugin } from "@capacitor/core";

const NativeHealthConnect = registerPlugin("HealthConnect");

const EMPTY_PERMS = {
  granted: [],
  canWriteNutrition: false,
  canReadNutrition: false,
  canReadWeight: false,
  canReadSleep: false,
  canReadActivity: false,
  allGranted: false,
};

function mock() {
  return globalThis.__MYFRIGO_HEALTH_MOCK__ || null;
}

export async function healthAvailability() {
  if (mock()?.isAvailable) return mock().isAvailable();
  if (!Capacitor.isNativePlatform()) return { available: false, status: "web" };
  try {
    return await NativeHealthConnect.isAvailable();
  } catch {
    return { available: false, status: "unavailable" };
  }
}

export async function checkHealthPermissions() {
  if (mock()?.checkPermissions) return mock().checkPermissions();
  if (!Capacitor.isNativePlatform()) return { ...EMPTY_PERMS };
  try {
    return await NativeHealthConnect.checkPermissions();
  } catch {
    return { ...EMPTY_PERMS };
  }
}

export async function requestHealthPermissions() {
  if (mock()?.requestPermissions) return mock().requestPermissions();
  if (!Capacitor.isNativePlatform()) return { ...EMPTY_PERMS };
  return NativeHealthConnect.requestPermissions();
}

export async function openHealthConnectSettings() {
  if (mock()?.openSettings) return mock().openSettings();
  if (!Capacitor.isNativePlatform()) return;
  return NativeHealthConnect.openSettings();
}

export async function writeNutritionRecord(meal) {
  if (mock()?.writeNutrition) return mock().writeNutrition(meal);
  if (!Capacitor.isNativePlatform()) {
    throw Object.assign(new Error("health_connect_unavailable"), { code: "health_connect_unavailable" });
  }
  return NativeHealthConnect.writeNutrition(meal);
}

export async function readHealthContext() {
  if (mock()?.readContext) return mock().readContext();
  if (!Capacitor.isNativePlatform()) return { available: false };
  try {
    return await NativeHealthConnect.readContext();
  } catch {
    return { available: false };
  }
}

// Type de repas par défaut selon l'heure locale (modifiable avant validation).
export function inferMealType(date = new Date()) {
  const h = date.getHours();
  if (h >= 5 && h < 11) return "breakfast";
  if (h >= 11 && h < 15) return "lunch";
  if (h >= 18 && h < 23) return "dinner";
  return "snack";
}

function formatDuration(minutes) {
  const m = Math.round(Number(minutes) || 0);
  if (m <= 0) return "";
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h}h${String(rem).padStart(2, "0")}` : `${h}h`;
}

// Résumé compact pour le prompt système du coach (aucun identifiant, uniquement chiffres utiles).
export function formatHealthContext(ctx) {
  if (!ctx || !ctx.available) return "";
  const lines = [];
  if (ctx.weight?.latestKg != null) {
    const delta = ctx.weight.delta30dKg;
    const trend = typeof delta === "number" && delta !== 0
      ? ` (${delta > 0 ? "+" : ""}${delta} kg sur 30 j)`
      : "";
    lines.push(`- Poids : ${ctx.weight.latestKg} kg${ctx.weight.latestDate ? ` le ${ctx.weight.latestDate}` : ""}${trend}`);
  }
  if (ctx.sleep?.lastNightMinutes) {
    const last = formatDuration(ctx.sleep.lastNightMinutes);
    const avg = ctx.sleep.avg7dMinutes ? ` (moyenne 7 j : ${formatDuration(ctx.sleep.avg7dMinutes)})` : "";
    lines.push(`- Sommeil : ${last} la dernière nuit${avg}`);
  }
  if (ctx.activity) {
    const parts = [];
    if (ctx.activity.steps != null) parts.push(`${ctx.activity.steps} pas`);
    if (ctx.activity.activeCalories != null) parts.push(`${ctx.activity.activeCalories} kcal actives`);
    if (ctx.activity.totalCalories != null) parts.push(`${ctx.activity.totalCalories} kcal totales brûlées`);
    if (parts.length) lines.push(`- Activité aujourd'hui : ${parts.join(", ")}`);
  }
  return lines.join("\n");
}
