import { useEffect, useRef } from "react";

const modalStacks = new WeakMap();

export default function Modal({ children, label, onClose, busy = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    const doc = dialog.ownerDocument;
    const previous = doc.activeElement;
    const viewport = doc.defaultView?.visualViewport;
    let stack = modalStacks.get(doc);
    if (!stack) {
      stack = { dialogs: [], overflow: doc.body.style.overflow, opener: previous };
      modalStacks.set(doc, stack);
      doc.body.style.overflow = "hidden";
    }
    stack.dialogs.push(dialog);
    // Keyboard resizing does not always resize the layout viewport (notably iOS).
    const resize = () => {
      if (!viewport || viewport.scale !== 1) return;
      dialog.style.setProperty("--modal-height", `${viewport.height}px`);
      dialog.style.setProperty("--modal-top", `${viewport.offsetTop}px`);
    };
    resize();
    viewport?.addEventListener("resize", resize);
    viewport?.addEventListener("scroll", resize);
    dialog.showModal();
    return () => {
      viewport?.removeEventListener("resize", resize);
      viewport?.removeEventListener("scroll", resize);
      const active = doc.activeElement;
      const wasTop = stack.dialogs.at(-1) === dialog;
      stack.dialogs.splice(stack.dialogs.indexOf(dialog), 1);
      dialog.close();
      const top = stack.dialogs.at(-1);
      if (!top) {
        doc.body.style.overflow = stack.overflow;
        modalStacks.delete(doc);
        if (stack.opener?.isConnected) stack.opener.focus?.({ preventScroll: true });
      } else if (wasTop || !top.contains(doc.activeElement)) {
        const target = top.contains(previous) ? previous : top.contains(active) ? active
          : top.querySelector('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]') || top;
        target.focus({ preventScroll: true });
      }
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="app-modal"
      aria-label={label}
      aria-busy={busy}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const controls = [...event.currentTarget.querySelectorAll('button, input, select, textarea, a[href], [tabindex]')]
          .filter((el) => !el.matches(":disabled") && el.tabIndex >= 0 && el.getClientRects().length);
        const first = controls[0];
        const last = controls.at(-1);
        if (!first) { event.preventDefault(); return; }
        if (event.shiftKey && (document.activeElement === first || document.activeElement === event.currentTarget)) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault(); first.focus();
        }
      }}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}
    >
      {children}
    </dialog>
  );
}
