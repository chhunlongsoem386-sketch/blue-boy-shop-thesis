// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import axios from 'axios';
import CustomerOrderDetail from './CustomerOrderDetail';
import Invoice from './Invoice';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import langData from '../lang';
vi.mock('axios', () => ({ default: { defaults: { baseURL: '/api' }, get: vi.fn() } }));
vi.mock('jspdf', () => ({ default: vi.fn() }));
vi.mock('html2canvas', () => ({ default: vi.fn() }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const saved = { id: 134, order_type: 'online', status: 'completed', created_at: '2026-09-29T10:00:00Z', payment_method: 'ABA', shipping_method: 'J&T Express', subtotal_amount: '122.00', discount_amount: '4.00', shipping_fee: '0.00', total_amount: '118.00', items: [{ id: 1, product_name: 'Snapshot item', quantity: 2, price: 61 }] };
function show(Component, patch = {}, lang = 'EN') {
  axios.get.mockImplementation(url => Promise.resolve({ data: url === '/products' ? [] : { ...saved, ...patch } }));
  const view = render(<MemoryRouter initialEntries={['/orders/134']}><Routes><Route path='/orders/:id' element={<Component lang={lang} />} /></Routes></MemoryRouter>);
  return view;
}
for (const [name, Component, selector] of [['Detail', CustomerOrderDetail, '.admin-order-detail-totals'], ['Invoice', Invoice, '.invoice-totals-box']]) {
  it.each(['EN', 'KH', 'CN'])(`${name} shows generic persisted discounts and free shipping in %s`, async lang => {
    const { container } = show(Component, {}, lang);
    await screen.findByText('Snapshot item');
    const totals = within(container.querySelector(selector)); const t = langData[lang];
    expect(totals.getByText(t.discountAmount)).toBeInTheDocument();
    if (Component === CustomerOrderDetail) {
      expect(totals.queryByText(t.repeatCustomerOffer)).not.toBeInTheDocument();
      expect(totals.getByText('J&T Express')).toBeInTheDocument();
      expect(totals.getByText(t.telegramCheckoutFreeShipping)).toHaveClass('customer-order-detail__free');
    } else {
      expect(totals.queryByText(t.repeatCustomerOffer)).not.toBeInTheDocument();
    }
    for (const value of ['$122.00', '-$4.00', '$118.00', t.telegramCheckoutFreeShipping, 'J&T Express']) expect(totals.getByText(value)).toBeInTheDocument();
    expect(totals.queryByText(t.freeDeliveryTwoPairsShoes)).not.toBeInTheDocument();
  });
  it.each([0, 3, null, undefined, '', 'invalid', false, -1])(`${name} preserves shipping validity: %s`, async shipping_fee => {
    const { container } = show(Component, { shipping_fee }); await screen.findByText('Snapshot item');
    const totals = within(container.querySelector(selector));
    const row = totals.getByText(langData.EN.shipping).parentElement;
    expect(row.querySelector('strong')).toHaveTextContent(shipping_fee === 0 ? langData.EN.telegramCheckoutFreeShipping : shipping_fee === 3 ? '$3.00' : langData.EN.notAvailable);
  });
  it(`${name} preserves numeric zero subtotal and total instead of reconstructing them from items`, async () => {
    const { container } = show(Component, { subtotal_amount: 0, total_amount: 0 }); await screen.findByText('Snapshot item');
    const totals = within(container.querySelector(selector));
    expect(totals.getAllByText('$0.00')).toHaveLength(2);
    expect(totals.queryByText('$122.00')).not.toBeInTheDocument();
  });
  it(`${name} does not reconstruct missing saved totals from items or today's rules`, async () => {
    const { container } = show(Component, { subtotal_amount: null, total_amount: undefined }); await screen.findByText('Snapshot item');
    const totals = within(container.querySelector(selector));
    expect(totals.getAllByText(langData.EN.notAvailable)).toHaveLength(2);
    expect(totals.queryByText('$122.00')).not.toBeInTheDocument();
    expect(totals.queryByText('$118.00')).not.toBeInTheDocument();
  });
  it(`${name} preserves walk-in No delivery`, async () => {
    const { container } = show(Component, { order_type: 'walk_in', shipping_fee: 0 }); await screen.findByText('Snapshot item');
    const totals = within(container.querySelector(selector));
    expect(totals.getByText(langData.EN.noDelivery)).toBeInTheDocument();
    expect(totals.queryByText(langData.EN.telegramCheckoutFreeShipping)).not.toBeInTheDocument();
    expect(totals.queryByText('J&T Express')).not.toBeInTheDocument();
  });
}

it.each(['EN', 'KH', 'CN'])('shows the saved shipping destination with the carrier in %s without reconstructing the shipping rule', async lang => {
  const { container } = show(CustomerOrderDetail, {
    delivery_location: 'Customer branch', province: 'Phnom Penh', shipping_fee: '3.00', total_amount: '121.00',
  }, lang);
  await screen.findByText('Snapshot item');
  const totals = within(container.querySelector('.admin-order-detail-totals'));
  expect(totals.getByText('J&T Express')).toBeInTheDocument();
  expect(totals.getByText(`${langData[lang].deliveryLocation}: Customer branch · Phnom Penh`)).toBeInTheDocument();
  expect(totals.getByText('$3.00')).toBeInTheDocument();
  expect(totals.getByText('$121.00')).toBeInTheDocument();
  expect(totals.queryByText(langData[lang].outsideBanteayMeancheyDelivery)).not.toBeInTheDocument();
});

it('keeps discounts with no persisted source neutral instead of inferring Repeat Customer Offer from amount', async () => {
  const { container } = show(CustomerOrderDetail, { discount_amount: '10.00' });
  await screen.findByText('Snapshot item');
  const totals = within(container.querySelector('.admin-order-detail-totals'));
  expect(totals.getByText(langData.EN.discountAmount)).toBeInTheDocument();
  expect(totals.queryByText(langData.EN.repeatCustomerOffer)).not.toBeInTheDocument();
  expect(totals.getByText('-$10.00')).toBeInTheDocument();
});

it.each([
  ['pending', 'warning'],
  ['completed', 'success'],
  ['cancelled', 'danger'],
])('keeps the %s status visible once in the Order Detail header', async (status, statusClass) => {
  const { container } = show(CustomerOrderDetail, { status });
  await screen.findByText('Snapshot item');
  const statusBadge = container.querySelector('.admin-order-detail-title-row .admin-order-detail-status');
  expect(statusBadge).toHaveClass(statusClass);
  expect(statusBadge).toHaveTextContent(langData.EN[status]);
  expect(screen.getAllByText(langData.EN[status], { exact: true })).toHaveLength(2);
  expect(screen.getByRole('heading', { name: langData.EN.orderStatus })).toBeInTheDocument();
  expect(container.querySelector('.customer-order-status-card select')).toBeNull();
  expect(container.querySelector('.customer-order-status-card')).toHaveTextContent(langData.EN[status]);
});

it.each(['EN', 'KH', 'CN'])('renders the customer-safe order detail header and four read-only info cards in %s', async lang => {
  const { container } = show(CustomerOrderDetail, {
    customer_name: 'BBS Customer', customer_phone: '012345678', customer_email: 'customer@example.test',
    shipping_method: 'J&T Express', delivery_location: 'Phnom Penh', payment_method: 'ABA', status: 'completed',
  }, lang);
  await screen.findByText('Snapshot item');
  const t = langData[lang];
  expect(screen.getByRole('link', { name: t.backToOrders })).toHaveAttribute('href', '/orders');
  expect(screen.getAllByRole('link', { name: new RegExp(t.printInvoice) })[0]).toHaveAttribute('href', '/orders/134');
  expect(screen.getAllByRole('link', { name: new RegExp(t.downloadPdf) })[0]).toHaveAttribute('href', '/orders/134');
  expect(container.querySelectorAll('.admin-order-detail-info-grid > .admin-order-detail-card')).toHaveLength(4);
  expect(screen.getByRole('heading', { name: t.customerInformation })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: t.deliveryInformation })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: t.paymentInformation })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: t.orderStatus })).toBeInTheDocument();
  expect(screen.getByText('BBS Customer')).toBeInTheDocument();
  expect(screen.getByText('012345678')).toBeInTheDocument();
  expect(screen.getByText('customer@example.test')).toBeInTheDocument();
  expect(screen.getAllByText('J&T Express').length).toBeGreaterThan(0);
  expect(container.querySelector('.customer-order-status-card select')).toBeNull();
  expect(container.querySelector('.customer-order-status-card')).toHaveTextContent(t.completed);
  const summary = within(container.querySelector('.admin-order-detail-totals'));
  for (const value of ['$122.00', '-$4.00', '$118.00']) expect(summary.getByText(value)).toBeInTheDocument();
  expect(container.querySelector('.customer-order-detail-timeline')).toBeInTheDocument();
});

