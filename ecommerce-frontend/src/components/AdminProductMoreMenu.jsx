import { Children, cloneElement, isValidElement, useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

export default function AdminProductMoreMenu({ open, onToggle, onClose, label, children }) {
  const trigger = useRef(null);
  const menu = useRef(null);
  const id = useId();
  const focusEdge = useRef("first");

  useLayoutEffect(() => {
    if (!open || !menu.current || !trigger.current) return;
    const panel = menu.current;
    const anchor = trigger.current.getBoundingClientRect();
    const width = panel.getBoundingClientRect().width;
    const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
    const viewportHeight = window.innerHeight;
    const below = viewportHeight - anchor.bottom - 12;
    const above = anchor.top - 12;
    const upward = below < panel.scrollHeight && above > below;
    panel.style.maxHeight = `${Math.max(0, upward ? above : below)}px`;
    panel.style.left = `${Math.max(8, Math.min(anchor.right - width, viewportWidth - width - 8))}px`;
    panel.style.top = `${Math.max(8, upward ? anchor.top - panel.getBoundingClientRect().height - 4 : anchor.bottom + 4)}px`;
    const items = panel.querySelectorAll('[role="menuitem"]:not(:disabled)');
    items[focusEdge.current === "last" ? items.length - 1 : 0]?.focus();
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const outside = event => {
      if (!menu.current?.contains(event.target) && !trigger.current?.contains(event.target)) onClose();
    };
    const moved = event => {
      if (!(event.target instanceof Node) || !menu.current?.contains(event.target)) onClose();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    window.addEventListener("resize", moved);
    window.addEventListener("scroll", moved, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      window.removeEventListener("resize", moved);
      window.removeEventListener("scroll", moved, true);
    };
  }, [open, onClose]);

  const dismiss = () => { onClose(); trigger.current?.focus(); };
  const keyboard = event => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); dismiss(); return; }
    if (event.key === "Tab") { dismiss(); return; }
    const items = [...menu.current.querySelectorAll('[role="menuitem"]:not(:disabled)')];
    const current = items.indexOf(document.activeElement);
    const next = event.key === "ArrowDown" ? (current + 1) % items.length
      : event.key === "ArrowUp" ? (current - 1 + items.length) % items.length
        : event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : null;
    if (next !== null) { event.preventDefault(); items[next]?.focus(); }
  };

  return <>
    <button ref={trigger} type="button" className="btn btn-outline-secondary btn-sm admin-product-more-trigger"
      aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => { focusEdge.current = "first"; onToggle(); }}
      onKeyDown={event => {
        if (["ArrowDown", "ArrowUp"].includes(event.key)) {
          event.preventDefault(); focusEdge.current = event.key === "ArrowUp" ? "last" : "first";
          if (!open) onToggle();
        }
      }}>
      <i className="bi bi-three-dots" aria-hidden="true" />{label}
    </button>
    {open && createPortal(<div ref={menu} id={id} role="menu" aria-label={label}
      className="admin-product-more-menu" onKeyDown={keyboard}
      onClick={event => { if (event.target.closest('[role="menuitem"]:not(:disabled)')) dismiss(); }}>
      {Children.map(children, child => isValidElement(child) && child.type === "button"
        ? cloneElement(child, { role: "menuitem", tabIndex: -1 }) : child)}
    </div>, document.body)}
  </>;
}
