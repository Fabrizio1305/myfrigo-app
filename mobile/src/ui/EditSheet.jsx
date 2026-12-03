// Modification d'un article (toucher la ligne dans l'inventaire).
import { useTranslations } from "next-intl";
import Sheet from "./Sheet.jsx";
import ItemForm from "./ItemForm.jsx";
import { btnPrimary, btnSecondary } from "./kit.js";

export default function EditSheet({ item, draft, setDraft, onSave, onCancel, saving, allCategories, suggestions }) {
  const t = useTranslations("app");
  return (
    <Sheet title={`${t("edit_modal.title")} ${item.name}`} onClose={onCancel} busy={saving} testId="edit-sheet">
      <ItemForm value={draft} onChange={setDraft} allCategories={allCategories} suggestions={suggestions} disabled={saving} idPrefix="edit" />
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        <button disabled={saving || !draft.name.trim()} onClick={onSave} style={{ ...btnPrimary, flex: 1 }}>{t("edit_modal.update_btn")}</button>
        <button disabled={saving} onClick={onCancel} style={{ ...btnSecondary, flex: "0 0 auto" }}>{t("edit_modal.cancel_btn")}</button>
      </div>
    </Sheet>
  );
}
