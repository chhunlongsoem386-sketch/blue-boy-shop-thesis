// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import axios from 'axios';
import Checkout from './Checkout';
import SavedAddressesSection from '../components/SavedAddressesSection';
import { CheckoutShippingAddress, CheckoutShippingAddressEditor } from './CheckoutShippingAddress';
import { persistCheckoutAddress, selectedCheckoutAddressId, preferredCheckoutAddress, nationalAddressPhone } from '../utils/checkoutAddresses';
import langData from '../lang';

vi.mock('axios', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), defaults: { baseURL: '/api' } } }));
vi.mock('../utils/sounds', () => ({ playError: vi.fn(), playPlaceOrderSuccess: vi.fn(), playSelection: vi.fn() }));
vi.mock('react-toastify', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const user = { id: 7, role: 'customer', name: 'Account', email: 'account@example.test' };
const home = { id: 1, label: 'Home', recipient_name: 'Recipient', phone: '+85512345678', telegram_facebook: '', province_code: '01', district_code: '0102', commune_code: '010201', village_code: '01020101', address_detail: 'Near school', is_default: true };
const office = { ...home, id: 2, label: 'Office', recipient_name: 'Office recipient', is_default: false };
let addresses;
function mount(path = '/checkout', lang = 'EN') {
  return render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/checkout" element={<Checkout lang={lang} />} />
    <Route path="/checkout/shipping-address" element={<CheckoutShippingAddress lang={lang} />} />
    <Route path="/checkout/shipping-address/new" element={<CheckoutShippingAddressEditor lang={lang} />} />
    <Route path="/checkout/shipping-address/:id/edit" element={<CheckoutShippingAddressEditor lang={lang} />} />
    <Route path="/my-profile" element={<SavedAddressesSection t={langData[lang]} />} />
    <Route path="/my-profile/addresses" element={<CheckoutShippingAddress lang={lang} mode="profile" />} />
    <Route path="/my-profile/addresses/new" element={<CheckoutShippingAddressEditor lang={lang} mode="profile" />} />
    <Route path="/my-profile/addresses/:id/edit" element={<CheckoutShippingAddressEditor lang={lang} mode="profile" />} />
    <Route path="/order-success" element={<p>Order complete</p>} />
  </Routes></MemoryRouter>);
}
beforeEach(() => {
  vi.resetAllMocks(); localStorage.clear(); sessionStorage.clear();
  localStorage.setItem('token', 'fixture-token'); localStorage.setItem('user', JSON.stringify(user));
  addresses = [{ ...home }, { ...office }];
  window.scrollTo = vi.fn();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  axios.get.mockImplementation(async path => ({ data: path === '/me' ? user : path === '/me/addresses' ? { addresses } : path === '/orders' ? [] : path === '/cart' ? [{ id: 5, quantity: 1, product: { id: 10, name: 'Fixture shirt', selling_price: 20 } }] : [] }));
  axios.post.mockImplementation(async (path, data) => {
    if (path === '/checkout') return { data: { order: { id: 9 } } };
    if (path === '/me/addresses') addresses = [...addresses, { ...data, id: 3, is_default: false }];
    else addresses = addresses.map(item => ({ ...item, is_default: path === `/me/addresses/${item.id}/default` }));
    return { data: { addresses } };
  });
  axios.patch.mockImplementation(async (path, data) => {
    addresses = addresses.map(item => path === `/me/addresses/${item.id}` ? { ...item, ...data } : item);
    return { data: { addresses } };
  });
  axios.delete.mockResolvedValue({});
});
afterEach(cleanup);

