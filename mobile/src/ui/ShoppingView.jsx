// Liste de courses, version téléphone : ajout sur une ligne, cases à cocher, « Acheté ! » vers
// le stock (avec l'emplacement et la durée habituels de chaque article, data/memory.js).
import { useTranslations } from "next-intl";
import { inp, btnPrimary, card, hint } from "./kit.js";

export default function ShoppingView({ sname, setSname, sqty, setSqty, onAdd, shopping, onToggle, onRemove, onTransfer }) {
  const t = useTranslations("app");
  const tu = useTranslations("mobile.ui");
  const checked = shopping.filter((s) => s.checked).length;
  return (
    <>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <input aria-label={t("shopping.name_placeholder")} value={sname} onChange={(e) => setSname(e.target.value)} placeholder={t("shopping.name_placeholder")} style={{ ...inp, flex: 2 }} onKeyDown={(e) => e.key === "Enter" && onAdd()} />
        <input aria-label={t("manual.qty_placeholder")} value={sqty} onChange={(e) => setSqty(e.target.value)} placeholder={tu("qty_short")} style={{ ...inp, flex: 1 }} onKeyDown={(e) => e.key === "Enter" && onAdd()} />
        <button onClick={onAdd} aria-label={t("shopping.add_btn")} style={{ ...btnPrimary, width: 48, flex: "0 0 auto", padding: 0, fontSize: 24 }}>+</button>
      </div>
      {shopping.length === 0 ? (
        <div style={{ textAlign: "center", color: "var(--muted)", padding: "40px 20px", fontSize: 14 }}>
          <div style={{ fontSize: 40, marginBottom: 8 }}>🛒</div>
          {t("shopping.empty").split("\n").map((line, i) => <div key={i} style={i ? hint : undefined}>{line}</div>)}
        </div>
      ) : (
        <>
          {shopping.map((s) => (
            <div key={s.id} style={{ ...card, padding: "4px 6px 4px 12px", marginBottom: 8, display: "flex", alignItems: "center", gap: 10, opacity: s.checked ? 0.6 : 1 }}>
              <label style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10, padding: "8px 0", cursor: "pointer" }}>
                <input type="checkbox" aria-label={s.name} checked={s.checked} onChange={() => onToggle(s)} style={{ width: 22, height: 22, accentColor: "var(--accent)", flexShrink: 0 }} />
                <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere", fontSize: 15 }}>
                  <span style={{ fontWeight: 700, textDecoration: s.checked ? "line-through" : "none" }}>{s.name}</span>
                  {s.quantity && <span style={{ color: "var(--muted)" }}> · {s.quantity}</span>}
                  {s.source !== "manual" && (
                    <span style={{ marginLeft: 8, fontSize: 10, fontWeight: 800, color: "var(--accent-strong)", background: "var(--accent-soft)", borderRadius: 999, padding: "2px 8px", verticalAlign: "middle" }}>
                      {s.source === "fini" ? t("shopping.source_fini") : t("shopping.source_recette")}
                    </span>
                  )}
                </span>
              </label>
              <button onClick={() => onRemove(s.id)} aria-label={t("delete_btn") + " " + s.name} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 16, padding: "10px", color: "var(--faint)" }}>✕</button>
            </div>
          ))}
          {checked > 0 && <button onClick={onTransfer} style={{ ...btnPrimary, marginTop: 8 }}>{t("shopping.transfer_btn", { count: checked })}</button>}
        </>
      )}
    </>
  );
}
