// Vérification avant l'ajout au stock (photo, code-barres, courses cochées) : chaque article
// est corrigible, décochable ; les dates estimées (IA ou mémoire) sont signalées.
import { useTranslations } from "next-intl";
import Sheet from "./Sheet.jsx";
import { inp, btnPrimary, btnSecondary, hint } from "./kit.js";

export default function ReviewSheet({ items, setItems, update, allCategories, onAdd, saving, note }) {
  const t = useTranslations("app");
  const count = items.filter((it) => it.checked && it.name.trim()).length;
  return (
    <Sheet title={t("scan.review_title")} onClose={() => setItems(null)} busy={saving} testId="review-sheet">
      <div style={{ ...hint, marginBottom: 10 }}>{t("scan.review_sub")}</div>
      {note && <div style={{ ...hint, fontSize: 12, marginBottom: 10 }}>💡 {note}</div>}
      {items.some((it) => it.expiry_estimated) && (
        <div style={{ fontSize: 12, color: "var(--accent-strong)", background: "var(--accent-soft)", border: "1px solid var(--accent-border)", borderRadius: 8, padding: "6px 10px", marginBottom: 12 }}>{t("scan.estimated_hint")}</div>
      )}
      {items.map((it, i) => (
        <fieldset key={i} disabled={saving} style={{ minWidth: 0, margin: 0, border: 0, borderBottom: "1px solid var(--border)", padding: "10px 0", opacity: it.checked ? 1 : 0.45, display: "grid", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <input type="checkbox" aria-label={it.name || t("manual.name_placeholder")} checked={it.checked} onChange={() => update(i, { checked: !it.checked })} style={{ width: 20, height: 20, accentColor: "var(--accent)", flexShrink: 0 }} />
            <input value={it.name} aria-label={t("manual.name_placeholder")} onChange={(e) => update(i, { name: e.target.value })} style={{ ...inp, flex: 1 }} />
          </div>
          <div style={{ display: "flex", gap: 8, marginLeft: 28 }}>
            <input value={it.quantity || ""} aria-label={t("manual.qty_placeholder")} placeholder={t("manual.qty_placeholder")} onChange={(e) => update(i, { quantity: e.target.value })} style={{ ...inp, flex: 1 }} />
            <select value={it.location} aria-label={t("pick_dest")} onChange={(e) => update(i, { location: e.target.value })} style={{ ...inp, flex: 1 }}>
              {Object.entries(allCategories).map(([k, v]) => <option key={k} value={k}>{v.icon} {v.label}</option>)}
            </select>
          </div>
          <div style={{ position: "relative", marginLeft: 28 }}>
            <input type="date" aria-label={t("manual.expiry_hint")} value={it.expiry || ""} onChange={(e) => update(i, { expiry: e.target.value || null, expiry_estimated: false })} style={{ ...inp, paddingRight: it.expiry ? 40 : 12, color: it.expiry ? "var(--text)" : "var(--faint)", ...(it.expiry_estimated ? { background: "var(--accent-soft)", borderColor: "var(--accent-border)" } : {}) }} />
            {it.expiry && <button aria-label={t("a11y.clear_date")} onClick={() => update(i, { expiry: null, expiry_estimated: false })} style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", background: "var(--surface-2)", border: "none", borderRadius: "50%", width: 26, height: 26, fontSize: 14, cursor: "pointer", color: "var(--muted)", fontWeight: 700 }}>×</button>}
          </div>
        </fieldset>
      ))}
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        <button onClick={onAdd} disabled={saving || count === 0} style={{ ...btnPrimary, flex: 1, opacity: count ? 1 : 0.5 }}>{t("scan.add_btn", { count })}</button>
        <button disabled={saving} onClick={() => setItems(null)} style={{ ...btnSecondary, flex: "0 0 auto" }}>{t("edit_modal.cancel_btn")}</button>
      </div>
    </Sheet>
  );
}
