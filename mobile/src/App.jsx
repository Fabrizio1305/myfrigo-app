// Assemblage de l'app embarquée : ouverture de la base locale (ou écran de
// récupération), langue, deux écrans (carnet, réglages), bouton retour
// Android et rappels de péremption recalculés à l'ouverture.
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { IntlProvider, createTranslator } from "use-intl";
import { openMainDatabase, platformName } from "./db/openDatabase.js";
import { kdriveConfigured, kdriveRemote } from "./platform/kdrive.js";
import { autoBackupIfDue } from "./data/cloudBackup.js";
import { getSettings, setSetting } from "./data/settings.js";
import { messagesFor, resolveLocale, TIME_ZONE } from "./i18n.js";
import { handleBack, navigate, useHashPath } from "./navigation.js";
import { onReminderTap, reconcileReminders } from "./platform/reminders.js";
import { installTestHooks } from "./testHooks.js";
import MainScreen from "./screens/MainScreen.jsx";
import SettingsScreen from "./screens/SettingsScreen.jsx";
import RecoveryScreen from "./screens/RecoveryScreen.jsx";

const AppContext = createContext(null);

export function useAppContext() {
  return useContext(AppContext);
}

function Loading() {
  return <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "var(--bg)", color: "var(--faint)", fontFamily: "system-ui", fontSize: 14 }}>…</div>;
}

function useAndroidBackButton() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    let handle;
    import("@capacitor/app").then(({ App }) => {
      handle = App.addListener("backButton", () => {
        if (!handleBack()) App.minimizeApp();
      });
    });
    return () => {
      handle?.then?.((h) => h.remove());
    };
  }, []);
}

export default function App() {
  const [state, setState] = useState({ status: "opening" });
  const [storedLanguage, setStoredLanguage] = useState(null);
  const path = useHashPath();
  useAndroidBackButton();

  const locale = resolveLocale(storedLanguage);
  const messages = messagesFor(locale);
  const tMobile = useMemo(() => createTranslator({ locale, messages, namespace: "mobile", timeZone: TIME_ZONE }), [locale, messages]);

  useEffect(() => {
    let cancelled = false;
    openMainDatabase()
      .then(async (res) => {
        if (cancelled) return;
        installTestHooks(res.db);
        let language = null;
        if (!res.error) language = (await getSettings(res.db)).language;
        if (cancelled) return;
        setStoredLanguage(language);
        setState({ status: res.error ? "error" : "ready", ...res });
      })
      .catch((error) => {
        if (!cancelled) setState({ status: "error", db: null, error });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Rappels : recalculés à l'ouverture et à chaque changement de langue (texte).
  useEffect(() => {
    if (state.status === "ready") reconcileReminders(state.db, tMobile);
  }, [state, tMobile]);

  // Copie kDrive automatique (si reliée et activée) : peu après l'ouverture et à chaque retour
  // au premier plan ; autoBackupIfDue décide (carnet changé, 10 min d'écart) et ne lève jamais.
  useEffect(() => {
    if (state.status !== "ready") return undefined;
    const attempt = async () => {
      if (!kdriveConfigured()) return;
      const status = await autoBackupIfDue(state.db, () => kdriveRemote(), { platform: platformName() });
      if (window.__myfrigo) window.__myfrigo.lastAutoBackup = status;
    };
    const timer = setTimeout(attempt, 3000);
    const onVisible = () => {
      if (document.visibilityState === "visible") attempt();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [state]);

  useEffect(() => {
    const handle = onReminderTap(() => navigate("/"));
    return () => {
      handle?.then?.((h) => h?.remove?.());
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const context = useMemo(
    () => ({
      db: state.db,
      migration: state.migration,
      locale,
      tMobile,
      storedLanguage,
      async changeLanguage(language) {
        const saved = await setSetting(state.db, "language", language);
        setStoredLanguage(saved);
      },
    }),
    [state, locale, tMobile, storedLanguage],
  );

  let content;
  if (state.status === "opening") content = <Loading />;
  else if (state.status === "error") content = <RecoveryScreen db={state.db} error={state.error} />;
  else content = path === "/settings" ? <SettingsScreen key="settings" /> : <MainScreen key={`main-${locale}`} />;

  return (
    <IntlProvider locale={locale} messages={messages} timeZone={TIME_ZONE}>
      <AppContext.Provider value={context}>{content}</AppContext.Provider>
    </IntlProvider>
  );
}
