// Favoris et recettes perso : portions ajustables (calcul local), vérification du stock par
// l'IA (avec clé), déstockage.
import { useTranslations } from "next-intl";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { splitRecipes, scaleRecipeText } from "@/app/[locale]/app/lib";
import CheckPanel from "./CheckPanel.jsx";
import { btnSecondary, card, chip, hint } from "./kit.js";

export default function FavoritesView({
  savedRecipes, locale, expandedFav, setExpandedFav, onDelete, onOpenOwn, hasKey,
  favServings, changeFavServings, checkResults, setCheckResults, checkLoading, onCheckStock,
  consumeSelection, setConsumeSelection, inventory, addToShopping, handleConsume,
}) {
  const t = useTranslations("app");
  const step = { background: "var(--surface-2)", color: "var(--text)", border: "1.5px solid var(--border)", borderRadius: 10, width: 34, height: 34, cursor: "pointer", fontWeight: 800 };
  return (
    <>
      <button onClick={onOpenOwn} style={{ ...btnSecondary, width: "100%", marginBottom: 12 }}>{t("own_recipe.add_btn")}</button>
      {savedRecipes.length === 0 ? (
        <div style={{ textAlign: "center", color: "var(--muted)", padding: "40px 20px" }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>⭐</div>
          <div style={{ fontWeight: 700 }}>{t("favorites.empty_title")}</div>
          <div style={{ ...hint, marginTop: 6 }}>{t("favorites.empty_sub")}</div>
        </div>
      ) : (
        savedRecipes.map((r) => {
          const open = expandedFav === r.id;
          const servings = favServings[r.id] || r.servings;
          const check = checkResults[r.id];
          const parts = splitRecipes(r.content);
          return (
            <div key={r.id} style={{ ...card, marginBottom: 10, overflow: "hidden" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <button onClick={() => setExpandedFav(open ? null : r.id)} aria-label={r.title} aria-expanded={open} style={{ flex: 1, minWidth: 0, background: "none", border: "none", textAlign: "left", padding: "12px 14px", cursor: "pointer", color: "var(--text)", font: "inherit" }}>
                  <span style={{ display: "block", fontWeight: 800, fontSize: 15 }}>{r.title}</span>
                  <span style={{ display: "block", fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{new Date(r.created_at).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" })}</span>
                </button>
                <button onClick={() => onDelete(r.id)} aria-label={t("delete_btn") + " " + r.title} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 16, padding: "12px", color: "var(--faint)" }}>🗑️</button>
              </div>
              {open && (
                <div style={{ padding: "0 14px 14px", borderTop: "1px solid var(--border)" }}>
                  {r.servings && (
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12, fontSize: 13, color: "var(--muted)" }}>
                      👥 {t("own_recipe.servings_short")}
                      <button onClick={() => changeFavServings(r.id, Math.max(1, servings - 1))} aria-label={t("a11y.decrease_servings")} style={step}>−</button>
                      <strong style={{ color: "var(--text)" }}>{servings}</strong>
                      <button onClick={() => changeFavServings(r.id, Math.min(20, servings + 1))} aria-label={t("a11y.increase_servings")} style={step}>+</button>
                      {servings !== r.servings && <span style={{ fontSize: 12 }}>{t("own_recipe.scaled_hint")}</span>}
                    </div>
                  )}
                  <div className="recipe" style={{ marginTop: 12 }}>
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{r.servings && servings !== r.servings ? scaleRecipeText(r.content, servings / r.servings, locale) : r.content}</ReactMarkdown>
                  </div>
                  {!hasKey ? (
                    <div style={{ ...hint, marginTop: 12, fontSize: 12, textAlign: "center" }}>{t("favorites.check_stock_locked")}</div>
                  ) : check ? (
                    <CheckPanel
                      ns="favorites"
                      title={t("favorites.ingredients_label")}
                      data={check}
                      inventory={inventory}
                      selection={consumeSelection[r.id] ?? new Set()}
                      setSelection={(fn) => setConsumeSelection((prev) => ({ ...prev, [r.id]: typeof fn === "function" ? fn(prev[r.id] ?? new Set()) : fn }))}
                      onAddMissing={addToShopping}
                      onConsume={(matched) => handleConsume(r.id, matched)}
                      onClose={() => setCheckResults((prev) => ({ ...prev, [r.id]: null }))}
                    />
                  ) : parts.length > 1 ? (
                    <div style={{ marginTop: 12 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>{t("recipes.which_recipe")}</div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {parts.map((p, i) => <button key={i} disabled={checkLoading[r.id]} onClick={() => onCheckStock(r, p.content)} style={chip(false)}>{p.title}</button>)}
                        <button disabled={checkLoading[r.id]} onClick={() => onCheckStock(r)} style={chip(false)}>{t("recipes.all_recipes")}</button>
                      </div>
                      {checkLoading[r.id] && <div style={{ ...hint, marginTop: 8 }}>{t("favorites.checking")}</div>}
                    </div>
                  ) : (
                    <button onClick={() => onCheckStock(r)} disabled={checkLoading[r.id]} style={{ ...btnSecondary, width: "100%", marginTop: 12 }}>
                      {checkLoading[r.id] ? t("favorites.checking") : t("favorites.check_stock_btn")}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })
      )}
    </>
  );
}
