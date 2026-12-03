// Rappels « ça expire bientôt » par notifications LOCALES Android : la promesse
// du Web Push de myfrigo.ch (cron serveur quotidien), sans serveur ni cron.
//
// Règle : un rappel à 9 h, deux jours avant la date de péremption — ou le
// matin suivant si c'est déjà passé. Les articles d'un même matin sont groupés
// en UNE notification. Un article qui expire aujourd'hui après 9 h, ou déjà
// périmé, n'a pas de rappel (l'app l'affiche en tête de liste).
// On recalcule tout après chaque changement du stock et à chaque ouverture.
//
// `planExpiryReminders` est pur et testé ; le reste parle au plugin natif et
// ne fait rien sur le web (mode développement et tests).
import { Capacitor } from "@capacitor/core";
import { listIngredients } from "../data/inventory.js";
import { addDays, cleanExpiry, localDate } from "../data/rows.js";

const KEY = "myfrigo_reminders";
const CHANNEL_ID = "myfrigo-expiry";
export const REMINDER_HOUR = 9;
// Android limite le nombre d'alarmes par app : on ne programme que les
// prochaines semaines ; la suite l'est à l'ouverture suivante de l'app.
export const HORIZON_DAYS = 45;
// Notification d'essai (réglages) : hors de la plage AAAAMMJJ des vrais rappels.
export const TEST_REMINDER_ID = 1;

function at(dateStr, hour) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d, hour, 0, 0, 0);
}

// Identifiant stable par matin : AAAAMMJJ (tient dans un entier 31 bits).
export function reminderIdFor(dateStr) {
  return Number(dateStr.replaceAll("-", ""));
}

export function planExpiryReminders(items, now = new Date(), { hour = REMINDER_HOUR, horizonDays = HORIZON_DAYS } = {}) {
  const today = localDate(now);
  const nowMs = now.getTime();
  const last = addDays(today, horizonDays);
  const byDay = new Map();
  for (const item of items || []) {
    const expiry = cleanExpiry(item.expiry);
    if (!expiry) continue;
    let day = addDays(expiry, -2);
    if (at(day, hour).getTime() <= nowMs) day = at(today, hour).getTime() > nowMs ? today : addDays(today, 1);
    if (day > expiry || day > last) continue;
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(item);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([day, list]) => {
      const sorted = [...list].sort((a, b) => (a.expiry < b.expiry ? -1 : a.expiry > b.expiry ? 1 : a.name.localeCompare(b.name)));
      return { id: reminderIdFor(day), day, at: at(day, hour), count: sorted.length, names: sorted.map((i) => i.name), itemIds: sorted.map((i) => i.id) };
    });
}

// Texte d'une notification : 4 noms au plus, la suite en « … ».
export function reminderText(plan, t) {
  const shown = plan.names.slice(0, 4).join(", ") + (plan.names.length > 4 ? ", …" : "");
  return { title: t("reminders.title"), body: t("reminders.body", { count: plan.count, names: shown }) };
}

export function remindersEnabled() {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function setEnabledFlag(on) {
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    /* préférence non mémorisée : vaut pour la session */
  }
}

// Le plugin Capacitor est un Proxy : LIRE une propriété = appeler une méthode
// native. Une fonction async qui le renvoie fait résoudre une Promise avec lui,
// et la résolution lit `.then` → « LocalNotifications.then() is not
// implemented » (piège vu chez FermPal le 12/09). On renvoie donc le MODULE,
// jamais le plugin ; l'appelant lit `.LocalNotifications` après.
let notificationsModule = null;
async function plugin() {
  if (!Capacitor.isNativePlatform()) return null;
  notificationsModule ??= await import("@capacitor/local-notifications");
  return notificationsModule;
}

// 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale' | 'unavailable'
export async function reminderPermission() {
  const ln = (await plugin())?.LocalNotifications;
  if (!ln) return "unavailable";
  try {
    return (await ln.checkPermissions()).display;
  } catch {
    return "unknown";
  }
}

