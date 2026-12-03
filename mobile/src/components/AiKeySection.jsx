// Réglages → IA : la clé Gemini de l'utilisateur (vérifiée, gardée sur le téléphone).
import { useState } from "react";
import { useTranslations } from "next-intl";
import { inp, btnPrimary as btnP, btnSecondary as btnS } from "../ui/kit.js";
import { checkGeminiKey, hasGeminiKey, setGeminiKey } from "../platform/gemini.js";

export default function AiKeySection({ card, title, hint, onToast }) {
  const tm = useTranslations("mobile.settings");
  const [saved, setSaved] = useState(() => hasGeminiKey());
  const [key, setKey] = useState("");
  const [checking, setChecking] = useState(false);

  const save = async () => {
    if (!key.trim()) return;
    setChecking(true);
    try {
      await checkGeminiKey(key);
      setGeminiKey(key);
      setSaved(true);
      setKey("");
      onToast(tm("ai_ok"));
    } catch (e) {
      onToast(tm(`ai_error_${["bad_key", "network"].includes(e?.code) ? e.code : "ai_failed"}`));
    } finally {
      setChecking(false);
    }
  };

  return (
    <div style={card}>
      <div style={title}>{tm("ai_section")}</div>
      <div style={hint}>{tm("ai_hint")}</div>
      <div style={{ fontSize: 13, color: "var(--text)", marginBottom: 10 }} data-testid="ai-status">{saved ? tm("ai_saved") : tm("ai_none")}</div>
      {saved ? (
        <button onClick={() => { setGeminiKey(""); setSaved(false); }} style={btnS} data-testid="ai-forget">{tm("ai_forget")}</button>
      ) : (
        <>
          <div style={{ ...hint, marginBottom: 8 }}>{tm("ai_how")}</div>
          <input type="password" autoComplete="off" aria-label={tm("ai_key_label")} placeholder={tm("ai_key_label")} value={key} onChange={(e) => setKey(e.target.value)} style={{ ...inp, marginBottom: 8 }} data-testid="ai-key" />
          <button disabled={checking || !key.trim()} onClick={save} style={btnP} data-testid="ai-save">{checking ? tm("ai_checking") : tm("ai_save")}</button>
        </>
      )}
    </div>
  );
}
