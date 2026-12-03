// Recette perso (texte libre) avec nombre de personnes.
import { useTranslations } from "next-intl";
import Sheet from "./Sheet.jsx";
import { inp, btnPrimary, btnSecondary } from "./kit.js";

export default function OwnRecipeSheet({ title, setTitle, content, setContent, servings, setServings, saving, onSave, onClose }) {
  const t = useTranslations("app");
  const step = { background: "var(--surface-2)", color: "var(--text)", border: "1.5px solid var(--border)", borderRadius: 10, width: 36, height: 36, cursor: "pointer", fontWeight: 800, fontSize: 18 };
  return (
    <Sheet title={t("own_recipe.modal_title")} onClose={onClose} busy={saving} testId="own-recipe-sheet">
      <div style={{ display: "grid", gap: 8 }}>
        <input disabled={saving} aria-label={t("own_recipe.title_ph")} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("own_recipe.title_ph")} style={inp} />
        <textarea disabled={saving} aria-label={t("own_recipe.content_ph")} value={content} onChange={(e) => setContent(e.target.value)} placeholder={t("own_recipe.content_ph")} rows={9} style={{ ...inp, resize: "vertical" }} />
        <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 14 }}>
          {t("own_recipe.servings_label")}
          <button disabled={saving} onClick={() => setServings((v) => Math.max(1, v - 1))} aria-label={t("a11y.decrease_servings")} style={step}>−</button>
          <strong>{servings}</strong>
          <button disabled={saving} onClick={() => setServings((v) => Math.min(20, v + 1))} aria-label={t("a11y.increase_servings")} style={step}>+</button>
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
          <button onClick={onSave} disabled={!content.trim() || saving} style={{ ...btnPrimary, flex: 1, opacity: content.trim() && !saving ? 1 : 0.5 }}>{saving ? t("own_recipe.saving") : t("own_recipe.save")}</button>
          <button disabled={saving} onClick={onClose} style={{ ...btnSecondary, flex: "0 0 auto" }}>{t("edit_modal.cancel_btn")}</button>
        </div>
      </div>
    </Sheet>
  );
}
