// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import axios from 'axios';
import { toast } from 'react-toastify';
import Checkout from './Checkout';
import Cart from './Cart';
import Navbar from '../components/Navbar';
import langData from '../lang';
import { CHECKOUT_DRAFT_KEY } from '../utils/checkout';
const { toastMock } = vi.hoisted(() => ({ toastMock: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
vi.mock('axios', () => ({ default: { defaults: { baseURL: '/api' }, get: vi.fn(), post: vi.fn(), delete: vi.fn() } }));
vi.mock('react-toastify', () => ({ toast: toastMock }));
vi.mock('../utils/sounds', () => ({ playError: vi.fn(), playPlaceOrderSuccess: vi.fn(), playSelection: vi.fn() }));
vi.mock('../components/SoundToggle', () => ({ default: () => null }));
afterEach(() => { cleanup(); localStorage.clear(); sessionStorage.clear(); vi.clearAllMocks(); });
const home = { id: 1, label: 'Home', recipient_name: 'Recipient', phone: '+85512345678', province_code: '01', district_code: '0102', commune_code: '010201', village_code: '01020101', is_default: true };
it.each([['EN', true, true], ['KH', true, true], ['CN', true, true], ['EN', false, true], ['EN', true, false]])('website checkout %s keeps offer and shipping preview (%s, address %s)', async (lang, shoes, address) => {
  localStorage.setItem('token', 'test-token');
  axios.get.mockImplementation(url => Promise.resolve({ data: url === '/me' ? { id: 1, role: 'customer', email: 'fixture@example.test' }
    : url === '/me/addresses' ? { addresses: address ? [home] : [] }
      : url === '/orders' ? Array.from({ length: 3 }, () => ({ status: 'completed' }))
        : [{ id: 1, quantity: 2, product: { id: 7, name: 'Snapshot item', selling_price: 61, category: { name: shoes ? 'Shoes' : 'Hat' } } }] }));
  const { container } = render(<MemoryRouter><Checkout lang={lang} /></MemoryRouter>);
  const t = langData[lang];
  await screen.findByText('-$4.00');
  expect(screen.getByText(t.repeatCustomerOffer)).toBeInTheDocument();
  const shipping = [...container.querySelectorAll('.order-review-line')].find(row => row.textContent.includes(t.shipping));
  await waitFor(() => expect(shipping.querySelector('strong')).toHaveTextContent(!address ? t.calculatedAtCheckout : shoes ? t.telegramCheckoutFreeShipping : '$2.00'));
  expect(container.querySelector('.order-review-total')).toHaveTextContent(shoes ? '$118.00' : '$120.00');
  expect(axios.get.mock.calls.every(([url]) => ['/me', '/orders', '/cart', '/me/addresses'].includes(url))).toBe(true);
});

it('ignores an in-flight checkout cart failure after the customer leaves during logout', async () => {
  localStorage.setItem('token', 'customer-token');
  let rejectCartRequest;
  axios.get.mockImplementation(url => {
    if (url === '/cart') return new Promise((resolve, reject) => { rejectCartRequest = reject; });
    if (url === '/me') return Promise.resolve({ data: { id: 1, role: 'customer', email: 'fixture@example.test' } });
    if (url === '/me/addresses') return Promise.resolve({ data: { addresses: [] } });
    return Promise.resolve({ data: [] });
  });

  const { unmount } = render(<MemoryRouter><Checkout lang="EN" /></MemoryRouter>);
  await waitFor(() => expect(rejectCartRequest).toBeDefined());
  unmount();

  await act(async () => rejectCartRequest({ response: { status: 401 } }));
  expect(toast.error).not.toHaveBeenCalled();
});

it('keeps the Navbar badge at the Checkout quantity total of five', async () => {
  localStorage.setItem('token', 'test-token');
  localStorage.setItem('user', JSON.stringify({ id: 1, role: 'customer', name: 'Customer', email: 'fixture@example.test' }));
  vi.stubGlobal('innerWidth', 375);
  vi.stubGlobal('scrollY', 0);
  const cartLines = [2, 1, 1, 1].map((quantity, index) => ({
    id: 30 + index,
    product_variant_id: 50 + index,
    quantity,
    variant: { id: 50 + index, variant_sku: `SKU-${index}`, color: 'Blue', size: `${index + 1}`, selling_price: 20 },
    product: { id: 7, name: 'Snapshot item', selling_price: 20, category: { name: 'Shoes' } },
  }));
  axios.get.mockImplementation(url => Promise.resolve({ data: url === '/cart' ? cartLines
    : url === '/me' ? { id: 1, role: 'customer', email: 'fixture@example.test' }
      : url === '/me/addresses' ? { addresses: [home] }
        : url === '/orders' ? [] : [] }));

  function LocationProbe() {
    const location = useLocation();
    return <output data-testid="cart-checkout-route">{location.pathname}</output>;
  }
  const { container } = render(<MemoryRouter initialEntries={['/cart']}>
    <Navbar lang="EN" setLang={() => {}} />
    <LocationProbe />
    <Routes>
      <Route path="/cart" element={<Cart />} />
      <Route path="/checkout" element={<Checkout lang="EN" />} />
    </Routes>
  </MemoryRouter>);
  await screen.findByText('Snapshot item');
  fireEvent.click(container.querySelector('.cart-desktop-checkout'));
  await waitFor(() => expect(screen.getByTestId('cart-checkout-route')).toHaveTextContent('/checkout'));
  await screen.findByText('Snapshot item');
  await waitFor(() => expect(container.querySelector('.main-mobile-cart b')).toHaveTextContent('5'));
  const displayedQuantities = [...container.querySelectorAll('.order-variant-copy b')]
    .map(row => Number(row.textContent.replace(/^x\s*/, '')));
  expect(displayedQuantities.reduce((sum, quantity) => sum + quantity, 0)).toBe(5);
});

async function setupShipping({ method = 'VET', location = '', lang = 'EN', cartItems = null } = {}) {
  localStorage.setItem('token', 'test-token');
  localStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify({ shipping_method: method, delivery_location: location }));
  axios.get.mockImplementation(async url => ({ data: url === '/me' ? { id: 1, role: 'customer', email: 'fixture@example.test' }
    : url === '/me/addresses' ? { addresses: [home] }
      : url === '/orders' ? []
        : cartItems || [{ id: 1, quantity: 1, product: { id: 7, name: 'Snapshot item', selling_price: 61, category: { name: 'Hat' } } }] }));
  const view = render(<MemoryRouter><Checkout lang={lang} /></MemoryRouter>);
  await screen.findByText(cartItems?.[0]?.product?.name || 'Snapshot item');
  await waitFor(() => expect(JSON.parse(localStorage.getItem(CHECKOUT_DRAFT_KEY)).customer_email).toBe('fixture@example.test'));
  return { ...view, locationInput: view.container.querySelector('.checkout-shipping-choices').parentElement.nextElementSibling.querySelector('input') };
}

it.each(['VET', 'J&T Express'])('does not autofocus a restored %s method or location', async method => {
  const { locationInput } = await setupShipping({ method, location: 'Saved branch' });
  expect(locationInput).not.toHaveFocus();
  expect(locationInput).toHaveValue('Saved branch');
  expect(axios.post).not.toHaveBeenCalled();
});

it.each([
  ['EN', 'Black Slide Sandals (Black / Size 39) is out of stock.', 'Some cart items are unavailable. Please review the highlighted items.', 'Out of stock'],
  ['KH', 'ទំនិញ Black Slide Sandals (Black / Size 39) អស់ស្តុកហើយ។', 'ទំនិញមួយចំនួនក្នុងកន្ត្រកមិនមានស្តុកគ្រប់គ្រាន់ទេ។ សូមពិនិត្យទំនិញដែលបានសម្គាល់។', 'អស់ស្តុក'],
  ['CN', '商品 Black Slide Sandals（Black / Size 39） 已售罄。', '购物车中的部分商品库存不足。请检查已标记的商品。', '已售罄'],
])('localizes structured variant out-of-stock feedback in %s and keeps checkout state', async (lang, message, summary, shortLabel) => {
  const { container } = await setupShipping({ lang, location: 'Saved VET branch', cartItems: [{
    id: 401, product_variant_id: '50', quantity: 1,
    variant: { id: '50', variant_sku: 'BBS-SH-001-BLACK-39', selling_price: 15 },
    product: { id: 1, name: 'Black Slide Sandals', product_code: 'BBS-SH-001', selling_price: 15, category: { name: 'Shoes' } },
  }] });
  const note = screen.getByRole('textbox', { name: langData[lang].deliveryNote });
  fireEvent.change(note, { target: { value: 'Leave at reception' } });
  const paymentOptions = [...container.querySelectorAll('input[name="payment_method"]')];
  const selectedPaymentMethodIndex = paymentOptions.findIndex(input => input.checked);
  axios.post.mockRejectedValue({ response: { status: 422, data: {
    code: 'checkout_stock_unavailable',
    message: 'One or more cart items are unavailable in the requested quantity.',
    stock_issues: [{
      product_id: 1, variant_id: 50, product_name: 'Black Slide Sandals', product_code: 'BBS-SH-001',
      variant_label: 'Black / Size 39', requested_quantity: 1, available_quantity: 0, reason: 'out_of_stock',
    }],
  } } });

  fireEvent.click(screen.getByRole('button', { name: lang === 'EN' ? 'Place Order' : lang === 'KH' ? 'ដាក់បញ្ជាទិញ' : '提交订单' }));

  await screen.findByText((_, element) => element?.tagName === 'LI' && element.textContent?.replace(/\s/g, '') === message.replace(/\s/g, ''));
  expect(toast.error).toHaveBeenCalledWith(summary);
  expect(toast.error).not.toHaveBeenCalledWith('One or more cart items are unavailable in the requested quantity.');
  expect(screen.getByText('Black Slide Sandals')).toBeInTheDocument();
  expect(screen.getByDisplayValue('Saved VET branch')).toBeInTheDocument();
  expect(note).toHaveValue('Leave at reception');
  expect(container.querySelector('input[name="shipping_method"]:checked')).toBeInTheDocument();
  expect(container.querySelectorAll('input[name="payment_method"]:checked')).toHaveLength(1);
  expect([...container.querySelectorAll('input[name="payment_method"]')].findIndex(input => input.checked)).toBe(selectedPaymentMethodIndex);
  expect(screen.getByRole('button', { name: lang === 'EN' ? 'Place Order' : lang === 'KH' ? 'ដាក់បញ្ជាទិញ' : '提交订单' })).toBeEnabled();
  const affectedRow = container.querySelector('.order-variant-row.has-stock-issue');
  expect(affectedRow).toBeInTheDocument();
  expect(affectedRow).toHaveTextContent(shortLabel);
  expect(axios.delete).not.toHaveBeenCalled();
  expect(toast.success).not.toHaveBeenCalled();
});

it('localizes Khmer insufficient stock and maps product-only issues with string cart IDs', async () => {
  const { container } = await setupShipping({ lang: 'KH', location: 'Saved VET branch', cartItems: [{
    id: 811, quantity: 5, product: { id: '7', name: 'Snapshot item', selling_price: 61, category: { name: 'Hat' } },
  }] });
  axios.post.mockRejectedValue({ response: { status: 422, data: {
    code: 'checkout_stock_unavailable', message: 'One or more cart items are unavailable in the requested quantity.', stock_issues: [{
      product_id: 7, variant_id: null, product_name: 'Snapshot item', variant_label: null,
      requested_quantity: 5, available_quantity: 2, reason: 'insufficient_stock',
    }],
  } } });

  fireEvent.click(screen.getByRole('button', { name: 'ដាក់បញ្ជាទិញ', exact: true }));

  const message = await screen.findByText('Snapshot item: នៅសល់តែ 2 ប៉ុណ្ណោះ។ អ្នកបានជ្រើសរើស 5។');
  expect(message).toBeInTheDocument();
  expect(message.textContent).not.toContain('()');
  expect(toast.error).toHaveBeenCalledWith('ទំនិញមួយចំនួនក្នុងកន្ត្រកមិនមានស្តុកគ្រប់គ្រាន់ទេ។ សូមពិនិត្យទំនិញដែលបានសម្គាល់។');
  const affectedRow = container.querySelector('.order-variant-row.has-stock-issue');
  expect(affectedRow).toHaveTextContent('នៅសល់តែ 2');
  expect(container.querySelectorAll('.order-variant-row')).toHaveLength(1);
});

it('shows every affected item in checkout and uses one localized multi-item toast', async () => {
  const { container } = await setupShipping({ location: 'Saved VET branch', cartItems: [
    { id: 801, product_variant_id: 50, quantity: 1, variant: { id: 50, color: 'Black', size: '39', selling_price: 15 }, product: { id: 7, name: 'Black Slide Sandals', product_code: 'BBS-SH-001', selling_price: 15, category: { name: 'Shoes' } } },
    { id: 802, product_variant_id: 60, quantity: 4, variant: { id: 60, color: 'White', size: '42', selling_price: 15 }, product: { id: 8, name: 'White Slide Sandals', product_code: 'BBS-SH-002', selling_price: 15, category: { name: 'Shoes' } } },
  ] });
  axios.post.mockRejectedValue({ response: { status: 422, data: {
    code: 'checkout_stock_unavailable', stock_issues: [
      { product_id: 7, variant_id: 50, product_name: 'Black Slide Sandals', variant_label: 'Black / Size 39', requested_quantity: 1, available_quantity: 0, reason: 'out_of_stock' },
      { product_id: 8, variant_id: 60, product_name: 'White Slide Sandals', variant_label: 'White / Size 42', requested_quantity: 4, available_quantity: 2, reason: 'insufficient_stock' },
    ],
  } } });

  fireEvent.click(screen.getByRole('button', { name: 'Place Order', exact: true }));

  await screen.findByText('Some items need your attention');
  expect(screen.getByText('Black Slide Sandals (Black / Size 39) is out of stock.')).toBeInTheDocument();
  expect(screen.getByText('White Slide Sandals (White / Size 42): Only 2 available. You requested 4.')).toBeInTheDocument();
  expect(toast.error).toHaveBeenCalledOnce();
  expect(toast.error).toHaveBeenCalledWith('Some cart items are unavailable. Please review the highlighted items.');
  expect(container.querySelectorAll('.order-variant-row.has-stock-issue')).toHaveLength(2);
  expect(container.querySelectorAll('.checkout-stock-issue-hint')).toHaveLength(2);
  expect(axios.delete).not.toHaveBeenCalled();
});

it('highlights only the affected variant when the same product has multiple variants', async () => {
  const { container } = await setupShipping({ location: 'Saved VET branch', cartItems: [
    { id: 901, product_variant_id: '123', quantity: 1, variant: { id: '123', color: 'Black', size: '39', selling_price: 15 }, product: { id: 66, name: 'Slide Sandals', product_code: 'BBS-SH-001', selling_price: 15, category: { name: 'Shoes' } } },
    { id: 902, product_variant_id: 124, quantity: 1, variant: { id: 124, color: 'Black', size: '40', selling_price: 15 }, product: { id: 66, name: 'Slide Sandals', product_code: 'BBS-SH-001', selling_price: 15, category: { name: 'Shoes' } } },
  ] });
  axios.post.mockRejectedValue({ response: { status: 422, data: {
    code: 'checkout_stock_unavailable', stock_issues: [{
      product_id: '66', variant_id: 123, product_name: 'Slide Sandals', product_code: 'BBS-SH-001',
      variant_label: 'Black / Size 39', requested_quantity: 1, available_quantity: 0, reason: 'out_of_stock',
    }],
  } } });

  fireEvent.click(screen.getByRole('button', { name: 'Place Order', exact: true }));
  await screen.findByText('Slide Sandals (Black / Size 39) is out of stock.');

  const affectedRows = container.querySelectorAll('.order-variant-row.has-stock-issue');
  expect(affectedRows).toHaveLength(1);
  expect(affectedRows[0]).toHaveTextContent('Black · Size 39');
  expect(affectedRows[0]).toHaveTextContent('Out of stock');
  const healthyRow = [...container.querySelectorAll('.order-variant-row')].find(row => row.textContent.includes('Black · Size 40'));
  expect(healthyRow).not.toHaveClass('has-stock-issue');
  expect(healthyRow).not.toHaveTextContent('Out of stock');
});

it('keeps the stock summary localized when the structured response has no issue details', async () => {
  await setupShipping({ lang: 'KH', location: 'Saved VET branch' });
  axios.post.mockRejectedValue({ response: { status: 422, data: {
    code: 'checkout_stock_unavailable', message: 'One or more cart items are unavailable in the requested quantity.', stock_issues: [],
  } } });
  fireEvent.click(screen.getByRole('button', { name: 'ដាក់បញ្ជាទិញ', exact: true }));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('ទំនិញមួយចំនួនក្នុងកន្ត្រកមិនមានស្តុកគ្រប់គ្រាន់ទេ។ សូមពិនិត្យទំនិញដែលបានសម្គាល់។'));
  expect(toast.error).not.toHaveBeenCalledWith('One or more cart items are unavailable in the requested quantity.');
});

it('uses the localized generic fallback for unexpected checkout server errors', async () => {
  await setupShipping({ lang: 'CN', location: 'Saved VET branch' });
  axios.post.mockRejectedValue({ response: { status: 500, data: { message: 'Checkout failed', error: 'internal details must not be shown' } } });

  fireEvent.click(screen.getByRole('button', { name: '提交订单' }));

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('结账失败'));
  expect(screen.queryByText('internal details must not be shown')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '提交订单' })).toBeEnabled();
  expect(axios.delete).not.toHaveBeenCalled();
});

