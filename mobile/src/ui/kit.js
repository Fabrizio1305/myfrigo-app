// Styles communs de l'app embarquée, sur les couleurs du thème (ui/theme.css).
export const inp = {
  width: "100%",
  minWidth: 0,
  padding: "11px 12px",
  borderRadius: 10,
  border: "1.5px solid var(--border)",
  fontSize: 16,
  background: "var(--surface)",
  color: "var(--text)",
  boxSizing: "border-box",
  fontFamily: "inherit",
};

export const btnPrimary = {
  width: "100%",
  minWidth: 0,
  background: "var(--accent)",
  color: "var(--on-accent)",
  border: "none",
  borderRadius: 12,
  padding: "12px 16px",
  fontSize: 15,
  fontWeight: 800,
  cursor: "pointer",
};

export const btnSecondary = {
  minWidth: 0,
  background: "var(--surface-2)",
  color: "var(--text)",
  border: "1.5px solid var(--border)",
  borderRadius: 12,
  padding: "11px 16px",
  fontSize: 14,
  fontWeight: 700,
  cursor: "pointer",
};

export const card = {
  background: "var(--surface)",
  border: "1px solid var(--border)",
  borderRadius: 14,
  boxShadow: "var(--shadow)",
};

export const chip = (on) => ({
  background: on ? "var(--accent)" : "var(--surface)",
  color: on ? "var(--on-accent)" : "var(--text)",
  border: "1.5px solid " + (on ? "var(--accent)" : "var(--border)"),
  borderRadius: 999,
  padding: "6px 12px",
  fontSize: 13,
  fontWeight: 700,
  cursor: "pointer",
  whiteSpace: "nowrap",
  flexShrink: 0,
});

export const sectionTitle = { fontSize: 13, fontWeight: 800, color: "var(--muted)", textTransform: "uppercase", letterSpacing: 0.4, margin: "18px 4px 8px" };
export const hint = { fontSize: 13, color: "var(--muted)", lineHeight: 1.5 };
