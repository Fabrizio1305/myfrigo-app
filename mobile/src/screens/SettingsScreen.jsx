// Réglages de l'app embarquée : langue, IA (clé Gemini), rappels de péremption,
// emplacements perso, données (export, restauration, copies locales), sauvegarde
// kDrive, à propos. Usage personnel : rien ne passe par un serveur MyFrigo.
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CATEGORIES } from "@/lib/categories";
import { inp, btnPrimary as btnP, btnSecondary as btnS } from "../ui/kit.js";
import Toast from "@/app/[locale]/app/components/Toast";
import { useAppContext } from "../App.jsx";
import { navigate, useBackHandler } from "../navigation.js";
import { LOCALES } from "../i18n.js";
import { getSettings, addCustomLocation, removeCustomLocation, MAX_CUSTOM_LOCATIONS } from "../data/settings.js";
import { buildExportBundle, verifyBundle, restoreBundle } from "../data/exportImport.js";
import { openTempDatabase, platformName } from "../db/openDatabase.js";
import { exportToFile, readJsonFile } from "../platform/files.js";
import { listBackups, readBackup, saveBackup } from "../platform/backups.js";
import { enableReminders, disableReminders, reconcileReminders, remindersStatus, sendTestReminder } from "../platform/reminders.js";
import { SCHEMA_VERSION } from "../db/schema.js";
import AiKeySection from "../components/AiKeySection.jsx";
import CoachSettingsSection from "../components/CoachSettingsSection.jsx";
import { THEMES, themePref, setThemePref } from "../ui/theme.js";
import KdriveSection from "../components/KdriveSection.jsx";

// Chaque langue s'affiche dans sa propre langue, quelle que soit celle de l'app.
const LANGUAGE_NAMES = { fr: "Français", en: "English", de: "Deutsch", it: "Italiano" };
const card = { background: "var(--surface)", borderRadius: 14, padding: 16, marginBottom: 14, border: "1.5px solid var(--border)", boxShadow: "0 1px 4px rgba(0,0,0,0.04)" };
const title = { fontWeight: 800, fontSize: 14, color: "var(--text)", marginBottom: 6 };
const hint = { fontSize: 12, color: "var(--muted)", lineHeight: 1.55, marginBottom: 10 };