it.each(['EN', 'KH', 'CN'])('focuses each explicitly selected carrier after its localized UI commits in %s', async lang => {
  const { locationInput } = await setupShipping({ lang });
  const initialRequests = axios.get.mock.calls.length;
  const [vet, jnt] = document.querySelectorAll('input[name="shipping_method"]');
  const originalPlaceholder = locationInput.placeholder;
  expect(vet).toBeChecked();
  fireEvent.click(vet);
  expect(locationInput).toHaveFocus();
  fireEvent.change(locationInput, { target: { value: 'Existing branch' } });
  locationInput.setSelectionRange(4, 4);
  vet.focus();
  fireEvent.click(vet);
  expect(locationInput).toHaveFocus();
  expect(locationInput).toHaveValue('Existing branch');
  expect(locationInput.selectionStart).toBe(4);
  expect(locationInput.selectionEnd).toBe(4);
  // Native radio activation uses the same onChange path for mouse/touch/keyboard.
  jnt.focus();
  fireEvent.click(jnt);
  expect(jnt).toBeChecked();
  expect(locationInput).toHaveFocus();
  expect(locationInput.placeholder).not.toBe(originalPlaceholder);
  expect(locationInput).toHaveValue(''); // Existing carrier-switch clearing rule.
  fireEvent.change(locationInput, { target: { value: 'J&T branch' } });
  fireEvent.click(jnt);
  expect(locationInput).toHaveValue('J&T branch');
  fireEvent.click(vet);
  expect(vet).toBeChecked();
  expect(locationInput).toHaveFocus();
  expect(locationInput).toHaveValue('');
  expect(locationInput).toHaveAttribute('placeholder', originalPlaceholder);
  expect(locationInput).not.toHaveAttribute('aria-invalid', 'true');
  expect(axios.get).toHaveBeenCalledTimes(initialRequests);
  expect(axios.post).not.toHaveBeenCalled();
});

