// Champs d'un article (ajout à la main, modification) : nom avec suggestions tirées de la
// mémoire, quantité, emplacement, date de péremption (effaçable). Une date proposée par la
// mémoire ou l'IA est marquée « estimée » tant qu'on ne la touche pas.
import { useTranslations } from "next-intl";
import { inp } from "./kit.js";

export default function ItemForm({ value, onChange, allCategories, suggestions = [], onNameCommit, disabled, autoFocus, idPrefix = "item" }) {
  const t = useTranslations("app");
  const set = (patch) => onChange({ ...value, ...patch });
  const listId = `${idPrefix}-names`;
  return (
    <fieldset disabled={disabled} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: "grid", gap: 8 }}>
      <input
        aria-label={t("manual.name_placeholder")}
        placeholder={t("manual.name_placeholder")}
        value={value.name}
        list={listId}
        autoFocus={autoFocus}
        autoCapitalize="sentences"
        onChange={(e) => set({ name: e.target.value })}
        onBlur={() => onNameCommit?.(value.name)}
        style={inp}
      />
      <datalist id={listId}>{suggestions.slice(0, 300).map((n) => <option key={n} value={n} />)}</datalist>
      <div style={{ display: "flex", gap: 8 }}>
        <input aria-label={t("manual.qty_placeholder")} placeholder={t("manual.qty_placeholder")} value={value.quantity} onChange={(e) => set({ quantity: e.target.value })} style={{ ...inp, flex: 1 }} />
        <select aria-label={t("pick_dest")} value={value.location} onChange={(e) => set({ location: e.target.value })} style={{ ...inp, flex: 1 }}>
          {Object.entries(allCategories).map(([k, v]) => <option key={k} value={k}>{v.icon} {v.label}</option>)}
        </select>
      </div>
      <div style={{ position: "relative" }}>
        <input
          type="date"
          aria-label={t("manual.expiry_hint")}
          value={value.expiry || ""}
          onChange={(e) => set({ expiry: e.target.value || null, expiry_estimated: false })}
          title={value.expiry_estimated ? t("expiry.estimated_title") : undefined}
          style={{ ...inp, paddingRight: value.expiry ? 40 : 12, color: value.expiry ? "var(--text)" : "var(--faint)", ...(value.expiry_estimated ? { background: "var(--accent-soft)", borderColor: "var(--accent-border)" } : {}) }}
        />
        {value.expiry && (
          <button type="button" aria-label={t("a11y.clear_date")} onClick={() => set({ expiry: null, expiry_estimated: false })} style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", background: "var(--surface-2)", border: "none", borderRadius: "50%", width: 26, height: 26, fontSize: 14, cursor: "pointer", color: "var(--muted)", fontWeight: 700 }}>×</button>
        )}
      </div>
    </fieldset>
  );
}
