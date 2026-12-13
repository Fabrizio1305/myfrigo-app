// Onglet Coach nutrition : discussion multimodale (texte, dictée vocale avant envoi,
// photo d'assiette ou d'étiquette), lecture à voix haute, contexte automatique
// (frigo + repas du jour + Health Connect) et validation en 1 tap (Google Health + frigo).
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { compressImage, computeConsumeAction } from "@/app/[locale]/app/lib";
import { card, inp, btnPrimary, btnSecondary } from "./kit.js";
import { speakText, stopSpeaking, ttsAvailable } from "../platform/tts.js";
import { isNativeCamera, pickNativePhoto } from "../platform/camera.js";
import { summarizeDayMeals } from "../data/meals.js";

const MEAL_TYPE_OPTIONS = ["breakfast", "lunch", "dinner", "snack"];

function formatSleepMin(min) {
  const m = Math.round(Number(min) || 0);
  if (m <= 0) return "";
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}h${String(r).padStart(2, "0")}` : `${h}h`;
}

function MealValidationCard({
  meal,
  inventory,
  healthReady,
  healthEnabled,
  validated,
  dismissed,
  validating,
  onValidate,
  onDismiss,
  tc,
}) {
  const [draft, setDraft] = useState(() => ({
    name: meal.name || "",
    meal_type: meal.meal_type || "lunch",
    calories: meal.calories ?? "",
    protein: meal.protein ?? "",
    carbs: meal.carbs ?? "",
    fat: meal.fat ?? "",
    fiber: meal.fiber ?? "",
    sugar: meal.sugar ?? "",
    sodium: meal.sodium ?? "",
  }));

  const [sendToHealth, setSendToHealth] = useState(() => !!(healthEnabled && healthReady));
  const [stockOpen, setStockOpen] = useState(false);

  const [selectedIds, setSelectedIds] = useState(() => {
    const ids = new Set();
    for (const m of meal.matched || []) {
      const item = inventory.find((i) => i.id === m.inventoryId);
      if (item && computeConsumeAction(m, item).type !== "manual") {
        ids.add(m.inventoryId);
      }
    }
    return ids;
  });

  const toggleIng = (id) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  if (dismissed) {
    return (
      <div
        data-testid="meal-dismissed-badge"
        style={{ marginTop: 8, fontSize: 11, color: "var(--muted)", fontStyle: "italic" }}
      >
        {tc("meal_dismissed")}
      </div>
    );
  }

  if (validated) {
    return (
      <div
        data-testid="meal-validated-badge"
        style={{
          marginTop: 10,
          padding: "10px 12px",
          borderRadius: 10,
          background: "#10b98118",
          border: "1.5px solid #10b98155",
          fontSize: 12,
          color: "#059669",
          fontWeight: 700,
          display: "flex",
          flexDirection: "column",
          gap: 3,
        }}
      >
        <div>✓ {validated.name} · {validated.calories} kcal{validated.protein != null ? ` · ${validated.protein}g P` : ""}</div>
        <div style={{ fontWeight: 500, fontSize: 11 }}>
          {validated.healthSynced ? tc("validated_hc_ok") : tc("validated_local_only")}
          {validated.deductedCount > 0 ? ` · ${tc("validated_stock_ok", { count: validated.deductedCount })}` : ""}
        </div>
      </div>
    );
  }

  const matchedItems = (meal.matched || []).filter((m) => inventory.some((i) => i.id === m.inventoryId));
  const numInput = { ...inp, padding: "7px 8px", fontSize: 13, textAlign: "center" };
  const canSendHealth = !!(healthEnabled && healthReady);

  return (
    <div
      data-testid="meal-validation-card"
      style={{
        marginTop: 10,
        padding: 12,
        borderRadius: 12,
        background: "var(--surface-2)",
        border: "1.5px solid var(--border)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: "var(--accent-strong)", textTransform: "uppercase", letterSpacing: 0.4 }}>
          {tc("meal_card_title")}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          data-testid="dismiss-meal-btn"
          style={{ background: "none", border: "none", fontSize: 12, color: "var(--muted)", cursor: "pointer", fontWeight: 700, padding: "2px 4px" }}
        >
          ✕ {tc("dismiss_meal")}
        </button>
      </div>

      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
        <input
          value={draft.name}
          onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
          aria-label={tc("meal_name_label")}
          data-testid="meal-name-input"
          style={{ ...inp, flex: 1, padding: "8px 10px", fontSize: 13, fontWeight: 700 }}
        />
        <select
          value={draft.meal_type}
          onChange={(e) => setDraft((d) => ({ ...d, meal_type: e.target.value }))}
          aria-label={tc("meal_type_label")}
          data-testid="meal-type-select"
          style={{ ...inp, width: "auto", padding: "8px 8px", fontSize: 12, cursor: "pointer" }}
        >
          {MEAL_TYPE_OPTIONS.map((mt) => (
            <option key={mt} value={mt}>{tc(`meal_type_${mt}`)}</option>
          ))}
        </select>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, marginBottom: 8 }}>
        <div>
          <div style={{ fontSize: 10, color: "var(--muted)", fontWeight: 700, marginBottom: 2 }}>kcal</div>
          <input type="number" inputMode="numeric" value={draft.calories} onChange={(e) => setDraft((d) => ({ ...d, calories: e.target.value }))} data-testid="meal-kcal-input" style={numInput} />
        </div>
        <div>
          <div style={{ fontSize: 10, color: "var(--muted)", fontWeight: 700, marginBottom: 2 }}>{tc("macro_protein")}</div>
          <input type="number" inputMode="decimal" value={draft.protein} onChange={(e) => setDraft((d) => ({ ...d, protein: e.target.value }))} data-testid="meal-protein-input" style={numInput} />
        </div>
        <div>
          <div style={{ fontSize: 10, color: "var(--muted)", fontWeight: 700, marginBottom: 2 }}>{tc("macro_carbs")}</div>
          <input type="number" inputMode="decimal" value={draft.carbs} onChange={(e) => setDraft((d) => ({ ...d, carbs: e.target.value }))} data-testid="meal-carbs-input" style={numInput} />
        </div>
        <div>
          <div style={{ fontSize: 10, color: "var(--muted)", fontWeight: 700, marginBottom: 2 }}>{tc("macro_fat")}</div>
          <input type="number" inputMode="decimal" value={draft.fat} onChange={(e) => setDraft((d) => ({ ...d, fat: e.target.value }))} data-testid="meal-fat-input" style={numInput} />
        </div>
      </div>

      {(draft.fiber !== "" || draft.sugar !== "" || draft.sodium !== "") && (
        <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 8 }}>
          {[
            draft.fiber !== "" && draft.fiber != null ? `${tc("macro_fiber")} ${draft.fiber}g` : null,
            draft.sugar !== "" && draft.sugar != null ? `${tc("macro_sugar")} ${draft.sugar}g` : null,
            draft.sodium !== "" && draft.sodium != null ? `${tc("macro_sodium")} ${draft.sodium}mg` : null,
          ].filter(Boolean).join(" · ")}
        </div>
      )}

      {canSendHealth && (
        <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: "var(--text)", marginBottom: 8, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={sendToHealth}
            onChange={(e) => setSendToHealth(e.target.checked)}
            data-testid="meal-send-hc-checkbox"
          />
          <span>{tc("send_to_hc_label")}</span>
        </label>
      )}

      {matchedItems.length > 0 && (
        <div style={{ marginBottom: 10, paddingTop: 6, borderTop: "1px solid var(--border)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            <button
              type="button"
              onClick={() => setStockOpen((v) => !v)}
              data-testid="toggle-stock-deduct"
              style={{ background: "none", border: "none", padding: 0, fontSize: 12, fontWeight: 700, color: "var(--text)", cursor: "pointer" }}
            >
              {tc("stock_toggle", { selected: selectedIds.size, total: matchedItems.length })} {stockOpen ? "▲" : "▼"}
            </button>
            <button
              type="button"
              onClick={() =>
                setSelectedIds(selectedIds.size > 0 ? new Set() : new Set(matchedItems.map((m) => m.inventoryId)))
              }
              data-testid="toggle-all-stock"
              style={{ background: "none", border: "none", padding: 0, fontSize: 11, color: "var(--muted)", cursor: "pointer", fontWeight: 600 }}
            >
              {selectedIds.size > 0 ? tc("uncheck_all") : tc("check_all")}
            </button>
          </div>
          {stockOpen && (
            <div style={{ marginTop: 6 }}>
              {matchedItems.map((m) => {
                const stockItem = inventory.find((i) => i.id === m.inventoryId);
                const action = computeConsumeAction(m, stockItem);
                return (
                  <label
                    key={m.inventoryId}
                    style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: "var(--text)", padding: "3px 0", cursor: "pointer" }}
                  >
                    <input
                      type="checkbox"
                      checked={selectedIds.has(m.inventoryId)}
                      onChange={() => toggleIng(m.inventoryId)}
                      data-testid={`deduct-${m.inventoryId}`}
                    />
                    <span>
                      {m.inventoryName}
                      {action.type === "reduce" ? (
                        <span style={{ color: "var(--muted)" }}> ({stockItem?.quantity} → {action.newQty})</span>
                      ) : (
                        <span style={{ color: "var(--warn)" }}> → {tc("stock_will_remove")}</span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div style={{ display: "flex", gap: 8 }}>
        <button
          type="button"
          disabled={validating || !Number(draft.calories)}
          onClick={() =>
            onValidate(
              draft,
              matchedItems.filter((m) => selectedIds.has(m.inventoryId)),
              { sendToHealth: canSendHealth && sendToHealth },
            )
          }
          data-testid="validate-meal-btn"
          style={{ ...btnPrimary, flex: 1, padding: "10px 14px", fontSize: 13 }}
        >
          {validating
            ? tc("validating")
            : canSendHealth && sendToHealth
              ? tc("validate_hc_btn")
              : tc("validate_local_btn")}
        </button>
      </div>
    </div>
  );
}

export default function CoachView({
  locale,
  inventory,
  todayMeals,
  onDeleteMeal,
  healthContext,
  healthAvailable,
  healthPerms,
  healthEnabled,
  onAuthorizeHealth,
  onRefreshHealth,
  calorieGoal,
  proteinGoal,
  autoSpeak,
  onToggleAutoSpeak,
  messages,
  loading,
  onSend,
  onClearChat,
  onValidateMeal,
  onDismissMeal,
  onOpenSettings,
}) {
  const tc = useTranslations("mobile.coach");
  const [input, setInput] = useState("");
  const [pendingPhoto, setPendingPhoto] = useState(null); // { data, mimeType, previewUrl }
  const [speakingId, setSpeakingId] = useState(null);
  const [showMeals, setShowMeals] = useState(false);
  const [validatingId, setValidatingId] = useState(null);
  const fileRef = useRef(null);
  const endRef = useRef(null);
  const lastAutoSpoken = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: "smooth", block: "end" });
  }, [messages.length, loading]);

  // Lecture auto de la dernière réponse du coach si l'option est activée.
  useEffect(() => {
    if (!autoSpeak || !messages.length) return;
    const last = messages[messages.length - 1];
    if (last.role !== "assistant" || last.id === lastAutoSpoken.current) return;
    lastAutoSpoken.current = last.id;
    setSpeakingId(last.id);
    speakText(last.text, locale, { onDone: () => setSpeakingId((cur) => (cur === last.id ? null : cur)) });
  }, [messages, autoSpeak, locale]);

  useEffect(() => () => { stopSpeaking(); }, []);

  const toggleSpeak = async (msg) => {
    if (speakingId === msg.id) {
      await stopSpeaking();
      setSpeakingId(null);
      return;
    }
    setSpeakingId(msg.id);
    await speakText(msg.text, locale, { onDone: () => setSpeakingId((cur) => (cur === msg.id ? null : cur)) });
  };

  const onPhotoClick = async () => {
    if (isNativeCamera()) {
      try {
        const img = await pickNativePhoto({
          header: tc("photo_btn"),
          takePhoto: tc("camera_take"),
          chooseGallery: tc("camera_gallery"),
          cancel: tc("camera_cancel"),
        });
        if (img) setPendingPhoto({ ...img, previewUrl: `data:${img.mimeType};base64,${img.data}` });
      } catch {
        /* caméra refusée ou indisponible : repli fichier */
        fileRef.current?.click();
      }
      return;
    }
    fileRef.current?.click();
  };

  const onPhotoChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const compressed = await compressImage(file);
      setPendingPhoto({ ...compressed, previewUrl: `data:${compressed.mimeType};base64,${compressed.data}` });
    } catch {
      /* photo illisible */
    }
  };

  const handleSubmit = async () => {
    if (loading || (!input.trim() && !pendingPhoto)) return;
    const text = input.trim();
    const photo = pendingPhoto;
    setInput("");
    setPendingPhoto(null);
    await onSend({ text, image: photo ? { mimeType: photo.mimeType, data: photo.data } : null });
  };

  const handleValidate = async (msgId, draft, matchedToDeduct, opts) => {
    setValidatingId(msgId);
    try {
      await onValidateMeal(msgId, draft, matchedToDeduct, opts);
    } finally {
      setValidatingId(null);
    }
  };

  const summary = summarizeDayMeals(todayMeals);
  const canSpeak = ttsAvailable();
  const healthReady = !!(healthAvailable && healthPerms?.canWriteNutrition);

  const hcChips = [];
  if (healthContext?.weight?.latestKg != null) {
    const d = healthContext.weight.delta30dKg;
    hcChips.push(`⚖️ ${healthContext.weight.latestKg} kg${typeof d === "number" && d !== 0 ? ` (${d > 0 ? "+" : ""}${d})` : ""}`);
  }
  if (healthContext?.sleep?.lastNightMinutes) {
    hcChips.push(`😴 ${formatSleepMin(healthContext.sleep.lastNightMinutes)}`);
  }
  if (healthContext?.activity?.steps != null) {
    hcChips.push(`🚶 ${healthContext.activity.steps}`);
  }
  if (healthContext?.activity?.activeCalories != null) {
    hcChips.push(`🔥 ${healthContext.activity.activeCalories} kcal`);
  }

  return (
    <div data-testid="coach-view" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {/* Résumé du jour + contexte Health Connect */}
      <div style={{ ...card, padding: 12, marginBottom: 0 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <button
            onClick={() => setShowMeals((v) => !v)}
            data-testid="coach-today-summary"
            style={{ background: "none", border: "none", padding: 0, textAlign: "left", cursor: "pointer", color: "var(--text)", flex: 1 }}
          >
            <div style={{ fontSize: 13, fontWeight: 800 }}>
              {tc("today_title")} : {summary.calories}{calorieGoal ? ` / ${calorieGoal}` : ""} kcal · {summary.protein}{proteinGoal ? ` / ${proteinGoal}` : ""}g P
            </div>
            <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
              {tc("today_macros", { carbs: summary.carbs, fat: summary.fat, count: summary.count })} {todayMeals.length > 0 ? (showMeals ? "▲" : "▼") : ""}
            </div>
          </button>
          <button
            onClick={onOpenSettings}
            aria-label={tc("settings_btn")}
            style={{ background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: 8, padding: "5px 8px", fontSize: 12, cursor: "pointer", color: "var(--text)" }}
          >
            ⚙️
          </button>
        </div>

        {showMeals && todayMeals.length > 0 && (
          <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 6 }}>
            {todayMeals.map((m) => (
              <div key={m.id} data-testid="today-meal-row" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                <div style={{ flex: 1 }}>
                  <span style={{ fontWeight: 700, color: "var(--text)" }}>{m.name}</span>
                  <span style={{ color: "var(--muted)" }}> · {m.calories} kcal · {m.protein ?? 0}g P</span>
                  {m.health_connect_id && <span style={{ color: "#059669", marginLeft: 4 }}>✓ GH</span>}
                </div>
                {!m.external && (
                  <button
                    onClick={() => onDeleteMeal(m.id)}
                    aria-label={tc("delete_meal")}
                    style={{ background: "none", border: "none", color: "var(--faint)", fontSize: 16, cursor: "pointer", padding: "0 4px" }}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {healthEnabled && healthAvailable && (
          <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
            {!healthPerms?.canWriteNutrition ? (
              <button onClick={onAuthorizeHealth} data-testid="coach-hc-auth" style={{ ...btnSecondary, padding: "6px 10px", fontSize: 12, width: "auto" }}>
                ❤️ {tc("hc_authorize_short")}
              </button>
            ) : hcChips.length > 0 ? (
              <>
                <div style={{ fontSize: 11, color: "var(--muted)", display: "flex", gap: 8, flexWrap: "wrap" }} data-testid="coach-hc-chips">
                  {hcChips.map((c) => <span key={c}>{c}</span>)}
                </div>
                <button onClick={onRefreshHealth} aria-label={tc("hc_refresh")} style={{ background: "none", border: "none", fontSize: 13, cursor: "pointer", color: "var(--muted)" }}>
                  ↻
                </button>
              </>
            ) : (
              <div style={{ fontSize: 11, color: "var(--muted)" }}>❤️ {tc("hc_connected_empty")}</div>
            )}
          </div>
        )}
      </div>

      {/* Barre d'actions rapides : lecture auto + nouvelle discussion */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        {canSpeak && (
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--muted)", cursor: "pointer" }}>
            <input type="checkbox" checked={autoSpeak} onChange={(e) => onToggleAutoSpeak(e.target.checked)} data-testid="coach-autospeak-toggle" />
            <span>🔊 {tc("auto_speak_short")}</span>
          </label>
        )}
        {messages.length > 0 && (
          <button
            onClick={() => { stopSpeaking(); setSpeakingId(null); onClearChat(); }}
            data-testid="coach-clear-btn"
            style={{ background: "none", border: "none", fontSize: 12, color: "var(--muted)", cursor: "pointer", fontWeight: 600 }}
          >
            🔄 {tc("new_chat")}
          </button>
        )}
      </div>

      {/* Fil de discussion */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {messages.length === 0 && (
          <div style={{ ...card, marginBottom: 0, textAlign: "center", padding: "22px 16px" }}>
            <div style={{ fontSize: 28, marginBottom: 6 }}>🥗</div>
            <div style={{ fontWeight: 800, fontSize: 15, color: "var(--text)", marginBottom: 6 }}>{tc("empty_title")}</div>
            <div style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.55 }}>{tc("empty_hint")}</div>
          </div>
        )}

        {messages.map((msg) => {
          const isUser = msg.role === "user";
          return (
            <div
              key={msg.id}
              data-testid={isUser ? "coach-msg-user" : "coach-msg-assistant"}
              style={{
                alignSelf: isUser ? "flex-end" : "stretch",
                maxWidth: isUser ? "86%" : "100%",
                background: isUser ? "var(--accent)" : "var(--surface)",
                color: isUser ? "var(--on-accent)" : "var(--text)",
                border: isUser ? "none" : "1.5px solid var(--border)",
                borderRadius: 14,
                padding: "10px 13px",
                fontSize: 13.5,
                lineHeight: 1.5,
              }}
            >
              {isUser ? (
                <div>
                  {msg.hasImage && <div style={{ fontSize: 11, opacity: 0.85, marginBottom: 4 }}>📷 {tc("photo_attached")}</div>}
                  <div style={{ whiteSpace: "pre-wrap" }}>{msg.text}</div>
                </div>
              ) : (
                <div>
                  <div className="coach-md" style={{ overflowWrap: "anywhere" }}>
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.text}</ReactMarkdown>
                  </div>
                  {canSpeak && (
                    <button
                      onClick={() => toggleSpeak(msg)}
                      data-testid="coach-speak-btn"
                      style={{
                        marginTop: 6,
                        background: "var(--surface-2)",
                        border: "1px solid var(--border)",
                        borderRadius: 8,
                        padding: "4px 9px",
                        fontSize: 11,
                        fontWeight: 700,
                        color: "var(--text)",
                        cursor: "pointer",
                      }}
                    >
                      {speakingId === msg.id ? `⏹ ${tc("stop_speaking")}` : `🔊 ${tc("listen")}`}
                    </button>
                  )}
                  {msg.meal && (
                    <MealValidationCard
                      meal={msg.meal}
                      inventory={inventory}
                      healthReady={healthReady}
                      healthEnabled={healthEnabled}
                      validated={msg.validated}
                      dismissed={msg.dismissed}
                      validating={validatingId === msg.id}
                      onValidate={(draft, matched, opts) => handleValidate(msg.id, draft, matched, opts)}
                      onDismiss={() => onDismissMeal(msg.id)}
                      tc={tc}
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}

        {loading && (
          <div style={{ ...card, marginBottom: 0, padding: "10px 13px", fontSize: 13, color: "var(--muted)" }}>
            {tc("thinking")}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Zone de saisie : photo + texte (dictée via le micro du clavier Android) + envoyer */}
      <div style={{ ...card, padding: 10, marginBottom: 0, position: "sticky", bottom: 68, zIndex: 20 }}>
        {pendingPhoto && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <img src={pendingPhoto.previewUrl} alt="" style={{ width: 48, height: 48, objectFit: "cover", borderRadius: 8, border: "1px solid var(--border)" }} />
            <span style={{ fontSize: 12, color: "var(--muted)", flex: 1 }}>{tc("photo_ready")}</span>
            <button onClick={() => setPendingPhoto(null)} aria-label="×" style={{ background: "none", border: "none", fontSize: 18, color: "var(--muted)", cursor: "pointer" }}>×</button>
          </div>
        )}

        <div style={{ display: "flex", alignItems: "flex-end", gap: 6 }}>
          <button
            type="button"
            disabled={loading}
            onClick={onPhotoClick}
            aria-label={tc("photo_btn")}
            data-testid="coach-photo-btn"
            style={{ background: "var(--surface-2)", border: "1.5px solid var(--border)", borderRadius: 10, width: 42, height: 42, fontSize: 18, cursor: "pointer", flexShrink: 0 }}
          >
            📷
          </button>
          <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={onPhotoChange} data-testid="coach-photo-input" />

          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={tc("input_placeholder")}
            rows={2}
            data-testid="coach-input"
            style={{ ...inp, flex: 1, minHeight: 42, maxHeight: 120, padding: "9px 11px", resize: "none", fontFamily: "inherit", lineHeight: 1.35, fontSize: 14 }}
          />

          <button
            type="button"
            disabled={loading || (!input.trim() && !pendingPhoto)}
            onClick={handleSubmit}
            aria-label={tc("send_btn")}
            data-testid="coach-send-btn"
            style={{
              background: "var(--accent)",
              color: "var(--on-accent)",
              border: "none",
              borderRadius: 10,
              width: 42,
              height: 42,
              fontSize: 16,
              fontWeight: 800,
              cursor: "pointer",
              flexShrink: 0,
              opacity: loading || (!input.trim() && !pendingPhoto) ? 0.45 : 1,
            }}
          >
            ➤
          </button>
        </div>
      </div>
    </div>
  );
}
