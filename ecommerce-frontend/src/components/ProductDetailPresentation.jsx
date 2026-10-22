import { useEffect, useState } from 'react';

export function ProductDetailDisclosure({ title, children }) {
  const [open, setOpen] = useState(() => window.innerWidth >= 768);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)');
    const change = () => setOpen(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  return <details className="product-detail-disclosure" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{title}<i className="bi bi-chevron-down" aria-hidden="true" /></summary>
    <div>{children}</div>
  </details>;
}

export function ProductMobilePurchase({ target, price, disabled, onAdd, label, productId }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const node = target.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(!entry.isIntersecting && entry.boundingClientRect.bottom < 0));
    observer.observe(node);
    return () => observer.disconnect();
  }, [target, productId]);
  if (!visible) return null;
  return <div className="product-mobile-purchase"><strong>${price.toFixed(2)}</strong><button type="button" className="btn btn-primary product-primary-cta" disabled={disabled} onClick={onAdd}><i className="bi bi-cart-plus" aria-hidden="true" />{label}</button></div>;
}