it.each(['VET', 'J&T Express'])('preserves shipping fee and checkout payload after focusing %s', async method => {
  const { locationInput, container } = await setupShipping();
  const radio = container.querySelectorAll('input[name="shipping_method"]')[method === 'VET' ? 0 : 1];
  const totalBefore = container.querySelector('.order-review-total').textContent;
  fireEvent.click(radio);
  expect(locationInput).toHaveFocus();
  fireEvent.change(locationInput, { target: { value: 'Customer branch' } });
  expect(container.querySelector('.order-review-total').textContent).toBe(totalBefore);
  axios.post.mockResolvedValue({ data: { order: { id: 123 } } });
  axios.delete.mockResolvedValue({});
  fireEvent.click(screen.getByRole('button', { name: 'Place Order', exact: true }));
  await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(1));
  expect(axios.post).toHaveBeenCalledWith('/checkout', {
    customer_name: 'Recipient', customer_phone: '012345678', customer_email: 'fixture@example.test',
    delivery_location: 'Customer branch', shipping_method: method, shipping_fee: 2,
    payment_method: 'KHQR', locale: 'EN',
    address_detail: '', delivery_note: '', telegram_number: '',
    province: 'Banteay Meanchey Province', district_khan: 'Mongkol Borei District',
    commune_sangkat: 'Banteay Neang Commune', village: 'Ou Thum',
    cart: [{ id: 7, product_variant_id: null, quantity: 1, options: { color: '', size: '', sizeType: '' } }],
  });
  await waitFor(() => expect(axios.delete).toHaveBeenCalledWith('/cart'));
});

