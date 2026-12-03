// Inventaire, version téléphone (R1, 25/10) : la liste d'abord. Recherche et emplacements en
// haut, « À consommer en priorité » en tête, toucher un article pour le modifier, « Utilisé »
// à droite ; l'ajout passe par le bouton ＋ flottant. En mode sélection : « Tout
// sélectionner » (pratique pour faire le ménage d'un emplacement) et barre d'actions en bas.
import { useTranslations } from "next-intl";
import { daysUntil } from "@/lib/categories";
import ExpiryBadge from "@/app/[locale]/app/components/ExpiryBadge";
import { WASTE_VALUE_CHF_PER_ITEM } from "@/app/[locale]/app/lib";
import { inp, btnPrimary, card, chip, sectionTitle, hint } from "./kit.js";
import { aboveNav } from "./layout.js";

function Row({ item, cat, selectMode, isSelected, toggleSelect, startEdit, removeItem, t }) {
  const body = (
    <>
      {!selectMode && (
        <span style={{ fontSize: 20, background: cat.color + "22", borderRadius: 10, width: 40, height: 40, display: "grid", placeItems: "center", flexShrink: 0 }}>{cat.icon}</span>
      )}
      <span style={{ flex: 1, minWidth: 0, display: "block" }}>
        <span style={{ display: "block", fontWeight: 700, fontSize: 15, color: "var(--text)", overflowWrap: "anywhere" }}>
          {item.name}
          {item.quantity && <span style={{ fontWeight: 400, color: "var(--muted)", fontSize: 14 }}> · {item.quantity}</span>}
        </span>
        <span style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 4, marginTop: 2, fontSize: 12, color: "var(--muted)" }}>
          <span>{cat.label}</span>
          <ExpiryBadge date={item.expiry} estimated={item.expiry_estimated} />
        </span>
      </span>
    </>
  );
  return (
    <div
      onClick={() => selectMode && toggleSelect(item.id)}
      data-testid="inventory-row"
      style={{ ...card, padding: "10px 12px", marginBottom: 8, display: "flex", alignItems: "center", gap: 10, borderColor: isSelected ? "var(--accent)" : "var(--border)", background: isSelected ? "var(--accent-soft)" : "var(--surface)", cursor: selectMode ? "pointer" : "default" }}
    >
      {selectMode && (
        <input type="checkbox" aria-label={item.name} checked={isSelected} onChange={() => toggleSelect(item.id)} onClick={(e) => e.stopPropagation()} style={{ width: 20, height: 20, accentColor: "var(--accent)", flexShrink: 0 }} />
      )}
      {selectMode ? (
        body
      ) : (
        <button
          onClick={() => startEdit(item)}
          aria-label={t("edit_modal.title") + " " + item.name}
          style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10, background: "none", border: "none", padding: 0, margin: 0, textAlign: "left", cursor: "pointer", font: "inherit", color: "inherit" }}
        >
          {body}
        </button>
      )}
      {!selectMode && (
        <button
          onClick={() => removeItem(item)}
          style={{ background: "var(--ok-soft)", color: "var(--ok)", border: "none", cursor: "pointer", fontSize: 13, padding: "8px 10px", borderRadius: 10, fontWeight: 800, flexShrink: 0 }}
        >
          {t("used_btn")}
        </button>
      )}
    </div>
  );
}

