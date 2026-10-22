import { Link } from 'react-router-dom';
import { useEffect } from 'react';
import useCheckoutAddresses from '../hooks/useCheckoutAddresses';
import '../pages/checkout-address.css';

export default function SavedAddressesSection({ t, onCountChange, to = "/my-profile/addresses" }) {
  const book = useCheckoutAddresses('profile');
  const defaultAddress = book.addresses.find(address => address.is_default);
  useEffect(() => {
    if (book.ready) onCountChange?.(book.addresses.length);
  }, [book.ready, book.addresses.length, onCountChange]);
  return <section className="my-profile-card my-profile-information saved-addresses">
    <Link to={to} className="profile-address-summary">
      <span>
        <strong><i className="bi bi-geo-alt" aria-hidden="true" /> {t.savedAddresses.title}</strong>
        {book.ready && <small>{t.savedAddresses.count.replace('{count}', book.addresses.length)}</small>}
        {book.ready && defaultAddress && <small>{t.savedAddresses.default}: {defaultAddress.recipient_name}</small>}
      </span>
      <i className="bi bi-chevron-right" aria-hidden="true" />
    </Link>
    {!book.ready && !book.error && <p role="status">{t.loading}</p>}
    {book.error && <div role="alert"><p>{t.savedAddresses.loadFailed}</p><button type="button" onClick={book.retry}>{t.savedAddresses.retry}</button></div>}
  </section>;
}