it('routes a committed PayWay QR failure to retry the same payment and clears the submitted cart', async () => {
  localStorage.setItem('token', 'test-token');
  localStorage.setItem('cart', JSON.stringify([{ id: 7, quantity: 1 }]));
  localStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify({ shipping_method: 'VET', delivery_location: 'Saved branch' }));
  axios.get.mockImplementation(async url => ({ data: url === '/me' ? { id: 1, role: 'customer', email: 'fixture@example.test' }
    : url === '/me/addresses' ? { addresses: [home] }
      : url === '/orders' ? []
        : [{ id: 7, quantity: 1, product: { id: 7, name: 'Snapshot item', selling_price: 61, category: { name: 'Hat' } } }] }));
  axios.delete.mockResolvedValue({});
  const committedOrder = { id: 165, status: 'pending', payment_method: 'ABA' };
  const failedAttempt = { id: 801, order_id: 165, merchant_tran_id: 'BBS-QR-FAILED-165', status: 'failed', can_retry: true };
  axios.post.mockRejectedValue({ response: { status: 422, data: {
    error_code: 'payway_qr_failed', order: committedOrder, payment_transaction: failedAttempt,
  } } });
  function LocationProbe() {
    const location = useLocation();
    return <output data-testid="current-route">{location.pathname}|{JSON.stringify(location.state || {})}</output>;
  }
  render(<MemoryRouter initialEntries={['/checkout']}><Routes>
    <Route path="/checkout" element={<><LocationProbe /><Checkout lang="EN" /></>} />
    <Route path="/aba-payment/:merchantTranId" element={<LocationProbe />} />
  </Routes></MemoryRouter>);

  await screen.findByText('Snapshot item');
  await waitFor(() => expect(JSON.parse(localStorage.getItem(CHECKOUT_DRAFT_KEY)).customer_email).toBe('fixture@example.test'));
  fireEvent.click(screen.getByText(langData.EN.paymentAba).closest('label'));
  fireEvent.click(screen.getByRole('button', { name: 'Place Order', exact: true }));

  await waitFor(() => expect(screen.getByTestId('current-route')).toHaveTextContent('/aba-payment/BBS-QR-FAILED-165'));
  const route = JSON.parse(screen.getByTestId('current-route').textContent.split('|')[1]);
  expect(route.order).toEqual(committedOrder);
  expect(route.paymentTransaction).toEqual(failedAttempt);
  expect(route.paywayQrInitializationFailed).toBe(true);
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(axios.post.mock.calls[0][0]).toBe('/checkout');
  expect(axios.delete).toHaveBeenCalledWith('/cart');
  expect(localStorage.getItem('cart')).toBeNull();
  expect(localStorage.getItem(CHECKOUT_DRAFT_KEY)).toBeNull();
  expect(toast.error).toHaveBeenCalledWith(langData.EN.orderQrFailed);
});