export default function SettingsScreen() {
  const tm = useTranslations("mobile.settings");
  const tu = useTranslations("mobile.ui");
  const [theme, setTheme] = useState(() => themePref());
  const ts = useTranslations("settings");
  const tcat = useTranslations("categories");
  const { db, locale, storedLanguage, changeLanguage, tMobile } = useAppContext();
  const [toast, setToast] = useState("");
  const [locations, setLocations] = useState([]);
  const [settingsData, setSettingsData] = useState(null);
  const [newLabel, setNewLabel] = useState("");
  const [newIcon, setNewIcon] = useState("");
  const [counts, setCounts] = useState(null);
  const [backups, setBackups] = useState([]);
  const [reminders, setReminders] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  useBackHandler(true, () => navigate("/"));

  const refresh = async () => {
    const [settings, data, list, status] = await Promise.all([
      getSettings(db),
      buildExportBundle(db, { platform: platformName() }),
      listBackups().catch(() => []),
      remindersStatus(),
    ]);
    setLocations(settings.custom_locations);
    setSettingsData(settings);
    setCounts(data.manifest.counts);
    setBackups(list);
    setReminders(status);
  };

  useEffect(() => {
    refresh().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db]);

  const countsText = (c) => tm("counts", { items: c.ingredients, shopping: c.shopping_list, recipes: c.saved_recipes });

  const addLocation = async () => {
    if (!newLabel.trim()) return;
    if (locations.length >= MAX_CUSTOM_LOCATIONS) return setToast(tm("locations_max"));
    setLocations(await addCustomLocation(db, { label: newLabel, icon: newIcon }));
    setNewLabel("");
    setNewIcon("");
  };

  const removeLocation = async (id) => {
    const res = await removeCustomLocation(db, id);
    setLocations(res.custom_locations);
    setToast(tm("locations_removed", { count: res.moved }));
    reconcileReminders(db, tMobile);
  };

  const toggleReminders = async () => {
    if (reminders?.enabled) await disableReminders();
    else {
      const result = await enableReminders(db, tMobile);
      if (result !== "granted") setToast(tm("reminders_denied"));
    }
    setReminders(await remindersStatus());
  };

  const doExport = async () => {
    setBusy(true);
    try {
      const bundle = await buildExportBundle(db, { platform: platformName() });
      const res = await exportToFile(bundle, { title: "MyFrigo" });
      if (!res.cancelled) setToast(tm("export_ready", { fileName: res.fileName }));
    } catch (err) {
      setToast(tm("export_error", { message: err.message }));
    } finally {
      setBusy(false);
    }
  };

  // Restauration : vérification, répétition en base temporaire, copie de
  // secours du carnet courant, puis remplacement (chemin repris de FermPal).
  const restore = async (bundle) => {
    setBusy(true);
    try {
      const verified = await verifyBundle(bundle);
      const c = verified.counts;
      if (!window.confirm(tm("restore_confirm", { items: c.ingredients, shopping: c.shopping_list, recipes: c.saved_recipes }))) return;
      const restored = await restoreBundle(db, bundle, {
        openTempDb: openTempDatabase,
        backup: (current) => saveBackup("avant-restauration", current),
        platform: platformName(),
      });
      await reconcileReminders(db, tMobile);
      setToast(tm("restore_done", { items: restored.ingredients }));
      await refresh();
    } catch (err) {
      setToast(tm("restore_error", { message: err.message }));
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      await restore(await readJsonFile(file));
    } catch (err) {
      setToast(tm("restore_error", { message: err.message }));
    }
  };

  const restoreFromBackup = async (name) => {
    try {
      await restore(await readBackup(name));
    } catch (err) {
      setToast(tm("restore_error", { message: err.message }));
    }
  };

  const reminderLine = !reminders ? "" :
    !reminders.available ? tm("reminders_unavailable") :
    reminders.permission === "denied" ? tm("reminders_denied") :
    reminders.enabled ? `${tm("reminders_on")} · ${tm("reminders_pending", { count: reminders.pending.length })}` : tm("reminders_off");

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", fontFamily: "'Inter', system-ui, sans-serif", paddingBottom: 40 }}>
      {toast && <Toast msg={toast} onDone={() => setToast("")} />}
      <div style={{ background: "var(--header)", padding: "calc(16px + env(safe-area-inset-top, 0px)) 20px 16px", color: "var(--header-text)", display: "flex", alignItems: "center", gap: 12 }}>
        <button onClick={() => navigate("/")} data-testid="settings-back" style={{ background: "rgba(255,255,255,0.1)", color: "var(--header-text)", border: "1px solid rgba(255,255,255,0.15)", borderRadius: 8, padding: "6px 10px", fontSize: 13, cursor: "pointer" }}>
          {tm("back")}
        </button>
        <div style={{ fontSize: 20, fontWeight: 800 }}>{tm("title")}</div>
      </div>

      <div style={{ padding: 16, maxWidth: 500, margin: "0 auto" }}>
        <div style={card}>
          <div style={title}>{tm("language")}</div>
          <select aria-label={tm("language")} value={storedLanguage || ""} onChange={(e) => changeLanguage(e.target.value || null)} style={{ ...inp, cursor: "pointer" }} data-testid="language">
            <option value="">{tm("language_auto")} ({locale.toUpperCase()})</option>
            {LOCALES.map((l) => <option key={l} value={l}>{LANGUAGE_NAMES[l]}</option>)}
          </select>
        </div>

        <div style={card}>
          <div style={title}>{tu("appearance")}</div>
          <select aria-label={tu("appearance")} value={theme} onChange={(e) => { setTheme(e.target.value); setThemePref(e.target.value); }} style={{ ...inp, cursor: "pointer" }} data-testid="theme">
            {THEMES.map((th) => <option key={th} value={th}>{tu(`theme_${th}`)}</option>)}
          </select>
        </div>

        <AiKeySection card={card} title={title} hint={hint} onToast={setToast} />

        <CoachSettingsSection db={db} settings={settingsData} card={card} title={title} hint={hint} onToast={setToast} onUpdated={refresh} />

        <div style={card}>
          <div style={title}>{tm("reminders_section")}</div>
          <div style={hint}>{tm("reminders_hint")}</div>
          <div style={{ fontSize: 13, color: "var(--text)", marginBottom: 10 }} data-testid="reminders-status">{reminderLine}</div>
          {reminders?.available && reminders.permission !== "denied" && (
            <button onClick={toggleReminders} style={reminders.enabled ? btnS : btnP}>{reminders.enabled ? tm("reminders_disable") : tm("reminders_enable")}</button>
          )}
          {reminders?.enabled && reminders.permission === "granted" && (
            <button
              onClick={async () => setToast((await sendTestReminder(tMobile)) ? tm("reminders_test_sent") : tm("reminders_unavailable"))}
              style={{ ...btnS, marginTop: 8 }}
            >
              {tm("reminders_test")}
            </button>
          )}
        </div>

        <div style={card}>
          <div style={title}>{tm("locations_section")}</div>
          <div style={hint}>{ts("locations.hint")}</div>
          <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginBottom: 12 }}>
            {Object.entries(CATEGORIES).map(([id, cat]) => (
              <span key={id} style={{ display: "inline-flex", alignItems: "center", gap: 5, background: cat.color + "18", color: cat.color, border: "1.5px solid " + cat.color + "40", borderRadius: 999, padding: "4px 12px", fontSize: 12, fontWeight: 600 }}>
                {cat.icon} {tcat(id)}
              </span>
            ))}
          </div>
          {locations.map((loc) => (
            <div key={loc.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", borderRadius: 9, background: loc.color + "12", border: "1.5px solid " + loc.color + "30", marginBottom: 7 }}>
              <span style={{ fontSize: 18 }}>{loc.icon || "📦"}</span>
              <span style={{ flex: 1, fontWeight: 600, fontSize: 13, color: "var(--text)" }}>{loc.label}</span>
              <button aria-label={ts("locations.remove_label", { name: loc.label })} onClick={() => removeLocation(loc.id)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 16, color: "var(--faint)", padding: "2px 4px" }}>×</button>
            </div>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 4, alignItems: "center" }}>
            <input aria-label={ts("locations.icon_label")} value={newIcon} onChange={(e) => setNewIcon(e.target.value.slice(0, 4))} placeholder={ts("locations.icon_placeholder")} style={{ ...inp, width: 52, padding: 8, textAlign: "center", fontSize: 18, flexShrink: 0 }} />
            <input aria-label={ts("locations.name_label")} value={newLabel} onChange={(e) => setNewLabel(e.target.value.slice(0, 30))} placeholder={ts("locations.name_placeholder")} style={{ ...inp, flex: 1 }} onKeyDown={(e) => e.key === "Enter" && addLocation()} />
            <button onClick={addLocation} style={{ background: "var(--accent)", color: "var(--on-accent)", border: "none", borderRadius: 10, padding: "11px 14px", fontSize: 14, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}>{ts("locations.add_btn")}</button>
          </div>
        </div>

        <div style={card}>
          <div style={title}>{tm("data_section")}</div>
          <div style={hint}>{tm("data_hint")}</div>
          {counts && <div style={{ fontSize: 13, color: "var(--text)", marginBottom: 10 }} data-testid="counts">{countsText(counts)}</div>}
          <button disabled={busy} onClick={doExport} style={{ ...btnP, marginBottom: 8 }} data-testid="export">{tm("export")}</button>
          <button disabled={busy} onClick={() => fileRef.current?.click()} style={btnS} data-testid="restore-file">{tm("restore")}</button>
          <input ref={fileRef} type="file" accept="application/json,.json" style={{ display: "none" }} onChange={onFile} data-testid="restore-input" />
          <div style={{ ...title, fontSize: 13, marginTop: 16 }}>{tm("backups_title")}</div>
          <div style={hint}>{tm("backups_hint")}</div>
          {backups.length === 0 ? (
            <div style={{ fontSize: 12, color: "var(--faint)" }}>{tm("backups_none")}</div>
          ) : (
            backups.map((b) => (
              <div key={b.name} data-testid="backup-row" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--muted)", padding: "6px 0", borderTop: "1px solid var(--border)" }}>
                <span style={{ flex: 1, overflowWrap: "anywhere" }}>{b.name.replace(/\.json$/, "")}</span>
                <button disabled={busy} onClick={() => restoreFromBackup(b.name)} style={{ background: "var(--surface-2)", border: "none", borderRadius: 7, padding: "4px 10px", fontSize: 12, cursor: "pointer" }}>{tm("backup_restore")}</button>
              </div>
            ))
          )}
        </div>

        <KdriveSection db={db} card={card} title={title} hint={hint} busy={busy} setBusy={setBusy} onToast={setToast} onRestoreBundle={restore} locale={locale} />

        <div style={card}>
          <div style={title}>{tm("about_section")}</div>
          <div style={hint}>{tm("local_note")}</div>
          <div style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.8 }}>
            <div data-testid="version">{tm("version", { commit: import.meta.env.VITE_APP_COMMIT, builtAt: import.meta.env.VITE_APP_BUILT_AT, schema: SCHEMA_VERSION })}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
