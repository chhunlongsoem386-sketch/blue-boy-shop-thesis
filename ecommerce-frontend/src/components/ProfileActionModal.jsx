import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import './profile-action-modal.css';

export default function ProfileActionModal({ title, closeLabel, onClose, busy = false, returnFocus, wide = false, portalContainer, children }) {
  const dialog = useRef(null), titleId = useId(), backdropStart = useRef(false);
  const focusTarget = useRef(returnFocus);
  useEffect(() => {
    const element = dialog.current, previousFocus = document.activeElement, restoreFocus = focusTarget.current;
    const body = document.body, root = document.documentElement;
    const x = window.scrollX, y = window.scrollY;
    const properties = ['position', 'top', 'left', 'width', 'paddingRight', 'overflow'];
    const original = Object.fromEntries(properties.map(key => [key, body.style[key]]));
    const overflow = root.style.overflow;
    const gutter = window.innerWidth - root.clientWidth;
    body.style.paddingRight = `${parseFloat(getComputedStyle(body).paddingRight) + gutter}px`;
    Object.assign(body.style, { position: 'fixed', top: `${-y}px`, left: `${-x}px`, width: '100%', overflow: 'hidden' });
    root.style.overflow = 'hidden';
    element.showModal();
    (element.querySelector('input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [data-modal-initial]') || element.querySelector('button'))?.focus();
    return () => {
      element.close();
      Object.assign(body.style, original); root.style.overflow = overflow;
      const behavior = root.style.scrollBehavior; root.style.scrollBehavior = 'auto'; window.scrollTo(x, y); root.style.scrollBehavior = behavior;
      requestAnimationFrame(() => {
        const target = restoreFocus?.() || previousFocus;
        if (target?.isConnected) target.focus({ preventScroll: true });
        const behavior = root.style.scrollBehavior; root.style.scrollBehavior = 'auto'; window.scrollTo(x, y); root.style.scrollBehavior = behavior;
      });
    };
  }, []);
  const outside = event => {
    const box = dialog.current.getBoundingClientRect();
    return event.target === dialog.current && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom);
  };
  return createPortal(<dialog ref={dialog} className={`my-profile profile-action-modal${wide ? ' profile-action-modal-wide' : ''}`} aria-modal="true" aria-labelledby={titleId}
    onKeyDown={event => {
      if (event.key !== 'Tab') return;
      const items = [...dialog.current.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]')].filter(item => item.getClientRects().length);
      const first = items[0], last = items.at(-1);
      if (!first) { event.preventDefault(); return; }
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
    onPointerDown={event => { backdropStart.current = outside(event); }}
    onClick={event => { if (backdropStart.current && outside(event) && !busy) onClose(); backdropStart.current = false; }}>
    <header className="profile-action-header"><h2 id={titleId}>{title}</h2><button type="button" disabled={busy} aria-label={closeLabel} title={closeLabel} onClick={onClose}><i className="bi bi-x-lg" aria-hidden="true" /></button></header>
    <div className="profile-action-body">{children}</div>
  </dialog>, portalContainer?.current || portalContainer || document.body);
}