it.each(['EN', 'KH', 'CN'])('%s shows localized product codes and customer variant details without technical size type', async lang => {
  localStorage.setItem('token', 'test-token');
  axios.get.mockImplementation(async url => ({ data: url === '/me' ? { id: 1, role: 'customer', email: 'fixture@example.test' }
    : url === '/me/addresses' ? { addresses: [home] }
      : url === '/orders' ? []
        : [{ id: 31, product_variant_id: 51, quantity: 2, selected_color: 'Brown', selected_size: '44',
          variant: { id: 51, variant_sku: 'BBS-SHOE-BRN-44', color: 'Brown', size: '44', size_type: 'shoe', selling_price: 22 },
          product: { id: 7, name: 'Leather Shoe', product_code: 'BBS-SH-007', selling_price: 24, category: { name: 'Shoes' } } }] }));
  const t = langData[lang];
  const productCodeLabel = { EN: 'Product Code', KH: 'កូដផលិតផល', CN: '产品代码' }[lang];
  render(<MemoryRouter><Checkout lang={lang} /></MemoryRouter>);

  expect(await screen.findByText('Leather Shoe')).toBeInTheDocument();
  expect(screen.getByText(`${productCodeLabel}: BBS-SH-007`)).toBeInTheDocument();
  expect(screen.getByText('BBS-SHOE-BRN-44')).toBeInTheDocument();
  expect(screen.getByText(`Brown · ${t.variantSize} 44`)).toBeInTheDocument();
  expect(screen.queryByText(/^shoe$/i)).not.toBeInTheDocument();
  expect(screen.getByText('x 2')).toBeInTheDocument();
  expect(document.querySelector('.order-variant-row em')).toHaveTextContent('$44.00');
  expect(document.querySelector('input[name="payment_method"]:checked')).toBeInTheDocument();
  expect(document.querySelector('input[name="shipping_method"]:checked')).toBeInTheDocument();
  expect(screen.getByText(t.paymentKhqrDescription)).toBeInTheDocument();
});

