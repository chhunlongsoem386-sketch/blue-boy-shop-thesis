import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

export default function VerifiedEmailIndicator({ label }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const root = useRef(null), tip = useRef(null), touch = useRef(false);
  const id = useId();
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const anchor = root.current.getBoundingClientRect();
      const box = tip.current.getBoundingClientRect();
      setPosition({ left: Math.max(12, Math.min(anchor.left + anchor.width / 2 - box.width / 2, window.innerWidth - box.width - 12)), top: anchor.bottom + box.height + 8 < window.innerHeight ? anchor.bottom + 6 : Math.max(12, anchor.top - box.height - 6) });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open, label]);
  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    const escape = event => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  return <span ref={root} className="summary-email-indicator" onPointerEnter={event => { if (event.pointerType === 'mouse') setOpen(true); }} onPointerLeave={event => { if (event.pointerType === 'mouse') setOpen(false); }}>
    <button type="button" aria-label={label} aria-describedby={open ? id : undefined} aria-expanded={open}
      onPointerDown={event => { touch.current = event.pointerType !== 'mouse'; }}
      onFocus={() => { if (!touch.current) setOpen(true); }} onBlur={() => { touch.current = false; setOpen(false); }} onClick={() => setOpen(value => !value)}>
      <i className="bi bi-check-circle-fill" aria-hidden="true" />
    </button>
    {open && <span ref={tip} id={id} role="tooltip" className="summary-email-tooltip" style={position}>{label}</span>}
  </span>;
}
