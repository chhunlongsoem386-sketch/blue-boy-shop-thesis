import { addressOptions, locationFields } from './customerAddresses.js';

// A few villages share English values but have different Khmer labels.
// Use codes only for those ambiguous options; order payloads still receive labels.
export function checkoutVillageValue(option, options) {
  return options.filter(item => item.value === option.value).length > 1 ? `code:${option.code}` : option.value;
}
export function findCheckoutVillage(options, value) {
  return options.find(option => checkoutVillageValue(option, options) === value)
    || options.find(option => option.value === value) || null;
}
export function savedAddressCheckoutFields(address) {
  const options = addressOptions(address);
  const selected = options.map((items, index) => items.find(item => item.code === address[locationFields[index]]));
  if (selected.some(item => !item)) return null;
  return {
    customer_name: address.recipient_name,
    customer_phone: String(address.phone || '').replace(/^\+855/, ''),
    telegram_number: address.telegram_facebook || '',
    province: selected[0].value,
    district_khan: selected[1].value,
    commune_sangkat: selected[2].value,
    village: checkoutVillageValue(selected[3], options[3]),
    address_detail: address.address_detail || '',
  };
}
export function hasCheckoutAddressDraft(form, user) {
  return ['customer_phone', 'telegram_number', 'province', 'district_khan', 'commune_sangkat', 'village', 'address_detail'].some(key => String(form[key] || '').trim())
    || Boolean(String(form.customer_name || '').trim() && form.customer_name !== user?.name);
}

const SELECTED_ADDRESS_KEY = 'bbs.checkoutAddress';
export function selectedCheckoutAddressId(userId) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SELECTED_ADDRESS_KEY) || 'null');
    return String(saved?.userId) === String(userId) ? saved?.addressId : null;
  } catch { return null; }
}
export function persistCheckoutAddress(userId, addressId) {
  if (addressId == null) sessionStorage.removeItem(SELECTED_ADDRESS_KEY);
  else sessionStorage.setItem(SELECTED_ADDRESS_KEY, JSON.stringify({ userId, addressId }));
}
export function preferredCheckoutAddress(addresses, userId) {
  const id = selectedCheckoutAddressId(userId);
  return addresses.find(address => String(address.id) === String(id))
    || addresses.find(address => address.is_default) || addresses[0] || null;
}
export function nationalAddressPhone(phone = '') {
  const compact = String(phone).replace(/[\s().-]/g, '');
  // A national number may itself start with 855; strip a bare country code only at international length.
  const national = compact.startsWith('+855') ? compact.slice(4)
    : /^855[0-9]{8,9}$/.test(compact) ? compact.slice(3) : compact;
  return national.replace(/^0/, '');
}

// Input is the checkout form phone after savedAddressCheckoutFields removes +855.
export function normalizeCheckoutPhoneForOrder(value = '') {
  const cleanPhone = value.replace(/\D/g, '');
  return cleanPhone.startsWith('0') ? cleanPhone : `0${cleanPhone}`;
}