it('uses account email over a stale draft, hides address inputs, and preserves the complete checkout payload', async () => {
  localStorage.setItem('checkoutDraft', JSON.stringify({ customer_email: 'stale@example.test', delivery_location: 'Branch', delivery_note: 'Note', shipping_method: 'J&T Express', payment_method: 'acleda' }));
  mount();
  await screen.findByText('Recipient');
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  expect(screen.queryByDisplayValue(user.email)).not.toBeInTheDocument();
  expect(screen.queryByDisplayValue('Recipient')).not.toBeInTheDocument();
  await waitFor(() => expect(JSON.parse(localStorage.getItem('checkoutDraft')).customer_email).toBe(user.email));
  fireEvent.click(screen.getByRole('button', { name: 'Place Order' }));
  await screen.findByText('Order complete');
  const payload = axios.post.mock.calls.find(([path]) => path === '/checkout')[1];
  expect(Object.keys(payload).sort()).toEqual(['customer_name','customer_phone','customer_email','telegram_number','address_detail','delivery_location','province','district_khan','commune_sangkat','village','delivery_note','shipping_method','locale','shipping_fee','payment_method','cart'].sort());
  expect(payload).toMatchObject({ customer_name: 'Recipient', customer_email: user.email, customer_phone: '012345678', shipping_method: 'J&T Express', delivery_location: 'Branch', delivery_note: 'Note', payment_method: 'ACLEDA', shipping_fee: 2, province: 'Banteay Meanchey Province', cart: [{ id: 10, product_variant_id: null, quantity: 1, options: { color: '', size: '', sizeType: '' } }] });
});
it('selects an address immediately and preserves selection on checkout remount', async () => {
  const view = mount('/checkout/shipping-address');
  fireEvent.click(await screen.findByRole('button', { name: /Office recipient/ }));
  await screen.findByRole('heading', { name: 'Checkout', level: 1 });
  expect(screen.getByText('Office recipient')).toBeInTheDocument();
  expect(selectedCheckoutAddressId(user.id)).toBe(office.id);
  view.unmount(); mount();
  await screen.findByText('Office recipient');
});
it('shows the empty state and blocks checkout without saved addresses, ignoring old address draft fields', async () => {
  addresses = [];
  localStorage.setItem('checkoutDraft', JSON.stringify({ customer_name: 'Old recipient', province: 'Old province' }));
  mount();
  fireEvent.click(await screen.findByRole('link', { name: /Add Shipping Address/ }));
  await screen.findByText('No saved addresses yet.');
  fireEvent.click(screen.getByRole('link', { name: 'Back' }));
  await screen.findByRole('link', { name: /Add Shipping Address/ });
  expect(screen.getByRole('button', { name: 'Place Order' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Place Order' }));
  const warning = screen.getByRole('dialog', { name: langData.EN.shippingAddressFlow.required });
  expect(axios.post).not.toHaveBeenCalled();
  fireEvent.click(within(warning).getByRole('button', { name: 'Create Shipping Address' }));
  await screen.findByRole('heading', { name: 'Create Shipping Address', level: 1 });
});
async function fillNewAddress() {
  await screen.findByLabelText('Recipient Name *');
  fireEvent.change(screen.getByLabelText('Recipient Name *'), { target: { value: 'New recipient' } });
  fireEvent.change(screen.getByLabelText('Phone Number *'), { target: { value: '012345678' } });
  expect(screen.getByLabelText('Phone Number *')).toHaveValue('12345678');
  fireEvent.click(screen.getByRole('button', { name: /Address Information/ }));
  const dialog = screen.getByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Banteay Meanchey Province', exact: true }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Mongkol Borei District', exact: true }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Banteay Neang Commune', exact: true }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Ou Thum', exact: true }));
}
it('creates, sets default, selects the new address, and returns directly to checkout', async () => {
  mount('/checkout/shipping-address/new'); await fillNewAddress();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Set Default' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save Address' }));
  await screen.findByRole('heading', { name: 'Checkout', level: 1 });
  await screen.findByText('New recipient');
  expect(selectedCheckoutAddressId(user.id)).toBe(3);
  expect(axios.post.mock.calls.map(([path]) => path)).toEqual(['/me/addresses', '/me/addresses/3/default']);
  expect(axios.post.mock.calls[0][1]).toEqual({ label: 'Home', recipient_name: 'New recipient', phone: '+85512345678', telegram_facebook: '', province_code: '01', district_code: '0102', commune_code: '010201', village_code: '01020101', address_detail: '' });
});
it('edits the selected address with PATCH and refreshes checkout without creating a duplicate', async () => {
  persistCheckoutAddress(user.id, office.id);
  mount('/checkout/shipping-address/2/edit');
  fireEvent.change(await screen.findByLabelText('Recipient Name *'), { target: { value: 'Updated recipient' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  await screen.findByRole('heading', { name: 'Checkout', level: 1 });
  await screen.findByText('Updated recipient');
  expect(axios.patch).toHaveBeenCalledWith('/me/addresses/2', expect.objectContaining({ recipient_name: 'Updated recipient' }));
  expect(axios.post).not.toHaveBeenCalled();
  expect(selectedCheckoutAddressId(user.id)).toBe(2);
});
it('retries a failed default request after creation without posting another address', async () => {
  const original = axios.post.getMockImplementation();
  let failDefault = true;
  axios.post.mockImplementation(async (path, data) => {
    if (path.endsWith('/default') && failDefault) { failDefault = false; throw new Error('Offline'); }
    return original(path, data);
  });
  mount('/checkout/shipping-address/new'); await fillNewAddress();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Set Default' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save Address' }));
  await screen.findByText(langData.EN.shippingAddressFlow.defaultFailed);
  fireEvent.click(screen.getByRole('button', { name: 'Save Address' }));
  await screen.findByRole('heading', { name: 'Checkout', level: 1 });
  expect(axios.post.mock.calls.filter(([path]) => path === '/me/addresses')).toHaveLength(1);
  expect(axios.patch).toHaveBeenCalledWith('/me/addresses/3', expect.any(Object));
});
it('can retry a failed address load without allowing checkout', async () => {
  const original = axios.get.getMockImplementation(); let fail = true;
  axios.get.mockImplementation(async path => {
    if (path === '/me/addresses' && fail) { fail = false; throw new Error('Offline'); }
    return original(path);
  });
  mount(); await screen.findByText('Unable to load saved addresses.');
  fireEvent.click(screen.getByRole('button', { name: 'Place Order' }));
  const warning = screen.getByRole('dialog', { name: langData.EN.shippingAddressFlow.loadFailed });
  expect(within(warning).queryByRole('button', { name: 'Create Shipping Address' })).not.toBeInTheDocument();
  expect(axios.post).not.toHaveBeenCalled();
  fireEvent.click(within(warning).getByRole('button', { name: 'Try again' }));
  await screen.findByText('Recipient');
});
it('scopes selected IDs by account and falls back after deletion', () => {
  persistCheckoutAddress(user.id, office.id);
  expect(preferredCheckoutAddress(addresses, user.id).id).toBe(2);
  expect(preferredCheckoutAddress(addresses, 99).id).toBe(1);
  expect(preferredCheckoutAddress([home], user.id).id).toBe(1);
  expect(nationalAddressPhone('+855 (12) 345-678')).toBe('12345678');
  expect(nationalAddressPhone('85512345')).toBe('85512345');
  expect(nationalAddressPhone('85512345678')).toBe('12345678');
});
it.each(['EN','KH','CN'])('renders the flow in %s with complete translation keys', async lang => {
  expect(Object.keys(langData[lang].shippingAddressFlow)).toEqual(Object.keys(langData.EN.shippingAddressFlow));
  mount('/checkout/shipping-address', lang);
  await screen.findByText('Recipient');
  expect(screen.getByRole('heading', { name: langData[lang].shippingAddressFlow.title })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: langData[lang].shippingAddressFlow.create })).toBeInTheDocument();
});

