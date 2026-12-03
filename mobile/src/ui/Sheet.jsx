// Feuille du bas (dialogue) aux couleurs du thème. La gestion du dialogue (focus, retour,
// clavier qui réduit la fenêtre) reste celle du composant Modal du site.
import Modal from "@/app/[locale]/app/components/Modal";

export default function Sheet({ label, title, onClose, busy = false, children, testId }) {
  return (
    <Modal label={label || title} onClose={onClose} busy={busy}>
      <div
        data-testid={testId}
        onClick={(e) => e.stopPropagation()}
        style={{ background: "var(--surface)", color: "var(--text)", borderRadius: "20px 20px 0 0", padding: "12px 16px 28px", width: "100%", maxWidth: 560, boxSizing: "border-box", maxHeight: "88vh", overflowY: "auto", boxShadow: "var(--sheet-shadow)" }}
      >
        <div style={{ width: 40, height: 4, background: "var(--border)", borderRadius: 99, margin: "0 auto 14px" }} />
        {title && <div style={{ fontWeight: 800, fontSize: 17, marginBottom: 12 }}>{title}</div>}
        {children}
      </div>
    </Modal>
  );
}