it('preserves customer, delivery, multi-item, and timeline details in responsive semantic sections', async () => {
  const { container } = show(CustomerOrderDetail, {
    customer_name: 'BBS Customer',
    customer_phone: '012345678',
    customer_email: 'customer@example.com',
    telegram_number: null,
    shipping_method: 'J&T Express',
    delivery_location: 'Phnom Penh',
    address_detail: 'Street 12, House 34',
    province: 'Phnom Penh',
    district_khan: 'Chamkar Mon',
    commune_sangkat: 'Toul Tum Poung',
    village: 'Village 4',
    updated_at: '2026-09-30T10:00:00Z',
    items: [
      { id: 1, product_name: 'Snapshot item', product_code: 'BBS-001', variant_sku: 'BBS-001-BLUE-M', selected_color: 'Blue', selected_size: 'M', size_type: 'Clothing', quantity: 2, price: 61, image_url: '/images/one.webp' },
      { id: 2, product_name: 'អាវឯកសណ្ឋានពណ៌សសម្រាប់សិស្ស', product_code: 'BBS-002', variant_sku: 'BBS-002-WHITE-XL', selected_color: 'White', selected_size: 'XL', size_type: 'Clothing', quantity: 1, price: 30 },
    ],
  });
  await screen.findByText('Snapshot item');

  expect(screen.getByText('BBS Customer')).toBeInTheDocument();
  expect(screen.getByText('customer@example.com')).toBeInTheDocument();
  expect(screen.getByText(langData.EN.notProvided || langData.EN.notAvailable)).toBeInTheDocument();
  expect(screen.getByText('Street 12, House 34')).toBeInTheDocument();
  expect(screen.getByText('Chamkar Mon')).toBeInTheDocument();
  expect(screen.getByText('Village 4')).toBeInTheDocument();

  const table = screen.getByRole('table', { name: langData.EN.orderItems });
  expect(within(table).getAllByRole('row')).toHaveLength(3);
  expect(within(table).getByRole('columnheader', { name: langData.EN.product })).toBeInTheDocument();
  expect(within(table).getByRole('columnheader', { name: langData.EN.sku })).toBeInTheDocument();
  expect(within(table).getByText('អាវឯកសណ្ឋានពណ៌សសម្រាប់សិស្ស')).toBeInTheDocument();
  expect(within(table).getByText('BBS-002-WHITE-XL')).toBeInTheDocument();
  expect(within(table).getByText('Blue · Size M')).toBeInTheDocument();
  expect(within(table).getByText('White · Size XL')).toBeInTheDocument();
  expect(within(table).queryByText('Clothing')).not.toBeInTheDocument();
  expect(within(table).getByAltText('Snapshot item').getAttribute('src')).toMatch(/\/storage\/images\/one\.webp$/);
  expect(within(table).getByText('Product Code / SKU: BBS-001')).toBeInTheDocument();
  const firstItemRow = within(table).getAllByRole('row')[1];
  expect(within(firstItemRow).getByText('2')).toBeInTheDocument();
  expect(within(firstItemRow).getByText('$61.00')).toBeInTheDocument();
  expect(within(firstItemRow).getByText('$122.00')).toBeInTheDocument();
  expect(within(table).getByText('$122.00')).toBeInTheDocument();
  expect(within(table).getAllByText('$30.00')).toHaveLength(2);
  expect(container.querySelectorAll('.admin-order-detail-item-row')).toHaveLength(2);

  const timeline = container.querySelector('.customer-order-detail-timeline');
  expect(within(timeline).getByText(langData.EN.orderPlaced)).toBeInTheDocument();
  expect(within(timeline).getByText(langData.EN.lastUpdated)).toBeInTheDocument();
  expect(timeline.querySelectorAll(':scope > div')).toHaveLength(2);
  expect(container.querySelector('.admin-order-detail-hero-icon')).toBeInTheDocument();
  expect(container.querySelector('.admin-order-detail-header .customer-order-detail-actions')).toBeInTheDocument();
  expect(container.querySelector('.admin-order-detail-layout > .admin-order-detail-main')).toBeInTheDocument();
  expect(container.querySelector('.admin-order-detail-layout > .admin-order-detail-side')).toBeInTheDocument();
  expect(container.querySelectorAll('.admin-order-detail-side > .admin-order-detail-card')).toHaveLength(2);
  expect(container.querySelector('.admin-order-detail-side [aria-label="Order Actions"]')).toBeNull();
});

