import { Link } from 'react-router-dom';
import ShippingAddressDetails from './ShippingAddressDetails';
import { savedAddressCheckoutFields } from '../utils/checkoutAddresses';
import '../pages/checkout-address.css';

export default function CheckoutSavedAddress({ book, t, lang }) {
  const text = t.shippingAddressFlow;
  return <section className="checkout-form-section shipping-address-section" aria-labelledby="checkout-address-title">
    <h2 id="checkout-address-title">{text.title}</h2>
    {book.error ? <div role="alert"><p>{t.savedAddresses.loadFailed}</p><button type="button" className="shipping-address-secondary" onClick={book.retry}>{t.savedAddresses.retry}</button></div>
      : !book.ready ? <p role="status">{t.loading}</p>
      : <Link className="shipping-address-card checkout-address-link" to="/checkout/shipping-address">
        <i className="bi bi-geo-alt shipping-address-icon" aria-hidden="true" />
        {book.selected ? <span><ShippingAddressDetails address={book.selected} t={t} lang={lang} />
          {!savedAddressCheckoutFields(book.selected) && <span className="shipping-address-error">{t.savedAddresses.unavailable}</span>}</span>
          : <span className="shipping-address-details"><strong>{text.add}</strong><span className="shipping-address-muted">{text.required}</span></span>}
        <i className="bi bi-chevron-right" aria-hidden="true" />
      </Link>}
  </section>;
}