it('shows the calculated purchase tier and actual free-shipping rule explanation', async () => {
  localStorage.setItem('token', 'test-token');
  axios.get.mockImplementation(async url => ({ data: url === '/me' ? { id: 1, role: 'customer', email: 'fixture@example.test' }
    : url === '/me/addresses' ? { addresses: [home] }
      : url === '/orders' ? Array.from({ length: 4 }, () => ({ status: 'completed' }))
        : [{ id: 31, quantity: 2, product: { id: 7, name: 'Leather Shoe', selling_price: 22, category: { name: 'Shoes' } } }] }));
  render(<MemoryRouter><Checkout lang="EN" /></MemoryRouter>);

  expect(await screen.findByText('5th+ purchase benefit')).toBeInTheDocument();
  expect(screen.getByText(langData.EN.freeDeliveryTwoPairsShoes)).toBeInTheDocument();
  expect(screen.getByText(`${langData.EN.shoePairsInCart}: 2`)).toBeInTheDocument();
  expect(screen.getAllByText('FREE').length).toBeGreaterThan(0);
});

it('marks the repeat-offer preview as loading until completed orders are available', async () => {
  localStorage.setItem('token', 'test-token');
  let resolveOrders;
  axios.get.mockImplementation(url => {
    if (url === '/me') return Promise.resolve({ data: { id: 1, role: 'customer', email: 'fixture@example.test' } });
    if (url === '/me/addresses') return Promise.resolve({ data: { addresses: [home] } });
    if (url === '/orders') return new Promise(resolve => { resolveOrders = resolve; });
    return Promise.resolve({ data: [{ id: 31, quantity: 1, product: { id: 7, name: 'Bag', selling_price: 25, category: { name: 'Bags' } } }] });
  });
  render(<MemoryRouter><Checkout lang="EN" /></MemoryRouter>);

  expect(await screen.findByText('Bag')).toBeInTheDocument();
  await waitFor(() => expect(resolveOrders).toBeDefined());
  expect(screen.getByRole('status')).toHaveTextContent(langData.EN.loading);
  expect(screen.queryByText(langData.EN.calculatedAtCheckout)).not.toBeInTheDocument();

  await act(async () => resolveOrders({ data: [] }));
  expect(await screen.findByText('First purchase')).toBeInTheDocument();
  expect(screen.getByText('$0.00')).toBeInTheDocument();
});

it('shows a cart loading state instead of an empty order summary until the request resolves', async () => {
  localStorage.setItem('token', 'test-token');
  let resolveCart;
  axios.get.mockImplementation(url => {
    if (url === '/cart') return new Promise(resolve => { resolveCart = resolve; });
    if (url === '/me') return Promise.resolve({ data: { id: 1, role: 'customer', email: 'fixture@example.test' } });
    if (url === '/me/addresses') return Promise.resolve({ data: { addresses: [home] } });
    if (url === '/orders') return Promise.resolve({ data: [] });
    return Promise.resolve({ data: [] });
  });
  render(<MemoryRouter><Checkout lang="EN" /></MemoryRouter>);
  await waitFor(() => expect(resolveCart).toBeDefined());

  expect(screen.getByRole('status')).toHaveTextContent(langData.EN.loadingCart);
  expect(screen.queryByText(langData.EN.cartEmpty)).not.toBeInTheDocument();
  expect(screen.queryByText('Subtotal')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Place Order' })).toBeDisabled();

  await act(async () => resolveCart({ data: [] }));
  expect(await screen.findByText('Your cart is empty')).toBeInTheDocument();
  expect(screen.queryByText(langData.EN.loadingCart)).not.toBeInTheDocument();
});