it.each([
  [{ selected_color: '', selected_size: '39', size_type: 'Shoe' }, 'Size 39'],
  [{ selected_color: 'Black', selected_size: '', size_type: 'Shoe' }, 'Black'],
  [{ selected_color: '', selected_size: '', size_type: 'Shoe' }, ''],
])('shows only customer-selected color/size and omits technical size_type: %o', async (variant, expected) => {
  const { container } = show(CustomerOrderDetail, {
    items: [{ id: 5, product_name: 'Variant snapshot', product_code: 'BBS-005', variant_sku: 'BBS-005-OWNER', ...variant, quantity: 1, price: 22 }],
  });
  await screen.findByText('Variant snapshot');
  const table = screen.getByRole('table', { name: langData.EN.orderItems });
  const variantCell = container.querySelector('.admin-order-detail-variant-cell');
  expect(variantCell).toHaveTextContent(expected);
  expect(variantCell).not.toHaveTextContent('Shoe');
  if (!expected) expect(variantCell).toBeEmptyDOMElement();
  expect(within(table).getByText('BBS-005-OWNER')).toBeInTheDocument();
});

it.each(['EN', 'KH', 'CN'])('localizes the customer-facing size label in %s', async lang => {
  const { container } = show(CustomerOrderDetail, {
    items: [{ id: 6, product_name: 'Localized variant', selected_color: 'Black', selected_size: '39', size_type: 'Shoe', quantity: 1, price: 22 }],
  }, lang);
  await screen.findByText('Localized variant');
  expect(container.querySelector('.admin-order-detail-variant-cell')).toHaveTextContent(`Black · ${langData[lang].size} 39`);
  expect(container.querySelector('.admin-order-detail-variant-cell')).not.toHaveTextContent('Shoe');
});

