// Résultat de « Vérifier mon stock » (favoris et recettes) : ingrédients trouvés à déstocker
// (présélection sûre), ambigus, manquants (→ courses), puis déstockage annulable.
import { useTranslations } from "next-intl";
import ExpiryBadge from "@/app/[locale]/app/components/ExpiryBadge";
import { computeConsumeAction } from "@/app/[locale]/app/lib";
import { btnPrimary, btnSecondary } from "./kit.js";

export default function CheckPanel({ ns, title, data, inventory, selection, setSelection, onAddMissing, onConsume, onClose }) {
  const t = useTranslations("app");
  return (
    <div style={{ marginTop: 12, background: "var(--surface-2)", borderRadius: 12, padding: "12px 14px" }} data-testid="check-panel">
      <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 8 }}>{title}</div>
      {data.matched.map((m) => {
        const checked = selection.has(m.inventoryId);
        const stockItem = inventory.find((i) => i.id === m.inventoryId);
        const action = computeConsumeAction(m, stockItem);
        return (
          <label key={m.inventoryId} style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "6px 0", cursor: "pointer" }}>
            <input type="checkbox" checked={checked} style={{ marginTop: 2, width: 18, height: 18, accentColor: "var(--accent)", flexShrink: 0 }} onChange={() => setSelection((prev) => { const next = new Set(prev); checked ? next.delete(m.inventoryId) : next.add(m.inventoryId); return next; })} />
            <span style={{ flex: 1 }}>
              <span style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 4 }}>
                <span style={{ fontSize: 14, fontWeight: 700, color: checked ? "var(--text)" : "var(--faint)", textDecoration: checked || action.type === "manual" ? "none" : "line-through" }}>{m.inventoryName}</span>
                {stockItem?.expiry && <ExpiryBadge date={stockItem.expiry} estimated={stockItem.expiry_estimated} />}
              </span>
              <span style={{ fontSize: 12, color: "var(--muted)", marginTop: 2, display: "flex", flexWrap: "wrap", gap: 8 }}>
                {m.quantity && <span>📋 {m.quantity}</span>}
                {stockItem?.quantity && <span>{t(`${ns}.stock_label`)} {stockItem.quantity}</span>}
                {checked && action.type === "reduce" && <span style={{ color: "var(--ok)", fontWeight: 700 }}>{t(`${ns}.remain`, { qty: action.newQty })}</span>}
                {checked && (action.type === "empty" || action.type === "manual") && <span style={{ color: "var(--accent-strong)", fontWeight: 700 }}>{t(`${ns}.deleted`)}</span>}
                {!checked && action.type === "manual" && <span>{t("recipes.manual_hint")}</span>}
              </span>
            </span>
          </label>
        );
      })}
      {(data.ambiguous ?? []).map((m, i) => (
        <div key={i} style={{ fontSize: 13, color: "var(--warn)", padding: "5px 0" }}>
          <strong>{m.name}{m.quantity ? ` (${m.quantity})` : ""}</strong>
          <div style={{ fontSize: 12, marginTop: 2 }}>{t("recipes.ambiguous_stock")}</div>
        </div>
      ))}
      {data.missing.map((m, i) => <div key={i} style={{ fontSize: 14, color: "var(--danger)", padding: "3px 0" }}>❌ {m.name}{m.quantity ? ` (${m.quantity})` : ""}</div>)}
      {data.missing.length > 0 && (
        <button onClick={() => onAddMissing(data.missing.map((m) => ({ name: m.name, quantity: m.quantity, source: "recette" })))} style={{ ...btnSecondary, width: "100%", marginTop: 8 }}>
          {t("shopping.add_missing_btn", { count: data.missing.length })}
        </button>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        {selection.size > 0 && (
          <button onClick={() => onConsume(data.matched.filter((m) => selection.has(m.inventoryId)))} style={{ ...btnPrimary, flex: 1 }}>
            {t(`${ns}.destock_btn`, { count: selection.size })}
          </button>
        )}
        <button aria-label={t("a11y.close_check")} onClick={onClose} style={{ ...btnSecondary, flex: "0 0 auto" }}>↩</button>
      </div>
    </div>
  );
}