export async function enableReminders(db, t) {
  const ln = (await plugin())?.LocalNotifications;
  if (!ln) return "unavailable";
  const { display } = await ln.requestPermissions();
  if (display !== "granted") return display;
  await ln.createChannel({
    id: CHANNEL_ID,
    name: t("reminders.channel_name"),
    description: t("reminders.channel_description"),
    importance: 3,
    visibility: 1,
    vibration: true,
  });
  setEnabledFlag(true);
  await reconcileReminders(db, t);
  return "granted";
}

export async function disableReminders() {
  setEnabledFlag(false);
  const ln = (await plugin())?.LocalNotifications;
  if (!ln) return;
  const { notifications } = await ln.getPending();
  if (notifications.length) await ln.cancel({ notifications: notifications.map((n) => ({ id: n.id })) });
}

// Aligne les notifications programmées sur l'état réel du stock.
export async function reconcileReminders(db, t, now = new Date()) {
  const ln = (await plugin())?.LocalNotifications;
  if (!ln || !remindersEnabled()) return { scheduled: 0, cancelled: 0 };
  try {
    const planned = planExpiryReminders(await listIngredients(db), now);
    const texts = new Map(planned.map((p) => [p.id, reminderText(p, t)]));
    const { notifications: pending } = await ln.getPending();
    const plannedById = new Map(planned.map((p) => [p.id, p]));
    const keep = new Set();
    const toCancel = [];
    for (const n of pending) {
      if (n.id === TEST_REMINDER_ID) continue;
      const p = plannedById.get(n.id);
      const when = n.schedule?.at ? new Date(n.schedule.at).getTime() : null;
      if (p && when === p.at.getTime() && n.body === texts.get(p.id).body) keep.add(n.id);
      else toCancel.push({ id: n.id });
    }
    if (toCancel.length) await ln.cancel({ notifications: toCancel });
    const toSchedule = planned.filter((p) => !keep.has(p.id));
    if (toSchedule.length) {
      await ln.schedule({
        notifications: toSchedule.map((p) => ({
          id: p.id,
          ...texts.get(p.id),
          channelId: CHANNEL_ID,
          schedule: { at: p.at, allowWhileIdle: true },
          // Alarme inexacte voulue (pas de SCHEDULE_EXACT_ALARM) : sans ce drapeau, le plugin
          // ouvre l'écran Android « Alarmes et rappels », grisé pour MyFrigo (vu sur le Pixel, 25/10).
          isExactNotification: false,
          extra: { day: p.day },
        })),
      });
    }
    return { scheduled: toSchedule.length, cancelled: toCancel.length };
  } catch (err) {
    // Un rappel qui échoue ne doit jamais casser le geste qui l'a déclenché.
    console.warn("[reminders] reconciliation impossible", err);
    return { scheduled: 0, cancelled: 0, error: err?.message };
  }
}

// Notification d'essai dans 5 secondes (réglages) : prouve la chaîne complète
// (permission, canal, affichage, toucher) sans attendre 9 h le lendemain.
export async function sendTestReminder(t) {
  const ln = (await plugin())?.LocalNotifications;
  if (!ln) return false;
  await ln.schedule({
    notifications: [{ id: TEST_REMINDER_ID, title: t("reminders.title"), body: t("reminders.test_body"), channelId: CHANNEL_ID, schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true }, isExactNotification: false }],
  });
  return true;
}

// État lisible pour les réglages : permission, activation, rappels programmés.
export async function remindersStatus() {
  const ln = (await plugin())?.LocalNotifications;
  if (!ln) return { available: false, enabled: false, permission: "unavailable", pending: [] };
  let permission = "unknown";
  let pending = [];
  let error = null;
  try {
    permission = (await ln.checkPermissions()).display;
    pending = (await ln.getPending()).notifications.map((n) => ({ id: n.id, at: n.schedule?.at ?? null }));
  } catch (err) {
    error = err?.message || String(err);
  }
  return { available: true, enabled: remindersEnabled(), permission, pending, error };
}

// Toucher une notification ouvre l'inventaire (liste triée par péremption).
export async function onReminderTap(handler) {
  const ln = (await plugin())?.LocalNotifications;
  if (!ln) return null;
  return ln.addListener("localNotificationActionPerformed", () => handler());
}
