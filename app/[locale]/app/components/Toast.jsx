import { useEffect, useEffectEvent, useLayoutEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createPortal } from "react-dom";

export default function Toast({ msg, onDone, onUndo, duration = 2200, bottom = 24 }) {
  const t = useTranslations("app");
  const [host, setHost] = useState(null);
  useLayoutEffect(() => {
    const node = document.createElement("span");
    const syncHost = () => {
      // Native dialogs focus the top modal, which need not be last in DOM order.
      const dialogs = [...document.querySelectorAll("dialog:modal")];
      const target = dialogs.findLast(dialog => dialog.contains(document.activeElement))
        || dialogs.at(-1) || document.body;
      if (node.parentNode !== target) target.appendChild(node);
    };
    // Select after commit: a dialog present during render may already be removed.
    syncHost();
    setHost(node);
    const observer = new MutationObserver(syncHost);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open"] });
    return () => { observer.disconnect(); node.remove(); };
  }, []);
  const finish = useEffectEvent(() => onDone?.());
  useEffect(() => {
    if (duration == null) return;
    const timer = setTimeout(finish, duration);
    return () => clearTimeout(timer);
  }, [msg, duration]);
  const content = (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: "fixed",
        bottom,
        left: "50%",
        transform: "translateX(-50%)",
        background: "#1a1a2e",
        color: "#fff",
        borderRadius: 12,
        padding: "10px 20px",
        fontSize: 13,
        fontWeight: 600,
        boxShadow: "0 4px 20px rgba(0,0,0,0.25)",
        zIndex: 999,
        display: "flex",
        alignItems: "center",
        gap: 12,
        width: "max-content",
        maxWidth: "calc(100vw - 32px)",
        boxSizing: "border-box",
        overflowWrap: "anywhere",
      }}
    >
      <span>{msg}</span>
      {onUndo && (
        <button onClick={onUndo} style={{ flexShrink: 0, background: "rgba(255,255,255,0.2)", border: "none", borderRadius: 6, color: "#fff", padding: "4px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
          {t("toasts.undo_btn")}
        </button>
      )}
    </div>
  );
  return host ? createPortal(content, host) : null;
}
