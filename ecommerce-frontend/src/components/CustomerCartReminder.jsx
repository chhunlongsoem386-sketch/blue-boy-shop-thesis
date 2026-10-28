import { Link } from "react-router-dom";
import "./customer-cart-reminder.css";

export default function CustomerCartReminder({ count, total, cartLabel, totalLabel, viewCartLabel, to = "/cart", className = "" }) {
  if (!(count > 0)) return null;

  return (
    <aside className={`customer-cart-reminder ${className}`.trim()} aria-label={`${cartLabel}: ${count}, ${totalLabel}: $${Number(total || 0).toFixed(2)}`}>
      <div className="customer-cart-reminder__summary">
        <span className="customer-cart-reminder__icon" aria-hidden="true"><i className="bi bi-bag-check-fill" /></span>
        <span className="customer-cart-reminder__label">{cartLabel} ({count})</span>
        <strong className="customer-cart-reminder__total"><span>{totalLabel}</span>${Number(total || 0).toFixed(2)}</strong>
      </div>
      <Link className="customer-cart-reminder__action" to={to} aria-label={`${viewCartLabel}: ${count}`}>
        <span>{viewCartLabel}</span>
        <i className="bi bi-arrow-right" aria-hidden="true" />
      </Link>
    </aside>
  );
}