it('preserves a different selected address when editing another address', async () => {
  persistCheckoutAddress(user.id, home.id);
  mount('/checkout/shipping-address/2/edit');
  fireEvent.change(await screen.findByLabelText('Recipient Name *'), { target: { value: 'Edited office' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  await screen.findByRole('heading', { name: 'Shipping Address', level: 1 });
  await screen.findByText('Edited office');
  expect(selectedCheckoutAddressId(user.id)).toBe(home.id);
});
it('keeps the form and highlights server validation errors without navigation', async () => {
  axios.patch.mockRejectedValue({ response: { data: { code: 'invalid', fields: ['phone'] } } });
  mount('/checkout/shipping-address/1/edit');
  await screen.findByLabelText('Recipient Name *');
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  await screen.findByText(langData.EN.savedAddresses.invalid);
  expect(screen.getByLabelText('Phone Number *')).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByRole('button', { name: 'Save Changes' })).toBeEnabled();
});
it('does not persist automatic default selection as an explicit choice', async () => {
  const view = mount();
  await screen.findByText('Recipient');
  expect(selectedCheckoutAddressId(user.id)).toBeNull();
  view.unmount();
  addresses = [{ ...home, is_default: false }, { ...office, is_default: true }];
  mount();
  await screen.findByText('Office recipient');
});
it('keeps labels internal and rejects a malformed phone using native form validation', async () => {
  mount('/checkout/shipping-address/new');
  await fillNewAddress();
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  expect(screen.queryByText('Address Label')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Recipient Name *')).toBeRequired();
  const phone = screen.getByLabelText('Phone Number *');
  fireEvent.change(phone, { target: { value: '123' } });
  expect(phone.checkValidity()).toBe(false);
  fireEvent.change(phone, { target: { value: '+855 12 345 678' } });
  expect(phone.checkValidity()).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Save Address' }));
  await screen.findByRole('heading', { name: 'Checkout', level: 1 });
  await screen.findByText('New recipient');
  expect(axios.post).toHaveBeenCalledWith('/me/addresses', expect.objectContaining({ label: 'Home', phone: '+85512345678' }));
});


it('keeps Place Order disabled while address data is actively loading', async () => {
  const original = axios.get.getMockImplementation();
  axios.get.mockImplementation(path => path === '/me/addresses' ? new Promise(() => {}) : original(path));
  mount();
  const placeOrder = screen.getByRole('button', { name: 'Place Order' });
  expect(placeOrder).toBeDisabled();
  fireEvent.click(placeOrder);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(axios.post).not.toHaveBeenCalled();
});
it('offers selection for an unusable saved address, with cancel and selection navigation', async () => {
  addresses = [{ ...home, village_code: 'missing' }];
  mount(); await screen.findByText('Recipient');
  fireEvent.click(screen.getByRole('button', { name: 'Place Order' }));
  let warning = screen.getByRole('dialog', { name: 'Please select a shipping address.' });
  fireEvent.click(within(warning).getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Place Order' }));
  warning = screen.getByRole('dialog', { name: 'Please select a shipping address.' });
  expect(axios.post).not.toHaveBeenCalled();
  fireEvent.click(within(warning).getByRole('button', { name: 'Select Shipping Address' }));
  await screen.findByRole('heading', { name: 'Shipping Address', level: 1 });
});
it('completes the warning-to-create flow and then permits normal checkout', async () => {
  addresses = [];
  localStorage.setItem('checkoutDraft', JSON.stringify({ delivery_location: 'Branch' }));
  mount(); await screen.findByRole('link', { name: /Add Shipping Address/ });
  fireEvent.click(screen.getByRole('button', { name: 'Place Order' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Create Shipping Address' }));
  await fillNewAddress();
  fireEvent.click(screen.getByRole('button', { name: 'Save Address' }));
  await screen.findByText('New recipient');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await waitFor(() => expect(JSON.parse(localStorage.getItem('checkoutDraft')).customer_name).toBe('New recipient'));
  fireEvent.click(screen.getByRole('button', { name: 'Place Order' }));
  await screen.findByText('Order complete');
  expect(axios.post.mock.calls.filter(([path]) => path === '/checkout')).toHaveLength(1);
});


it('opens profile management from the compact summary without selecting an address', async () => {
  persistCheckoutAddress(user.id, 999);
  mount('/my-profile');
  const link = await screen.findByRole('link', { name: /2 saved addresses/ });
  fireEvent.click(link);
  await screen.findByRole('heading', { name: 'Saved Addresses' });
  expect(screen.queryByRole('button', { name: /Office recipient/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('Office recipient'));
  expect(selectedCheckoutAddressId(user.id)).toBe(999);
  expect(screen.getByRole('link', { name: langData.EN.savedAddresses.add })).toHaveAttribute('href', '/my-profile/addresses/new');
});
it('creates a default address in profile and returns to management without altering checkout state', async () => {
  persistCheckoutAddress(user.id, office.id);
  localStorage.setItem('checkoutDraft', '{"delivery_note":"Keep"}');
  mount('/my-profile/addresses/new'); await fillNewAddress();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Set Default' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save Address' }));
  await screen.findByRole('heading', { name: 'Saved Addresses' });
  await screen.findByText('New recipient');
  expect(selectedCheckoutAddressId(user.id)).toBe(office.id);
  expect(localStorage.getItem('checkoutDraft')).toBe('{"delivery_note":"Keep"}');
  expect(axios.post.mock.calls.map(([path]) => path)).toEqual(['/me/addresses', '/me/addresses/3/default']);
});
it('edits in profile with PATCH without creating another address or returning to checkout', async () => {
  persistCheckoutAddress(user.id, office.id);
  mount('/my-profile/addresses/2/edit');
  fireEvent.change(await screen.findByLabelText('Recipient Name *'), { target: { value: 'Profile edit' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  await screen.findByRole('heading', { name: 'Saved Addresses' });
  await screen.findByText('Profile edit');
  expect(axios.patch).toHaveBeenCalledWith('/me/addresses/2', expect.objectContaining({ recipient_name: 'Profile edit' }));
  expect(axios.post).not.toHaveBeenCalled();
  expect(selectedCheckoutAddressId(user.id)).toBe(office.id);
});
it('sets default and confirms deletion using existing profile endpoints', async () => {
  axios.delete.mockImplementation(async path => { addresses = addresses.filter(a => path !== `/me/addresses/${a.id}`); return { data: { addresses } }; });
  mount('/my-profile/addresses');
  fireEvent.click(await screen.findByRole('button', { name: 'Set Default' }));
  await waitFor(() => expect(addresses[1].is_default).toBe(true));
  await screen.findByText('Office recipient');
  const card = screen.getByText('Office recipient').closest('article');
  expect(within(card).getByText('Default')).toBeInTheDocument();
  expect(card).toHaveClass('is-default');
  expect(within(card).queryByRole('button', { name: 'Set Default' })).not.toBeInTheDocument();
  fireEvent.click(within(card).getByRole('button', { name: 'Delete' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(screen.queryByText('Office recipient')).not.toBeInTheDocument());
  expect(axios.delete).toHaveBeenCalledWith('/me/addresses/2');
});
it.each(['EN', 'KH', 'CN'])('shows saved-address contact details and the localized manager header in %s', async lang => {
  const t = langData[lang];
  addresses = [{ ...home, telegram_facebook: '@bbs_customer' }, { ...office, telegram_facebook: '' }];
  mount('/my-profile/addresses', lang);
  expect(await screen.findByRole('heading', { name: t.savedAddresses.title, level: 1 })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: t.savedAddresses.add })).toHaveAttribute('href', '/my-profile/addresses/new');
  const defaultCard = screen.getByText('Recipient').closest('article');
  expect(defaultCard).toHaveClass('shipping-address-card--management', 'is-default');
  expect(within(defaultCard).getByText('Near school')).toBeInTheDocument();
  expect(within(defaultCard).getByText('@bbs_customer')).toBeInTheDocument();
  expect(within(defaultCard).getByRole('link', { name: new RegExp(t.savedAddresses.edit) })).toHaveAttribute('href', '/my-profile/addresses/1/edit');
  const otherCard = screen.getByText('Office recipient').closest('article');
  expect(within(otherCard).queryByText('@bbs_customer')).not.toBeInTheDocument();
  expect(within(otherCard).getByRole('button', { name: t.savedAddresses.setDefault })).toBeInTheDocument();
  expect(within(otherCard).getByRole('button', { name: t.savedAddresses.delete })).toBeInTheDocument();
  expect(screen.queryByText('Home')).not.toBeInTheDocument();
  expect(screen.queryByText('01')).not.toBeInTheDocument();
});
it('blocks create links and direct create route at the ten-address limit', async () => {
  addresses = Array.from({ length: 10 }, (_, i) => ({ ...home, id: i + 1 }));
  const view = mount('/my-profile/addresses');
  await screen.findByText(langData.EN.savedAddresses.limit);
  expect(screen.queryByRole('link', { name: 'Create New Shipping Address' })).not.toBeInTheDocument();
  view.unmount(); mount('/my-profile/addresses/new');
  await screen.findByText(langData.EN.savedAddresses.limit);
  expect(screen.queryByRole('button', { name: 'Save Address' })).not.toBeInTheDocument();
});

it('deletes from the profile editor with confirmation and returns to management', async () => {
  axios.delete.mockImplementation(async path => { addresses = addresses.filter(a => path !== `/me/addresses/${a.id}`); return { data: { addresses } }; });
  mount('/my-profile/addresses/2/edit');
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
  expect(axios.delete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
  await screen.findByRole('heading', { name: 'Saved Addresses' });
  await screen.findByText('Recipient');
  expect(screen.queryByText('Office recipient')).not.toBeInTheDocument();
  expect(axios.delete).toHaveBeenCalledWith('/me/addresses/2');
});


it.each(['EN', 'KH', 'CN'])('uses recipient titles and keeps label controls hidden in %s', async lang => {
  const t = langData[lang];
  const recipient = 'សុខ 李明 Long recipient name '.repeat(4);
  addresses = [{ ...home, recipient_name: recipient }];
  const list = mount('/checkout/shipping-address', lang);
  const card = await screen.findByRole('button', { name: new RegExp(recipient.trim()) });
  expect(within(card).getByText(recipient.trim()).tagName).toBe('STRONG');
  expect(within(card).getByText(t.savedAddresses.default)).toBeInTheDocument();
  expect(screen.queryByText('Home')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: `${t.savedAddresses.edit}: ${recipient.trim()} — ${home.phone}` })).toHaveAttribute('href', '/checkout/shipping-address/1/edit');
  list.unmount();
  mount('/checkout/shipping-address/new', lang);
  expect(await screen.findByLabelText(`${t.savedAddresses.recipient_name} *`)).toBeRequired();
  expect(screen.queryByText(t.savedAddresses.label)).not.toBeInTheDocument();
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
});

it.each(['Home', 'Office', 'Grandparents house'])('preserves the stored label %s when editing recipient data', async label => {
  addresses = [{ ...home, label }];
  mount('/checkout/shipping-address/1/edit');
  fireEvent.change(await screen.findByLabelText('Recipient Name *'), { target: { value: 'Changed recipient' } });
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  await screen.findByText('Changed recipient');
  expect(axios.patch).toHaveBeenCalledWith('/me/addresses/1', expect.objectContaining({ label, recipient_name: 'Changed recipient' }));
  expect(addresses[0].label).toBe(label);
});
