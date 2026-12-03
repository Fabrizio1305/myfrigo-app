// Onglets en bas, comme une app Android : icône + libellé, pastille sur Courses.
import { NAV_HEIGHT } from "./layout.js";

export default function BottomNav({ tabs, tab, setTab, badges = {} }) {
  return (
    <nav style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 50, display: "flex", background: "var(--surface)", borderTop: "1px solid var(--border)", boxShadow: "0 -2px 12px rgba(0,0,0,0.08)", paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
      {tabs.map(([k, label]) => {
        const [icon, ...words] = label.split(" ");
        const text = words.join(" ");
        const active = tab === k;
        const badge = badges[k] || null;
        return (
          <button
            key={k}
            onClick={() => setTab(k)}
            aria-pressed={active}
            aria-label={badge ? `${text} (${badge})` : text}
            data-testid={`tab-${k}`}
            style={{ flex: 1, height: NAV_HEIGHT, background: "none", border: "none", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 3, color: active ? "var(--accent-strong)" : "var(--muted)", fontSize: 11, fontWeight: active ? 800 : 600, position: "relative", cursor: "pointer", minWidth: 0 }}
          >
            <span style={{ fontSize: 22, lineHeight: 1, opacity: active ? 1 : 0.65 }}>{icon}</span>
            <span style={{ maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{text}</span>
            {badge && (
              <span data-testid={`${k}-badge`} style={{ position: "absolute", top: 7, left: "calc(50% + 6px)", background: "var(--accent)", color: "var(--on-accent)", borderRadius: 999, fontSize: 10, fontWeight: 800, minWidth: 18, height: 18, padding: "0 5px", display: "grid", placeItems: "center", boxSizing: "border-box" }}>{badge}</span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
