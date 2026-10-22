import { addressLabels } from '../utils/customerAddresses';
import { nationalAddressPhone } from '../utils/checkoutAddresses';

export default function ShippingAddressDetails({ address, t, lang, management = false }) {
  const locations = addressLabels(address, lang).map(label => label || t.savedAddresses.unavailable);
  return <span className={`shipping-address-details${management ? ' shipping-address-details--management' : ''}`}>
    <span className="shipping-address-label"><strong title={address.recipient_name}>{address.recipient_name}</strong>{address.is_default && <span className={`shipping-address-badge${management ? ' shipping-address-badge--default' : ''}`}>{t.savedAddresses.default}</span>}</span>
    <span dir="ltr">+855 {nationalAddressPhone(address.phone)}</span>
    <span className={`shipping-address-muted${management ? ' shipping-address-hierarchy' : ''}`}>{locations.join(' · ')}</span>
    {address.address_detail && <span className={`shipping-address-muted${management ? ' shipping-address-detail-line' : ''}`}>{management && <i className="bi bi-geo-alt" aria-hidden="true" />}{address.address_detail}</span>}
    {management && address.telegram_facebook && <span className="shipping-address-muted shipping-address-contact"><i className="bi bi-chat-dots" aria-hidden="true" /><span><span className="shipping-address-contact-label">{t.savedAddresses.telegram_facebook}: </span>{address.telegram_facebook}</span></span>}
  </span>;
}