export default function InventoryView({
  loaded, inventory, sorted, allCategories, unknownCategory,
  search, setSearch, filter, setFilter,
  monthStats, bilanCurrency, changeBilanCurrency, locale,
  selectMode, setSelectMode, selected, setSelected, toggleSelect, movePicking, setMovePicking, removeSelected, moveSelected,
  startEdit, removeItem, onAdd, addExampleItems,
  pushState, enablePush, dismissPush,
}) {
  const t = useTranslations("app");
  const tu = useTranslations("mobile.ui");
  const priority = sorted.filter((i) => {
    const d = daysUntil(i.expiry);
    return d !== null && d <= 3;
  });
  const rest = sorted.filter((i) => !priority.includes(i));
  const allVisibleSelected = sorted.length > 0 && sorted.every((i) => selected.has(i.id));
  const rowProps = { selectMode, toggleSelect, startEdit, removeItem, t };
  const catOf = (item) => allCategories[item.location] || unknownCategory;

  return (
    <>
      {pushState === "available" && (
        <div style={{ ...card, padding: "10px 12px", marginBottom: 12, display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 20 }}>🔔</span>
          <span style={{ flex: 1, fontSize: 13, color: "var(--text)", lineHeight: 1.4 }}>{t("push.offer")}</span>
          <button onClick={enablePush} style={{ ...btnPrimary, width: "auto", padding: "8px 12px", fontSize: 13 }}>{t("push.enable_btn")}</button>
          <button aria-label={t("a11y.close")} onClick={dismissPush} style={{ background: "none", border: "none", fontSize: 18, color: "var(--muted)", cursor: "pointer" }}>×</button>
        </div>
      )}

      {loaded && inventory.length === 0 ? (
        <div style={{ ...card, padding: 16 }}>
          <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 8 }}>{t("onboard.title")}</div>
          <div style={{ ...hint, marginBottom: 12 }}>{tu("empty_hint")}</div>
          <button onClick={addExampleItems} style={{ ...btnPrimary, background: "var(--surface-2)", color: "var(--text)", border: "1.5px solid var(--border)" }}>{t("onboard.examples_btn")}</button>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
            <input aria-label={t("search_placeholder")} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("search_placeholder")} style={{ ...inp, flex: 1 }} />
            <button
              aria-pressed={selectMode}
              onClick={() => { setSelectMode((v) => !v); setSelected(new Set()); setMovePicking(false); }}
              style={{ ...chip(selectMode), padding: "0 14px", borderRadius: 10 }}
            >
              {selectMode ? t("cancel_btn") : t("select_btn")}
            </button>
          </div>
          <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 4, marginBottom: 4, scrollbarWidth: "none" }}>
            {[["all", t("filter_all")], ...Object.entries(allCategories).map(([k, v]) => [k, v.icon + " " + v.label])].map(([k, l]) => (
              <button key={k} onClick={() => setFilter(k)} aria-pressed={filter === k} style={chip(filter === k)}>{l}</button>
            ))}
          </div>

          {monthStats && (monthStats.saved > 0 || monthStats.wasted > 0) && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--ok)", margin: "8px 4px 0" }} data-testid="month-stats">
              <span style={{ flex: 1 }}>
                🌱 {t("bilan.line", { saved: monthStats.saved, wasted: monthStats.wasted })}
                {bilanCurrency !== "none" && <> · {t("bilan.money", { amount: monthStats.saved * WASTE_VALUE_CHF_PER_ITEM, currency: bilanCurrency })}</>}
              </span>
              <select value={bilanCurrency} aria-label={t("bilan.currency_title")} onChange={(e) => changeBilanCurrency(e.target.value)} style={{ border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text)", borderRadius: 8, fontSize: 12, padding: "2px 4px" }}>
                <option value="CHF">CHF</option>
                <option value="EUR">EUR</option>
                <option value="none">{t("bilan.currency_none")}</option>
              </select>
            </div>
          )}

          {selectMode && sorted.length > 0 && (
            <button onClick={() => setSelected(allVisibleSelected ? new Set() : new Set(sorted.map((i) => i.id)))} style={{ ...chip(false), margin: "10px 0 0" }} data-testid="select-all">
              {allVisibleSelected ? tu("select_none") : tu("select_all")} ({sorted.length})
            </button>
          )}

          {sorted.length === 0 ? (
            <div style={{ textAlign: "center", color: "var(--muted)", padding: "40px 20px", fontSize: 14 }}>🔍 {t("empty_inventory").split("\n")[0]}</div>
          ) : (
            <>
              {priority.length > 0 && (
                <>
                  <div style={{ ...sectionTitle, color: "var(--warn)" }} data-testid="priority-title">{tu("priority")} ({priority.length})</div>
                  {priority.map((item) => <Row key={item.id} item={item} cat={catOf(item)} isSelected={selected.has(item.id)} {...rowProps} />)}
                </>
              )}
              {rest.length > 0 && (
                <>
                  {priority.length > 0 && <div style={sectionTitle}>{tu("rest")} ({rest.length})</div>}
                  {priority.length === 0 && <div style={{ height: 10 }} />}
                  {rest.map((item) => <Row key={item.id} item={item} cat={catOf(item)} isSelected={selected.has(item.id)} {...rowProps} />)}
                </>
              )}
            </>
          )}
        </>
      )}

      {!selectMode && (
        <button
          onClick={onAdd}
          aria-label={tu("add_fab")}
          data-testid="add-fab"
          style={{ position: "fixed", right: 18, bottom: aboveNav(16), zIndex: 60, width: 60, height: 60, borderRadius: 20, border: "none", background: "var(--accent)", color: "var(--on-accent)", fontSize: 32, fontWeight: 400, lineHeight: 1, boxShadow: "0 6px 20px rgba(234,88,12,0.4)", cursor: "pointer" }}
        >
          +
        </button>
      )}

      {selectMode && selected.size > 0 && (
        <div style={{ position: "fixed", bottom: "calc(16px + env(safe-area-inset-bottom, 0px))", left: 16, right: 16, zIndex: 100, background: "var(--header)", borderRadius: 16, padding: "12px 14px", boxShadow: "0 4px 24px rgba(0,0,0,0.35)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ color: "var(--header-text)", fontSize: 14, fontWeight: 700, flex: 1 }}>{t("selected_count", { count: selected.size })}</span>
            <button onClick={() => setMovePicking((v) => !v)} aria-expanded={movePicking} style={{ background: movePicking ? "var(--accent)" : "rgba(255,255,255,0.15)", color: "#fff", border: "none", borderRadius: 10, padding: "9px 14px", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>{t("move_btn")}</button>
            <button onClick={removeSelected} style={{ background: "#dc2626", color: "#fff", border: "none", borderRadius: 10, padding: "9px 14px", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>{t("delete_btn")}</button>
          </div>
          {movePicking && (
            <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
              {Object.entries(allCategories).map(([id, cat]) => (
                <button key={id} onClick={() => moveSelected(id)} style={{ background: "rgba(255,255,255,0.12)", color: "#fff", border: "1.5px solid rgba(255,255,255,0.2)", borderRadius: 10, padding: "8px 12px", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>{cat.icon} {cat.label}</button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