it('keeps PDF generation behind the existing explicit download action', async () => {
  const pdf = { internal: { pageSize: { getWidth: () => 210, getHeight: () => 297 } }, addImage: vi.fn(), save: vi.fn() };
  jsPDF.mockImplementation(function () { return pdf; });
  const canvas = { width: 800, height: 1000, toDataURL: vi.fn(() => 'data:image/png;base64,mocked') };
  html2canvas.mockResolvedValue(canvas);
  show(Invoice);
  await screen.findByText('Snapshot item');
  expect(html2canvas).not.toHaveBeenCalled(); expect(jsPDF).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: langData.EN.downloadPdf }));
  await waitFor(() => expect(pdf.save).toHaveBeenCalledWith('INV-2026-0134.pdf'));
  expect(html2canvas).toHaveBeenCalledWith(expect.any(HTMLElement), { scale: 3, useCORS: true, backgroundColor: '#ffffff' });
  expect(jsPDF).toHaveBeenCalledWith('p', 'mm', 'a4');
  expect(pdf.addImage).toHaveBeenCalledWith('data:image/png;base64,mocked', 'PNG', expect.any(Number), expect.any(Number), expect.any(Number), expect.any(Number));
  expect(screen.getByRole('button', { name: langData.EN.downloadPdf })).toBeEnabled();
});
