// Réglages → Sauvegarde kDrive : liaison (jeton d'API + n° du kDrive, gardés sur le téléphone),
// copie manuelle ou automatique, liste des copies et restauration par le chemin vérifié.
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { inp, btnPrimary as btnP, btnSecondary as btnS } from "../ui/kit.js";
import { setupKdrive, kdriveConfigured, kdriveRemote, forgetKdrive } from "../platform/kdrive.js";
import { backupNow, listSnapshots, readSnapshot, readCloudState, writeCloudState, forgetCloudState, hasUnsavedChanges } from "../data/cloudBackup.js";
import { platformName } from "../db/openDatabase.js";

export default function KdriveSection({ db, card, title, hint, busy, setBusy, onToast, onRestoreBundle, locale }) {
  const tm = useTranslations("mobile.settings");
  const [linked, setLinked] = useState(() => kdriveConfigured());
  const [token, setToken] = useState("");
  const [driveId, setDriveId] = useState("");
  const [snapshots, setSnapshots] = useState([]);
  const [state, setState] = useState(() => readCloudState());
  const [unsaved, setUnsaved] = useState(false);

  const errorText = (e) => (["bad_token", "bad_config", "network"].includes(e?.code) ? tm(`cloud_error_${e.code}`) : tm("cloud_error_other", { code: e?.code || e?.message || "?" }));

  const refresh = async () => {
    setState(readCloudState());
    setUnsaved(await hasUnsavedChanges(db, { platform: platformName() }).catch(() => false));
    if (!kdriveConfigured()) return;
    try {
      setSnapshots(await listSnapshots(kdriveRemote()));
    } catch (e) {
      onToast(errorText(e));
    }
  };

  useEffect(() => {
    if (linked) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linked]);

  const link = async () => {
    setBusy(true);
    try {
      await setupKdrive({ token, driveId });
      setToken("");
      setLinked(true);
    } catch (e) {
      onToast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const unlink = () => {
    forgetKdrive();
    forgetCloudState();
    setLinked(false);
    setSnapshots([]);
    setState({});
  };

  const backup = async () => {
    setBusy(true);
    try {
      const res = await backupNow(db, kdriveRemote(), { platform: platformName() });
      onToast(tm("cloud_sent", { items: res.counts.ingredients }));
      await refresh();
    } catch (e) {
      onToast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const restore = async (name) => {
    try {
      await onRestoreBundle(await readSnapshot(kdriveRemote(), name));
      await refresh();
    } catch (e) {
      onToast(errorText(e));
    }
  };

  const fmt = (iso) => new Date(iso).toLocaleString(locale, { dateStyle: "short", timeStyle: "short" });

  return (
    <div style={card}>
      <div style={title}>{tm("cloud_section")}</div>
      <div style={hint}>{tm("cloud_hint")}</div>
      {!linked ? (
        <>
          <div style={{ ...hint, marginBottom: 8 }}>{tm("cloud_how")}</div>
          <input type="password" autoComplete="off" aria-label={tm("cloud_token")} placeholder={tm("cloud_token")} value={token} onChange={(e) => setToken(e.target.value)} style={{ ...inp, marginBottom: 8 }} data-testid="kdrive-token" />
          <input inputMode="numeric" aria-label={tm("cloud_drive")} placeholder={tm("cloud_drive")} value={driveId} onChange={(e) => setDriveId(e.target.value.trim())} style={{ ...inp, marginBottom: 8 }} data-testid="kdrive-id" />
          <button disabled={busy || !token.trim() || !driveId} onClick={link} style={btnP} data-testid="kdrive-link">{tm("cloud_link")}</button>
        </>
      ) : (
        <>
          <div style={{ fontSize: 13, color: "var(--text)", marginBottom: 4 }}>{tm("cloud_linked")}</div>
          <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 10 }} data-testid="kdrive-status">
            {state.lastAt ? tm("cloud_last", { date: fmt(state.lastAt) }) : tm("cloud_never")} · {unsaved ? tm("cloud_unsaved") : tm("cloud_up_to_date")}
          </div>
          <button disabled={busy} onClick={backup} style={{ ...btnP, marginBottom: 8 }} data-testid="kdrive-backup">{tm("cloud_backup_now")}</button>
          <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>
            <input type="checkbox" checked={!!state.auto} onChange={(e) => setState(writeCloudState({ auto: e.target.checked }))} data-testid="kdrive-auto" />
            <span>{tm("cloud_auto")}</span>
          </label>
          {state.lastAutoStatus && state.lastAutoStatus !== "off" && (
            <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 10 }} data-testid="kdrive-auto-status">{tm(`cloud_auto_${state.lastAutoStatus}`)}</div>
          )}
          <div style={{ ...title, fontSize: 13, marginTop: 8 }}>{tm("cloud_list")}</div>
          {snapshots.length === 0 ? (
            <div style={{ fontSize: 12, color: "var(--faint)", marginBottom: 10 }}>{tm("cloud_never")}</div>
          ) : (
            snapshots.map((s) => (
              <div key={s.name} data-testid="kdrive-row" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--muted)", padding: "6px 0", borderTop: "1px solid var(--border)" }}>
                <span style={{ flex: 1, overflowWrap: "anywhere" }}>{s.name.replace(/\.json$/, "")}</span>
                <button disabled={busy} onClick={() => restore(s.name)} style={{ background: "var(--surface-2)", border: "none", borderRadius: 7, padding: "4px 10px", fontSize: 12, cursor: "pointer" }}>{tm("cloud_restore")}</button>
              </div>
            ))
          )}
          <button disabled={busy} onClick={unlink} style={{ ...btnS, marginTop: 10 }} data-testid="kdrive-unlink">{tm("cloud_unlink")}</button>
        </>
      )}
    </div>
  );
}
