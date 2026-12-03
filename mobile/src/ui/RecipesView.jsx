// Recettes, version téléphone (R3, 25/10) : le bouton d'abord, deux choix rapides, le reste
// replié dans « Affiner » (personnes, moments, cuisines gardées d'une fois sur l'autre, envie,
// batch, boisson) avec un résumé des options actives. Résultat : copier, sauvegarder,
// vérifier le stock et déstocker.
import { useState } from "react";
import { useTranslations } from "next-intl";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CUISINES } from "@/lib/cuisines";
import { MOMENTS } from "@/lib/moments";
import { splitRecipes } from "@/app/[locale]/app/lib";
import CheckPanel from "./CheckPanel.jsx";
import { inp, btnPrimary, btnSecondary, card, chip, hint } from "./kit.js";

export default function RecipesView({
  inventory, persons, setPersons, selectedMoments, toggleMoment, selectedCuisines, toggleCuisine, wish, setWish,
  singleRecipe, setSingleRecipe, batchCooking, setBatchCooking, drinkPairing, setDrinkPairing, strictStock, setStrictStock,
  getRecipes, aiLoading, recipes, showToast, locale,
  saveMode, setSaveMode, saveTitle, setSaveTitle, savePart, setSavePart, handleSaveRecipe,
  inlineCheck, setInlineCheck, inlineCheckLoading, handleInlineCheck, inlineConsumeSelection, setInlineConsumeSelection,
  addToShopping, handleConsume,
}) {
  const t = useTranslations("app");
  const tu = useTranslations("mobile.ui");
  const tmo = useTranslations("moments");
  const tc = useTranslations("cuisines");
  const [refine, setRefine] = useState(false);
  const step = { background: "var(--surface-2)", color: "var(--text)", border: "1.5px solid var(--border)", borderRadius: 10, width: 36, height: 36, cursor: "pointer", fontWeight: 800, fontSize: 18 };
  const label = { fontSize: 12, fontWeight: 800, color: "var(--muted)", margin: "12px 0 6px" };

  const active = [
    ...selectedMoments.map((m) => tmo(m)),
    tu("recipes_persons", { count: persons }),
    ...selectedCuisines.map((c) => tc(c)),
    ...(batchCooking ? [t("recipes.batch")] : []),
    ...(drinkPairing ? [t("recipes.drink")] : []),
    ...(wish.trim() ? [`« ${wish.trim().slice(0, 30)}${wish.trim().length > 30 ? "…" : ""} »`] : []),
  ];

  if (inventory.length === 0) return <div style={{ ...hint, textAlign: "center", padding: "30px 10px" }}>{t("recipes.no_ingredients")}</div>;

  const parts = splitRecipes(recipes);

  return (
    <>
      <div style={{ ...card, padding: 14 }}>
        <button onClick={getRecipes} disabled={aiLoading} style={{ ...btnPrimary, fontSize: 17, padding: "15px 16px", opacity: aiLoading ? 0.6 : 1 }}>
          {aiLoading ? t("recipes.generating") : wish.trim() ? t("recipes.gen_btn_wish") : t("recipes.gen_btn")}
        </button>
        <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
          <button onClick={() => setSingleRecipe((v) => !v)} aria-pressed={singleRecipe} style={chip(singleRecipe)}>{singleRecipe ? t("recipes.single_recipe_on") : t("recipes.single_recipe")}</button>
          <button onClick={() => setStrictStock((v) => !v)} aria-pressed={strictStock} style={chip(strictStock)}>{strictStock ? t("recipes.strict_on") : t("recipes.strict")}</button>
          <button onClick={() => setRefine((v) => !v)} aria-expanded={refine} style={{ ...chip(false), marginLeft: "auto" }} data-testid="recipes-refine">{refine ? tu("recipes_refine_hide") : tu("recipes_refine")}</button>
        </div>
        {!refine && <div style={{ ...hint, fontSize: 12, marginTop: 8 }} data-testid="recipes-active">{tu("recipes_active", { list: active.join(" · ") })}</div>}
        {refine && (
          <div data-testid="recipes-options">
            <div style={label}>{t("recipes.persons_label")}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <button onClick={() => setPersons(Math.max(1, persons - 1))} aria-label="−" style={step}>−</button>
              <strong style={{ fontSize: 17, minWidth: 20, textAlign: "center" }}>{persons}</strong>
              <button onClick={() => setPersons(Math.min(20, persons + 1))} aria-label="+" style={step}>+</button>
            </div>
            <div style={label}>{t("recipes.moment_label")}</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {MOMENTS.map((m) => <button key={m.id} onClick={() => toggleMoment(m.id)} aria-pressed={selectedMoments.includes(m.id)} style={chip(selectedMoments.includes(m.id))}>{m.icon} {tmo(m.id)}</button>)}
            </div>
            <div style={label}>{t("recipes.cuisines_label")}</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {CUISINES.map((c) => <button key={c.id} onClick={() => toggleCuisine(c.id)} aria-pressed={selectedCuisines.includes(c.id)} style={chip(selectedCuisines.includes(c.id))}>{c.flag} {tc(c.id)}</button>)}
            </div>
            <div style={label}>{t("recipes.wish_label")}</div>
            <textarea aria-label={t("recipes.wish_label")} value={wish} onChange={(e) => setWish(e.target.value)} placeholder={t("recipes.wish_placeholder")} rows={2} style={{ ...inp, resize: "none" }} />
            <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
              <button onClick={() => setBatchCooking((v) => !v)} aria-pressed={batchCooking} style={chip(batchCooking)}>{batchCooking ? t("recipes.batch_on") : t("recipes.batch")}</button>
              <button onClick={() => setDrinkPairing((v) => !v)} aria-pressed={drinkPairing} style={chip(drinkPairing)}>{drinkPairing ? t("recipes.drink_on") : t("recipes.drink")}</button>
            </div>
          </div>
        )}
      </div>

      {recipes && (
        <div style={{ ...card, padding: 14, marginTop: 12 }}>
          <div className="recipe"><ReactMarkdown remarkPlugins={[remarkGfm]}>{recipes}</ReactMarkdown></div>
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <button onClick={() => { navigator.clipboard?.writeText(recipes); showToast(t("toasts.copied")); }} style={{ ...btnSecondary, flex: 1 }}>{t("recipes.copy_btn")}</button>
            <button onClick={() => { setSaveTitle(t("recipes.save_default_title", { date: new Date().toLocaleDateString(locale) })); setSaveMode(true); }} style={{ ...btnSecondary, flex: 1 }}>{t("recipes.save_btn")}</button>
          </div>
          {saveMode && (
            <>
              {parts.length > 1 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                  {parts.map((p, i) => <button key={i} onClick={() => { setSavePart(i); setSaveTitle(p.title); }} aria-pressed={savePart === i} style={chip(savePart === i)}>{p.title}</button>)}
                  <button onClick={() => { setSavePart(null); setSaveTitle(t("recipes.save_default_title", { date: new Date().toLocaleDateString(locale) })); }} aria-pressed={savePart === null} style={chip(savePart === null)}>{t("recipes.all_recipes")}</button>
                </div>
              )}
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <input aria-label={t("recipes.save_title_placeholder")} value={saveTitle} onChange={(e) => setSaveTitle(e.target.value)} placeholder={t("recipes.save_title_placeholder")} style={{ ...inp, flex: 1 }} onKeyDown={(e) => e.key === "Enter" && handleSaveRecipe()} autoFocus />
                <button aria-label={t("recipes.save_btn")} onClick={handleSaveRecipe} style={{ ...btnPrimary, width: 48, flex: "0 0 auto", padding: 0 }}>✓</button>
                <button aria-label={t("cancel_btn")} onClick={() => { setSaveMode(false); setSavePart(null); }} style={{ ...btnSecondary, flex: "0 0 auto" }}>✕</button>
              </div>
            </>
          )}
          {inlineCheck ? (
            <CheckPanel
              ns="recipes"
              title={t("recipes.ingredients_label", { recipes: singleRecipe ? "" : t("recipes.ingredients_all") })}
              data={inlineCheck}
              inventory={inventory}
              selection={inlineConsumeSelection}
              setSelection={setInlineConsumeSelection}
              onAddMissing={addToShopping}
              onConsume={(matched) => { if (handleConsume(null, matched) !== false) setInlineCheck(null); }}
              onClose={() => setInlineCheck(null)}
            />
          ) : parts.length > 1 ? (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>{t("recipes.which_recipe")}</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {parts.map((p, i) => <button key={i} disabled={inlineCheckLoading} onClick={() => handleInlineCheck(p.content)} style={chip(false)}>{p.title}</button>)}
                <button disabled={inlineCheckLoading} onClick={() => handleInlineCheck(recipes)} style={chip(false)}>{t("recipes.all_recipes")}</button>
              </div>
              {inlineCheckLoading && <div style={{ ...hint, marginTop: 8 }}>{t("recipes.checking")}</div>}
            </div>
          ) : (
            <button onClick={() => handleInlineCheck(recipes)} disabled={inlineCheckLoading} style={{ ...btnSecondary, width: "100%", marginTop: 8 }}>
              {inlineCheckLoading ? t("recipes.checking") : t("recipes.check_stock_btn")}
            </button>
          )}
        </div>
      )}
    </>
  );
}
