// Ajout au stock (bouton ＋) : dicter ou écrire (IA), code-barres, photo du ticket ou des
// articles (IA), ou à la main. Sans clé Gemini, les entrées IA renvoient aux Réglages.
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import Sheet from "./Sheet.jsx";
import ItemForm from "./ItemForm.jsx";
import { inp, btnPrimary, btnSecondary, hint } from "./kit.js";
import { useSpeech } from "../platform/speech.js";
import { isNativeCamera, pickNativePhoto } from "../platform/camera.js";

const blank = (location = "frigo") => ({ name: "", quantity: "", location, expiry: null, expiry_estimated: false });

function Choice({ icon, label, sub, onClick, disabled, testId }) {
  return (
    <button onClick={onClick} disabled={disabled} data-testid={testId} style={{ ...btnSecondary, display: "flex", alignItems: "center", gap: 12, textAlign: "left", width: "100%", padding: "14px 14px", opacity: disabled ? 0.55 : 1 }}>
      <span style={{ fontSize: 24 }}>{icon}</span>
      <span style={{ flex: 1 }}>
        <span style={{ display: "block", fontSize: 15, fontWeight: 800 }}>{label}</span>
        {sub && <span style={{ display: "block", fontSize: 12, fontWeight: 500, color: "var(--muted)", marginTop: 2 }}>{sub}</span>}
      </span>
    </button>
  );
}

export default function AddSheet({ onClose, hasKey, locale, allCategories, suggestions, dictText, setDictText, onAnalyze, aiLoading, onBarcode, onScanFile, onManualAdd, recallMemory, scanLoading }) {
  const t = useTranslations("app");
  const tu = useTranslations("mobile.ui");
  const tc = useTranslations("mobile.coach");
  const [mode, setMode] = useState("menu");
  const [form, setForm] = useState(blank());
  const [fromMemory, setFromMemory] = useState(false);
  const [saving, setSaving] = useState(false);
  const locationTouched = useRef(false);
  const fileRef = useRef(null);
  const scanMode = useRef("receipt");
  const speech = useSpeech({ locale, enabled: mode === "voice", onFinal: (chunk) => setDictText((prev) => (prev ? prev + " " + chunk : chunk)) });

  const split = (label) => {
    const [icon, ...rest] = label.split(" ");
    return [icon, rest.join(" ")];
  };
  const aiSub = hasKey ? null : tu("ai_needs_key");

  const analyze = async () => {
    if (await onAnalyze()) onClose();
  };

  // Nom connu : emplacement, quantité et date habituels repris de la mémoire (sans écraser ce
  // qui a déjà été saisi, sauf l'emplacement proposé par défaut).
  const commitName = async (name) => {
    const filled = await recallMemory({ ...form, name }, { replaceLocation: !locationTouched.current });
    if (filled) {
      setForm(filled);
      setFromMemory(true);
    }
  };

  const addManual = async () => {
    if (!form.name.trim() || saving) return;
    setSaving(true);
    const ok = await onManualAdd(form);
    setSaving(false);
    if (ok) {
      setForm(blank(form.location));
      setFromMemory(false);
      locationTouched.current = false;
    }
  };

  const voiceError = speech.error === "permission_denied" ? tu("voice_permission") : speech.error ? tu("voice_error") : !speech.available ? tu("voice_unavailable") : "";

  const pickScan = async (kind) => {
    scanMode.current = kind;
    if (isNativeCamera()) {
      try {
        const img = await pickNativePhoto({
          header: kind === "receipt" ? tu("add_receipt") : tu("add_photo"),
          takePhoto: tc("camera_take"),
          chooseGallery: tc("camera_gallery"),
          cancel: tc("camera_cancel"),
        });
        if (img) onScanFile(kind, img);
      } catch {
        fileRef.current?.click();
      }
      return;
    }
    fileRef.current?.click();
  };

  return (
    <Sheet title={tu("add_title")} onClose={onClose} busy={aiLoading || scanLoading || saving} testId="add-sheet">
      {mode === "menu" && (
        <div style={{ display: "grid", gap: 8 }}>
          {[
            ["voice", tu("add_voice"), hasKey ? tu("add_voice_hint") : aiSub, () => setMode("voice"), !hasKey],
            ["barcode", tu("add_barcode"), null, () => onBarcode(), false],
            ["receipt", tu("add_receipt"), aiSub, () => pickScan("receipt"), !hasKey],
            ["photo", tu("add_photo"), aiSub, () => pickScan("photo"), !hasKey],
            ["manual", tu("add_manual"), null, () => setMode("manual"), false],
          ].map(([id, label, sub, onClick, disabled]) => {
            const [icon, text] = split(label);
            return <Choice key={id} testId={`add-${id}`} icon={icon} label={text} sub={sub} onClick={onClick} disabled={disabled || scanLoading} />;
          })}
          {scanLoading && <div style={{ ...hint, textAlign: "center" }}>{t("scan.scanning")}</div>}
          <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onScanFile(scanMode.current, f); }} data-testid="add-photo-input" />
        </div>
      )}

      {mode === "voice" && (
        <div style={{ display: "grid", gap: 10 }}>
          <div style={hint}>{tu("add_voice_hint")}</div>
          <textarea aria-label={t("voice.section")} value={dictText} onChange={(e) => setDictText(e.target.value)} readOnly={aiLoading} placeholder={t("voice.placeholder")} rows={4} style={{ ...inp, resize: "none" }} />
          {speech.listening && <div style={{ ...hint, fontStyle: "italic" }}>{speech.interim || tu("voice_listening")}</div>}
          {voiceError && !speech.listening && <div style={{ ...hint, color: "var(--warn)" }}>{voiceError}</div>}
          <div style={{ display: "flex", gap: 8 }}>
            {speech.available && (
              <button onClick={speech.toggle} disabled={aiLoading} aria-pressed={speech.listening} style={{ ...btnSecondary, flex: "0 0 auto", background: speech.listening ? "var(--danger-soft)" : "var(--surface-2)", color: speech.listening ? "var(--danger)" : "var(--text)" }}>
                {speech.listening ? tu("voice_stop") : tu("voice_speak")}
              </button>
            )}
            <button onClick={analyze} disabled={aiLoading || speech.listening || !dictText.trim()} style={{ ...btnPrimary, flex: 1, opacity: aiLoading || !dictText.trim() ? 0.6 : 1 }}>
              {aiLoading ? t("voice.analysing") : t("voice.analyse_btn")}
            </button>
          </div>
          <button onClick={() => setMode("menu")} style={{ ...btnSecondary, background: "none", border: "none", color: "var(--muted)" }}>{tu("back")}</button>
        </div>
      )}

      {mode === "manual" && (
        <div style={{ display: "grid", gap: 10 }}>
          <ItemForm value={form} onChange={(v) => { if (v.location !== form.location) locationTouched.current = true; setForm(v); if (v.name !== form.name) setFromMemory(false); }} allCategories={allCategories} suggestions={suggestions} onNameCommit={commitName} autoFocus idPrefix="add" />
          {fromMemory && <div style={{ ...hint, fontSize: 12 }}>💡 {tu("memory_hint")}</div>}
          <button onClick={addManual} disabled={!form.name.trim() || saving} style={{ ...btnPrimary, opacity: form.name.trim() ? 1 : 0.6 }} data-testid="manual-add">{t("manual.add_btn")}</button>
          <button onClick={() => setMode("menu")} style={{ ...btnSecondary, background: "none", border: "none", color: "var(--muted)" }}>{tu("back")}</button>
        </div>
      )}
    </Sheet>
  );
}
