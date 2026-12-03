// Section Réglages → Coach nutrition & Health Connect.
// Les consignes personnelles (ex. prompt de Gem) restent uniquement sur le téléphone.
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { inp, btnPrimary as btnP, btnSecondary as btnS } from "../ui/kit.js";
import { setSetting } from "../data/settings.js";
import {
  healthAvailability,
  checkHealthPermissions,
  requestHealthPermissions,
  openHealthConnectSettings,
} from "../platform/healthConnect.js";

export default function CoachSettingsSection({ db, settings, card, title, hint, onToast, onUpdated }) {
  const tc = useTranslations("mobile.coach");
  const [prompt, setPrompt] = useState(settings?.coach_prompt || "");
  const [calGoal, setCalGoal] = useState(settings?.coach_calorie_goal ?? "");
  const [protGoal, setProtGoal] = useState(settings?.coach_protein_goal ?? "");
  const [autoSpeak, setAutoSpeak] = useState(!!settings?.coach_auto_speak);
  const [healthEnabled, setHealthEnabled] = useState(settings?.coach_health_enabled !== false);
  const [saving, setSaving] = useState(false);

  const [hcAvail, setHcAvail] = useState(null);
  const [hcPerms, setHcPerms] = useState(null);

  useEffect(() => {
    setPrompt(settings?.coach_prompt || "");
    setCalGoal(settings?.coach_calorie_goal ?? "");
    setProtGoal(settings?.coach_protein_goal ?? "");
    setAutoSpeak(!!settings?.coach_auto_speak);
    setHealthEnabled(settings?.coach_health_enabled !== false);
  }, [settings]);

  const refreshHealth = async () => {
    const avail = await healthAvailability();
    setHcAvail(avail);
    if (avail.available) {
      setHcPerms(await checkHealthPermissions());
    } else {
      setHcPerms(null);
    }
  };

  useEffect(() => {
    refreshHealth().catch(() => {});
  }, []);

  const saveCoach = async () => {
    setSaving(true);
    try {
      await setSetting(db, "coach_prompt", prompt);
      await setSetting(db, "coach_calorie_goal", calGoal === "" ? null : Number(calGoal));
      await setSetting(db, "coach_protein_goal", protGoal === "" ? null : Number(protGoal));
      await setSetting(db, "coach_auto_speak", autoSpeak);
      await setSetting(db, "coach_health_enabled", healthEnabled);
      onToast(tc("settings_saved"));
      onUpdated?.();
    } catch {
      onToast(tc("settings_error"));
    } finally {
      setSaving(false);
    }
  };

  const askHealthPerms = async () => {
    try {
      const res = await requestHealthPermissions();
      setHcPerms(res);
      onToast(res.canWriteNutrition ? tc("hc_granted") : tc("hc_partial"));
    } catch {
      onToast(tc("hc_error"));
    }
  };

  const permBadges = hcPerms
    ? [
        [tc("hc_perm_nutrition"), hcPerms.canWriteNutrition],
        [tc("hc_perm_read_nutrition"), hcPerms.canReadNutrition],
        [tc("hc_perm_weight"), hcPerms.canReadWeight],
        [tc("hc_perm_sleep"), hcPerms.canReadSleep],
        [tc("hc_perm_activity"), hcPerms.canReadActivity],
      ]
    : [];

  return (
    <div style={card} data-testid="coach-settings">
      <div style={title}>{tc("settings_section")}</div>
      <div style={hint}>{tc("settings_hint")}</div>

      <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--text)", marginBottom: 4 }}>
        {tc("prompt_label")}
      </label>
      <textarea
        value={prompt}
        onChange={(e) => setPrompt(e.target.value.slice(0, 8000))}
        placeholder={tc("prompt_placeholder")}
        rows={4}
        data-testid="coach-prompt-input"
        style={{ ...inp, resize: "vertical", marginBottom: 10, fontFamily: "inherit", lineHeight: 1.45 }}
      />

      <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
        <div style={{ flex: 1 }}>
          <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--text)", marginBottom: 4 }}>
            {tc("goal_kcal_label")}
          </label>
          <input
            type="number"
            inputMode="numeric"
            min={500}
            max={8000}
            value={calGoal}
            onChange={(e) => setCalGoal(e.target.value)}
            placeholder="2200"
            data-testid="coach-cal-goal"
            style={inp}
          />
        </div>
        <div style={{ flex: 1 }}>
          <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--text)", marginBottom: 4 }}>
            {tc("goal_protein_label")}
          </label>
          <input
            type="number"
            inputMode="numeric"
            min={10}
            max={500}
            value={protGoal}
            onChange={(e) => setProtGoal(e.target.value)}
            placeholder="140"
            data-testid="coach-prot-goal"
            style={inp}
          />
        </div>
      </div>

      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--text)", marginBottom: 8, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={autoSpeak}
          onChange={(e) => setAutoSpeak(e.target.checked)}
          data-testid="coach-auto-speak"
        />
        <span>{tc("auto_speak_label")}</span>
      </label>

      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--text)", marginBottom: 12, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={healthEnabled}
          onChange={(e) => setHealthEnabled(e.target.checked)}
          data-testid="coach-health-enabled"
        />
        <span>{tc("health_enabled_label")}</span>
      </label>

      <button disabled={saving} onClick={saveCoach} style={{ ...btnP, marginBottom: 12 }} data-testid="coach-settings-save">
        {tc("settings_save_btn")}
      </button>

      <div style={{ borderTop: "1px solid var(--border)", paddingTop: 12 }}>
        <div style={{ fontWeight: 700, fontSize: 13, color: "var(--text)", marginBottom: 4 }}>{tc("hc_title")}</div>
        <div style={hint}>{tc("hc_hint")}</div>
        {!hcAvail?.available ? (
          <div style={{ fontSize: 12, color: "var(--muted)" }} data-testid="hc-status">
            {hcAvail?.status === "provider_update_required" ? tc("hc_update_required") : tc("hc_unavailable")}
          </div>
        ) : (
          <>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }} data-testid="hc-status">
              {permBadges.map(([label, ok]) => (
                <span
                  key={label}
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "3px 9px",
                    borderRadius: 999,
                    background: ok ? "#10b98120" : "var(--surface-2)",
                    color: ok ? "#059669" : "var(--muted)",
                    border: `1px solid ${ok ? "#10b98155" : "var(--border)"}`,
                  }}
                >
                  {ok ? "✓" : "○"} {label}
                </span>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {!hcPerms?.allGranted && (
                <button onClick={askHealthPerms} style={{ ...btnP, flex: 1 }} data-testid="hc-request-btn">
                  {tc("hc_authorize")}
                </button>
              )}
              <button onClick={() => openHealthConnectSettings().catch(() => {})} style={{ ...btnS, flex: 1 }} data-testid="hc-open-settings">
                {tc("hc_open_settings")}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
