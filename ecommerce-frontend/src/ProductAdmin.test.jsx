// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import axios from 'axios';
import { toast } from 'react-toastify';
import { confirmToast } from './utils/notify';
import ProductAdmin from './ProductAdmin';
import Footer from './components/Footer';
import langData from './lang';
vi.mock('axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('./utils/notify', () => ({ confirmToast: vi.fn() }));
vi.mock('./utils/sounds', () => ({ playSuccess: vi.fn(), playError: vi.fn(), playAddToCart: vi.fn() }));
const products = [{ id: 49, name: 'Shirt', is_active: true, selling_price: 20, stock: 10, category_id: 1 }, { id: 48, name: 'Hidden', is_active: false, stock: 1, category_id: 1 }];
beforeEach(() => {
  localStorage.setItem('user', JSON.stringify({ role: 'admin' }));
  axios.get.mockImplementation(url => Promise.resolve({ data: url === '/products' ? products : url === '/products/best-sellers' ? [] : [{ id: 1, name: 'Clothes' }] }));
});
afterEach(() => { cleanup(); localStorage.clear(); delete axios.defaults; vi.resetAllMocks(); vi.unstubAllGlobals(); });
async function setup(mode = 'admin', lang = 'EN') {
  const view = render(<MemoryRouter><Routes><Route path="/" element={<ProductAdmin mode={mode} lang={lang} />} /><Route path="/login" element={<p>Login destination</p>} /><Route path="/admin/products/49/edit" element={<p>Edit destination</p>} /><Route path="/admin/products/49/variants" element={<p>Shirt variants destination</p>} /><Route path="/admin/products/48/variants" element={<p>Hidden variants destination</p>} /><Route path="/product/49" element={<p>Preview destination</p>} /><Route path="/admin/products/new" element={<p>Add destination</p>} /><Route path="/admin/products/restore" element={<p>Restore destination</p>} /></Routes><CurrentPath /></MemoryRouter>);
  if (mode === 'shop') {
    await waitFor(() => expect(axios.get).toHaveBeenCalledWith('/products'));
  } else {
    await screen.findAllByText('Shirt');
  }
  return view;
}
function CurrentPath() {
  const location = useLocation();
  return <><span data-testid="current-path">{location.pathname}</span><span data-testid="route-state">{JSON.stringify(location.state || {})}</span></>;
}
function openMenu(container = document, selector = '.admin-product-table-actions', index = 0, lang = 'EN') {
  const group = container.querySelectorAll(selector)[index];
  fireEvent.click(within(group).getByRole('button', { name: langData[lang].productActionsMore }));
  return within(screen.getByRole('menu'));
}
it('shows Edit/Variants/More in each row, keeps Preview in More, and disables sharing hidden products', async () => {
  const { container } = await setup();
  for (const selector of ['.admin-product-table-actions']) {
    for (const index of [0, 1]) {
      const group = container.querySelectorAll(selector)[index];
      expect([...group.querySelectorAll('button, a')].map(node => node.textContent.trim())).toEqual(['Edit', 'Variants (0)', 'More']);
      expect(within(group).queryByRole('link', { name: 'Preview' })).not.toBeInTheDocument();
      const menu = openMenu(container, selector, index);
      const preview = menu.getByRole('menuitem', { name: 'Preview' });
      expect(preview.tagName).toBe('A');
      expect(preview).toHaveAttribute('href', `/product/${products[index].id}`);
      expect(menu.queryByRole('menuitem', { name: langData.EN.manageVariants })).not.toBeInTheDocument();
      const share = menu.getByRole('menuitem', { name: 'Share to Telegram' });
      if (index === 0) expect(share).toBeEnabled(); else expect(share).toBeDisabled();
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    }
  }
});
it.each(['shop', 'staff'])('hides sharing and More in %s mode', async mode => {
  await setup(mode);
  expect(screen.queryByText('Share to Telegram')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'More' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /Manage Variants/ })).not.toBeInTheDocument();
});
it('hides sharing for staff even in admin mode', async () => {
  localStorage.setItem('user', JSON.stringify({ role: 'staff' }));
  const { container } = await setup(); openMenu(container);
  expect(screen.queryByText('Share to Telegram')).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /Manage Variants/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('menuitem', { name: langData.EN.manageVariants })).not.toBeInTheDocument();
});
it.each(['EN', 'KH', 'CN'].flatMap(lang => products.map(product => [lang, product.name, product.id])))('opens the correct product variant page directly from the row in %s for %s', async (lang, name, id) => {
  const { container } = await setup('admin', lang);
  const action = within(container.querySelector('.admin-product-table-panel')).getByRole('link', { name: `${langData[lang].manageVariants}: ${name} (0)` });
  expect(action).toHaveTextContent(`${langData[lang].variantCount} (0)`);
  expect(action).toHaveAttribute('href', `/admin/products/${id}/variants`);
  fireEvent.click(action);
  expect(await screen.findByText(`${name} variants destination`)).toBeInTheDocument();
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(axios.post).not.toHaveBeenCalled();
  expect(axios.put).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
});
it.each(['EN', 'KH', 'CN'])('shows current per-product variant counts, including missing and empty variants in %s', async lang => {
  const listedProducts = [
    { ...products[0], variants: [{ id: 1 }, { id: 2 }, { id: 3 }] },
    { ...products[1], variants: [] },
    { ...products[1], id: 47, name: 'Missing variants' },
    { ...products[1], id: 46, name: 'Null variants', variants: null },
  ];
  axios.get.mockImplementation(url => Promise.resolve({ data: url === '/products' ? listedProducts : [{ id: 1, name: 'Clothes' }] }));
  const { container } = await setup('admin', lang);
  const actionGroups = container.querySelectorAll('.admin-product-table-actions');
  expect(actionGroups).toHaveLength(4);
  for (const [index, count] of [3, 0, 0, 0].entries()) {
    const product = listedProducts[index];
    const action = within(actionGroups[index]).getByRole('link', { name: `${langData[lang].manageVariants}: ${product.name} (${count})` });
    expect(action).toHaveTextContent(`${langData[lang].variantCount} (${count})`);
    expect(action).toHaveAttribute('href', `/admin/products/${product.id}/variants`);
    expect(within(actionGroups[index]).getAllByRole('link')).toHaveLength(1);
  }
  expect(axios.get.mock.calls).toEqual([['/products'], ['/categories']]);
  expect(axios.post).not.toHaveBeenCalled();
  expect(axios.put).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
});
it.each(['EN', 'KH', 'CN'])('preserves Preview navigation from the translated More menu in %s', async lang => {
  const { container } = await setup('admin', lang);
  fireEvent.click(openMenu(container, undefined, 0, lang).getByRole('menuitem', { name: langData[lang].productPreview }));
  expect(await screen.findByText('Preview destination')).toBeInTheDocument();
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(axios.post).not.toHaveBeenCalled();
  expect(axios.put).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
});
it('sends only route ID and prevents duplicate sharing while pending', async () => {
  let resolve;
  axios.post.mockImplementation(() => new Promise(done => { resolve = done; }));
  const { container } = await setup();
  fireEvent.click(openMenu(container).getByRole('menuitem', { name: 'Share to Telegram' }));
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  const pending = openMenu(container).getByRole('menuitem', { name: 'Sharing...' });
  expect(pending).toBeDisabled(); fireEvent.click(pending);
  expect(axios.post).toHaveBeenCalledExactlyOnceWith('/admin/products/49/share-telegram');
  resolve({ status: 200 });
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Product shared to Telegram ✅'));
  expect(screen.getByRole('menuitem', { name: 'Share to Telegram' })).toBeEnabled();
});
it.each(['EN', 'KH', 'CN'])('confirms the reusable Shop launch action and disables it while sending in %s', async lang => {
  let resolve;
  confirmToast.mockResolvedValueOnce(true);
  axios.post.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  const { container } = await setup('admin', lang);
  const t = langData[lang];
  const action = screen.getByRole('button', { name: t.telegramShopLaunchAction });
  fireEvent.click(action);
  await waitFor(() => expect(confirmToast).toHaveBeenCalledWith(t.telegramShopLaunchConfirm, {
    title: t.telegramShopLaunchConfirmTitle,
    confirmText: t.telegramShopLaunchSend,
    cancelText: t.cancel,
  }));
  await waitFor(() => expect(axios.post).toHaveBeenCalledExactlyOnceWith('/admin/telegram/shop-launch-message'));
  expect(screen.getByRole('button', { name: t.telegramShopLaunchSending })).toBeDisabled();
  resolve({ status: 200 });
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith(t.telegramShopLaunchSent));
  expect(screen.getByRole('button', { name: t.telegramShopLaunchAction })).toBeEnabled();
  expect(container.querySelector('.admin-products-header-actions')).toBeInTheDocument();
});
it('does not send the Shop launch message when confirmation is cancelled', async () => {
  confirmToast.mockResolvedValueOnce(false);
  await setup('admin');
  fireEvent.click(screen.getByRole('button', { name: langData.EN.telegramShopLaunchAction }));
  await waitFor(() => expect(confirmToast).toHaveBeenCalled());
  expect(axios.post).not.toHaveBeenCalled();
});
it('opens only one Shop launch confirmation for rapid repeated clicks', async () => {
  let resolveConfirmation;
  confirmToast.mockReturnValueOnce(new Promise(resolve => { resolveConfirmation = resolve; }));
  await setup('admin');
  const action = screen.getByRole('button', { name: langData.EN.telegramShopLaunchAction });
  fireEvent.click(action);
  fireEvent.click(action);
  expect(confirmToast).toHaveBeenCalledTimes(1);
  resolveConfirmation(false);
  await waitFor(() => expect(axios.post).not.toHaveBeenCalled());
});
it.each([[422, 'This product cannot be shared to Telegram.'], [500, 'Unable to share product to Telegram.'], [401, 'You are not authorized to share this product.'], [403, 'You are not authorized to share this product.']])('safe failure %s', async (status, message) => {
  axios.post.mockRejectedValue({ response: { status, data: { message: 'secret' } } });
  const { container } = await setup(); fireEvent.click(openMenu(container).getByRole('menuitem', { name: 'Share to Telegram' }));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
});
it('preserves Delete confirmation/request and Edit navigation', async () => {
  confirmToast.mockResolvedValue(true); axios.delete.mockResolvedValue({});
  const { container } = await setup();
  fireEvent.click(openMenu(container).getByRole('menuitem', { name: 'Delete' }));
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  await waitFor(() => expect(axios.delete).toHaveBeenCalledWith('/products/49'));
  expect(confirmToast).toHaveBeenCalledWith(langData.EN.deleteProductConfirm, { confirmText: langData.EN.delete, cancelText: langData.EN.cancel });
  fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
  expect(await screen.findByText('Edit destination')).toBeInTheDocument();
});
it('does not delete when the existing confirmation is cancelled', async () => {
  confirmToast.mockResolvedValue(false);
  const { container } = await setup();
  fireEvent.click(openMenu(container).getByRole('menuitem', { name: 'Delete' }));
  await waitFor(() => expect(confirmToast).toHaveBeenCalled());
  expect(axios.delete).not.toHaveBeenCalled();
});
it.each(['EN', 'KH', 'CN'])('renders the translated header, KPIs, filters and table in order with existing icons/routes in %s', async lang => {
  const { container } = await setup('admin', lang); const t = langData[lang];
  expect(screen.queryByText(t.manageProducts)).not.toBeInTheDocument();
  const header = container.querySelector('.admin-products-header');
  const summary = container.querySelector('.admin-products-summary');
  const filters = container.querySelector('.admin-products-toolbar');
  const panel = container.querySelector('.admin-product-table-panel');
  expect(header).toHaveClass('admin-catalog-header');
  expect(within(header).getByRole('heading', { name: t.productsLabel, level: 1 })).toBeInTheDocument();
  expect(header.querySelector('.bi-box-seam')).toHaveAttribute('aria-hidden', 'true');
  expect(within(header).getByRole('button', { name: t.addProduct })).toBeInTheDocument();
  expect(within(header).getByRole('button', { name: t.restoreProducts })).toBeInTheDocument();
  const cards = summary.querySelectorAll('.admin-stat-card.admin-compact-metric');
  expect(cards).toHaveLength(4);
  expect([...cards].map(card => card.querySelector('.small').textContent)).toEqual([t.totalProducts, t.totalStock, t.lowStock, t.outOfStock]);
  expect([...cards].map(card => card.querySelector('.admin-products-metric-value').textContent)).toEqual(['2', '11', '1', '0']);
  expect(container.querySelectorAll('.admin-stat-card')).toHaveLength(4);
  expect(filters.querySelector('.admin-products-summary')).toBeNull();
  expect(filters.querySelector('.admin-stat-card')).toBeNull();
  expect(within(filters).getByRole('heading', { name: t.adminProductsSearchFilters })).toBeInTheDocument();
  expect(within(filters).getByRole('searchbox', { name: t.searchProduct })).toBeInTheDocument();
  for (const label of [t.filterCategory, t.stockStatus, t.filterVisibility, t.sortProducts]) {
    expect(within(filters).getByRole('combobox', { name: label })).toBeInTheDocument();
  }
  expect(within(filters).getByRole('button', { name: t.clearFilters })).toBeInTheDocument();
  expect(within(panel).getByRole('heading', { name: t.productsLabel, level: 2 })).toBeInTheDocument();
  expect(within(panel).queryByRole('button', { name: t.addProduct })).not.toBeInTheDocument();
  expect(within(panel).queryByRole('button', { name: t.restoreProducts })).not.toBeInTheDocument();
  const sections = [header, summary, filters, panel];
  for (let index = 0; index < sections.length - 1; index += 1) {
    expect(sections[index].compareDocumentPosition(sections[index + 1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
  expect([...screen.getAllByRole('columnheader')].map(node => node.textContent)).toEqual([t.product, t.productCodeSku, t.category, t.price, t.stock, t.status, t.actions]);
  for (const selector of ['.admin-product-table-actions']) {
    const group = within(container.querySelector(selector));
    expect(group.getByRole('button', { name: t.edit }).querySelector('.bi-pencil-square')).toBeInTheDocument();
    const variants = group.getByRole('link', { name: `${t.manageVariants}: Shirt (0)` });
    expect(variants).toHaveTextContent(`${t.variantCount} (0)`);
    expect(variants).toHaveAttribute('href', '/admin/products/49/variants');
    expect(variants.querySelector('.bi-boxes')).toHaveAttribute('aria-hidden', 'true');
    const menu = openMenu(container, selector, 0, lang);
    const preview = menu.getByRole('menuitem', { name: t.productPreview });
    expect(preview).toHaveAttribute('href', '/product/49'); expect(preview.querySelector('.bi-eye')).toBeInTheDocument();
    expect(menu.queryByRole('menuitem', { name: t.manageVariants })).not.toBeInTheDocument();
    expect(menu.getByRole('menuitem', { name: t.productShareTelegram }).querySelector('.bi-telegram')).toHaveAttribute('aria-hidden', 'true');
    expect(menu.getByRole('menuitem', { name: t.delete }).querySelector('.bi-trash')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  }
});
it.each(['KH', 'CN'])('translates pending/success/error sharing feedback in %s without changing request', async lang => {
  let resolve; axios.post.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  const { container } = await setup('admin', lang); const t = langData[lang];
  fireEvent.click(openMenu(container, undefined, 0, lang).getByRole('menuitem', { name: t.productShareTelegram }));
  expect(openMenu(container, undefined, 0, lang).getByRole('menuitem', { name: t.productSharingTelegram })).toBeDisabled();
  resolve({ status: 200 });
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith(t.productSharedTelegram));
  expect(axios.post).toHaveBeenCalledExactlyOnceWith('/admin/products/49/share-telegram');
  axios.post.mockRejectedValueOnce({ response: { status: 403 } });
  fireEvent.click(screen.getByRole('menuitem', { name: t.productShareTelegram }));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(t.productShareTelegramUnauthorized));
});
it.each(['EN', 'KH', 'CN'])('preserves visible/hidden toggle requests in %s', async lang => {
  axios.put.mockResolvedValue({}); const { container } = await setup('admin', lang); const t = langData[lang];
  for (const selector of ['.admin-product-table-actions']) {
    for (const [index, product] of products.entries()) {
      const menu = openMenu(container, selector, index, lang);
      const toggle = menu.getByRole('menuitem', { name: product.is_active ? t.productHideFromShop : t.productShowInShop });
      expect(toggle.querySelector(product.is_active ? '.bi-eye-slash' : '.bi-eye')).toHaveAttribute('aria-hidden', 'true');
      fireEvent.click(toggle);
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      await waitFor(() => expect(axios.put).toHaveBeenLastCalledWith(`/products/${product.id}/toggle-active`));
      await screen.findByRole('table');
    }
  }
  expect(axios.put).toHaveBeenCalledTimes(2); expect(axios.post).not.toHaveBeenCalled(); expect(axios.delete).not.toHaveBeenCalled();
});
it('opens only one menu, closes outside/Escape, and supports arrow-key navigation', async () => {
  const { container } = await setup();
  const trigger = within(container.querySelector('.admin-product-table-actions')).getByRole('button', { name: 'More' });
  trigger.focus(); fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  expect(screen.getByRole('menuitem', { name: 'Preview' })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
  expect(screen.getByRole('menuitem', { name: 'Share to Telegram' })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
  expect(screen.getByRole('menuitem', { name: 'Hide from Shop' })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'End' }); expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' }); expect(screen.getByRole('menuitem', { name: 'Preview' })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' }); expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Home' }); expect(screen.getByRole('menuitem', { name: 'Preview' })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  expect(trigger).toHaveFocus(); expect(trigger).toHaveAttribute('aria-expanded', 'false');
  openMenu(container); openMenu(container, '.admin-product-table-actions', 1);
  expect(screen.getAllByRole('menu')).toHaveLength(1); expect(screen.getByRole('menuitem', { name: 'Show in Shop' })).toBeInTheDocument();
  fireEvent.pointerDown(document.body); expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  openMenu(container); fireEvent.resize(window); expect(screen.queryByRole('menu')).not.toBeInTheDocument();
});
it.each(['EN', 'KH', 'CN'].flatMap(lang => [['addProduct', 'Add destination'], ['restoreProducts', 'Restore destination']].map(([labelKey, destination]) => [lang, labelKey, destination])))('keeps %s header action %s navigation', async (lang, labelKey, destination) => {
  const { container } = await setup('admin', lang);
  fireEvent.click(within(container.querySelector('.admin-products-header')).getByRole('button', { name: langData[lang][labelKey] }));
  expect(await screen.findByText(destination)).toBeInTheDocument();
});
it('preserves KPI values and shortcuts, filters, sorting and clearing with one list count', async () => {
  const extra = { id: 50, name: 'Bag', product_code: 'BAG-50', is_active: true, selling_price: 5, stock: 0, category_id: 2 };
  axios.get.mockImplementation(url => Promise.resolve({ data: url === '/products' ? [...products, extra] : [{ id: 1, name: 'Clothes' }, { id: 2, name: 'Bags' }] }));
  const { container } = await setup(); const t = langData.EN;
  const summary = container.querySelector('.admin-products-summary');
  const stats = summary.querySelectorAll('.admin-products-metric-value');
  expect([...stats].map(n => n.textContent)).toEqual(['3', '11', '1', '1']);
  expect(screen.getByRole('heading', { name: t.adminProductsSearchFilters })).toBeInTheDocument();
  const toolbar = within(container.querySelector('.admin-products-toolbar'));
  const search = toolbar.getByRole('searchbox'); const [category, stock, visibility, sort] = toolbar.getAllByRole('combobox');
  const names = () => [...container.querySelectorAll('.inventory-product-cell strong')].map(n => n.textContent);
  fireEvent.click(within(summary).getByRole('button', { name: /Low Stock\s*1/ }));
  expect(names()).toEqual(['Hidden']); expect(stock).toHaveValue('low');
  fireEvent.click(within(summary).getByRole('button', { name: /Out of stock\s*1/ }));
  expect(names()).toEqual(['Bag']); expect(stock).toHaveValue('out');
  fireEvent.click(within(summary).getByRole('button', { name: /Total Products\s*3/ }));
  expect(names()).toEqual(['Bag', 'Shirt', 'Hidden']); expect(stock).toHaveValue('all');
  fireEvent.change(search, { target: { value: 'BAG-50' } }); expect(names()).toEqual(['Bag']);
  expect([...stats].map(n => n.textContent)).toEqual(['3', '11', '1', '1']);
  expect(container.querySelector('.admin-filter-result-count')).toHaveTextContent(/^1 product$/);
  fireEvent.click(toolbar.getByRole('button', { name: t.clearFilters }));
  fireEvent.change(category, { target: { value: '1' } }); expect(names()).toEqual(['Shirt', 'Hidden']);
  fireEvent.change(stock, { target: { value: 'low' } }); expect(names()).toEqual(['Hidden']);
  fireEvent.click(toolbar.getByRole('button', { name: t.clearFilters }));
  fireEvent.change(visibility, { target: { value: 'active' } }); expect(names()).toEqual(['Bag', 'Shirt']);
  fireEvent.change(sort, { target: { value: 'price-high' } }); expect(names()).toEqual(['Shirt', 'Bag']);
  fireEvent.click(toolbar.getByRole('button', { name: t.clearFilters }));
  expect(names()).toEqual(['Bag', 'Shirt', 'Hidden']);
  expect(container.querySelectorAll('.admin-filter-result-count')).toHaveLength(1);
  expect(container.querySelector('.admin-filter-result-count')).toHaveTextContent('3 products');
  expect(axios.get).toHaveBeenCalledTimes(2); expect(axios.put).not.toHaveBeenCalled();
});
it('uses one responsive table after the filters and keeps Add Product available with no matches', async () => {
  const { container } = await setup();
  const filters = container.querySelector('.admin-products-toolbar');
  const panel = container.querySelector('.admin-product-table-panel');
  const table = screen.getByRole('table');
  expect(filters.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(table).toHaveClass('inventory-table');
  expect(table.closest('.table-responsive')).not.toBeNull();
  expect(screen.getAllByRole('table')).toHaveLength(1);
  expect(container.querySelector('.admin-product-mobile-list')).toBeNull();
  const header = container.querySelector('.admin-products-header');
  expect(within(header).getByRole('button', { name: 'Add Product' })).toBeInTheDocument();
  fireEvent.change(within(filters).getByRole('searchbox'), { target: { value: 'No matching product' } });
  expect(screen.getByText(langData.EN.noProductsFound)).toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(within(container.querySelector('.admin-product-table-panel')).getByRole('heading', { name: 'Products' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Add Product' }));
  expect(await screen.findByText('Add destination')).toBeInTheDocument();
});
it('shows a collapsed structured read-only variant disclosure with existing color grouping and semantic sizes', async () => {
  const variantData = [
    { id: 1, variant_sku: 'BLACK-40', color: ' black ', size: '40', stock_quantity: 0, low_stock_threshold: 5, sort_order: 10 },
    { id: 2, variant_sku: 'BROWN-XL', color: 'Brown', size: 'XL', stock_quantity: 5, low_stock_threshold: 0, sort_order: 20 },
    { id: 3, variant_sku: 'BLACK-29', color: 'BLACK', size: '29', stock_quantity: 6, low_stock_threshold: 5, sort_order: 30 },
    { id: 4, variant_sku: 'BROWN-XS', color: 'Brown', size: 'XS', stock_quantity: 7, low_stock_threshold: 5, sort_order: 40 },
    { id: 5, variant_sku: 'BLACK-30', color: 'black', size: '30', stock_quantity: 8, low_stock_threshold: 5, sort_order: 50 },
    { id: 6, variant_sku: 'BROWN-M', color: 'brown', size: 'M', stock_quantity: 9, low_stock_threshold: 5, sort_order: 60 },
    { id: 7, variant_sku: 'BLACK-39', color: 'black', size: '39', stock_quantity: 10, low_stock_threshold: 5, sort_order: 70 },
    { id: 8, variant_sku: 'BROWN-S', color: 'brown', size: 'S', stock_quantity: 11, low_stock_threshold: 5, sort_order: 80, is_active: false },
    { id: 9, variant_sku: 'BROWN-L', color: 'brown', size: 'L', stock_quantity: 12, low_stock_threshold: 5, sort_order: 90 },
    { id: 10, variant_sku: 'BROWN-XXL', color: 'brown', size: 'XXL', stock_quantity: 13, low_stock_threshold: 5, sort_order: 100 },
  ];
  const original = JSON.stringify(variantData);
  const variants = Object.freeze(variantData.map(variant => Object.freeze(variant)));
  const product = Object.freeze({ ...products[0], variants });
  axios.get.mockImplementation(url => Promise.resolve({ data: url === '/products' ? [product] : [] }));
  const { container } = await setup();
  const productRow = container.querySelector('.admin-product-table-panel tbody tr');
  const toggle = within(productRow).getByRole('button', { name: 'Product Variants: 10' });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(productRow.nextElementSibling).toHaveAttribute('hidden');
  toggle.focus();
  expect(toggle).toHaveFocus();
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const expandedRow = productRow.nextElementSibling;
  expect(expandedRow).toHaveClass('product-variant-expanded-row');
  expect(expandedRow).not.toHaveAttribute('hidden');
  expect(expandedRow.querySelector('td')).toHaveAttribute('colspan', '7');
  const variantTable = within(expandedRow).getByRole('table', { name: 'Product Variants: 10' });
  expect(within(variantTable).getAllByRole('row').slice(1).map(row => row.querySelector('td').textContent)).toEqual([
    'BLACK-29', 'BLACK-30', 'BLACK-39', 'BLACK-40',
    'BROWN-XS', 'BROWN-S', 'BROWN-M', 'BROWN-L', 'BROWN-XL', 'BROWN-XXL',
  ]);
  expect(within(variantTable).getByRole('cell', { name: 'BLACK' })).toBeInTheDocument();
  expect(within(variantTable).getAllByRole('cell', { name: 'black' })).toHaveLength(3);
  expect(within(variantTable).getByRole('cell', { name: '5' })).toBeInTheDocument();
  expect(within(variantTable).getByRole('row', { name: /BLACK-40/ })).toHaveTextContent(langData.EN.outOfStock);
  expect(within(variantTable).getByRole('row', { name: /BROWN-XL/ })).toHaveTextContent(langData.EN.lowStock);
  expect(within(variantTable).getByRole('row', { name: /BROWN-S/ })).toHaveTextContent(langData.EN.inactiveVariant);
  expect(within(expandedRow).queryByRole('button')).not.toBeInTheDocument();
  expect(within(expandedRow).queryByRole('textbox')).not.toBeInTheDocument();
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(productRow.nextElementSibling).toHaveAttribute('hidden');
  expect(JSON.stringify(variants)).toBe(original);
  expect(axios.get).toHaveBeenCalledTimes(2);
  expect(axios.post).not.toHaveBeenCalled();
  expect(axios.put).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
});
it('keeps the authoritative product stock, selling price, discount and stock status when variants exist', async () => {
  const product = { ...products[0], stock: 45, selling_price: 35, original_price: 50, variants: [
    { id: 1, variant_sku: 'SHIRT-S', color: 'Blue', size: 'S', stock_quantity: 100, selling_price: 99 },
    { id: 2, variant_sku: 'SHIRT-M', color: 'Blue', size: 'M', stock_quantity: 200, selling_price: 99 },
  ] };
  axios.get.mockImplementation(url => Promise.resolve({ data: url === '/products' ? [product] : [] }));
  const { container } = await setup();
  const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell');
  expect([...container.querySelectorAll('.admin-products-metric-value')].map(node => node.textContent)).toEqual(['1', '45', '0', '0']);
  expect(cells[3]).toHaveTextContent('$35.00');
  expect(cells[3]).toHaveTextContent(`30${langData.EN.percentOff}`);
  expect(cells[3]).not.toHaveTextContent('$99.00');
  expect(cells[4].querySelector('.inventory-stock-number')).toHaveTextContent(/^45$/);
  expect(cells[4]).toHaveTextContent(langData.EN.inventoryStockUnits);
  expect(cells[4]).not.toHaveTextContent('300');
  expect(cells[5]).toHaveTextContent(langData.EN.inStock);
  expect(axios.post).not.toHaveBeenCalled();
  expect(axios.put).not.toHaveBeenCalled();
});
it.each(['EN', 'KH', 'CN'])('localizes disclosure, fallback description and stock units in %s', async lang => {
  const product = { ...products[0], image_url: '/shirt.jpg', variants: [{ id: 1, variant_sku: 'SHIRT-S', color: 'Blue', size: 'S', stock_quantity: 8 }] };
  axios.get.mockImplementation(url => Promise.resolve({ data: url === '/products' ? [product, products[1]] : [] }));
  const { container } = await setup('admin', lang);
  const t = langData[lang];
  expect(screen.getByText(`${t.productVariants}: 1`)).toBeInTheDocument();
  expect(screen.getAllByText(t.noDescription)).toHaveLength(2);
  expect(screen.getAllByText(t.inventoryStockUnits)).toHaveLength(2);
  expect(screen.getByRole('img', { name: 'Shirt' })).toHaveAttribute('src', '/shirt.jpg');
  expect(container.querySelectorAll('.product-variant-toggle')).toHaveLength(1);
  const productRow = container.querySelector('.admin-product-table-panel tbody tr');
  fireEvent.click(within(productRow).getByRole('button', { name: `${t.productVariants}: 1` }));
  const expandedRow = productRow.nextElementSibling;
  expect(expandedRow).toHaveClass('product-variant-expanded-row');
  expect(expandedRow).not.toHaveAttribute('hidden');
  const variantTable = within(expandedRow).getByRole('table', { name: `${t.productVariants}: 1` });
  expect(within(variantTable).getByRole('columnheader', { name: t.variantSku })).toBeInTheDocument();
  expect(within(variantTable).getByRole('columnheader', { name: t.status })).toBeInTheDocument();
  expect(within(variantTable).getByRole('cell', { name: t.inStock })).toBeInTheDocument();
  const fallback = container.querySelectorAll('.inventory-product-image')[1];
  expect(fallback.querySelector('img')).toBeNull();
  expect(fallback.querySelector('.bi-image')).toHaveAttribute('aria-hidden', 'true');
});

const newArrivalFixtures = [
  { id: 49, name: 'Newest Shirt', created_at: '2026-10-30T10:00:00.000000Z', is_active: true, selling_price: 22, original_price: 30, image_url: '/storage/products/newest.jpg', category_id: 1 },
  { id: 5, name: 'Second Arrival', created_at: '2026-10-29T10:00:00.000000Z', is_active: true, selling_price: 18, category_id: 1 },
  { id: 22, name: 'Third Arrival', created_at: '2026-10-28T10:00:00.000000Z', is_active: true, selling_price: 16, category_id: 1 },
  { id: 3, name: 'Fourth Arrival', created_at: '2026-10-27T10:00:00.000000Z', is_active: true, selling_price: 14, category_id: 1 },
  { id: 19, name: 'Fifth Arrival', created_at: '2026-10-26T10:00:00.000000Z', is_active: true, selling_price: 12, category_id: 1 },
  { id: 7, name: 'Sixth Arrival', created_at: '2026-10-25T10:00:00.000000Z', is_active: true, selling_price: 10, category_id: 1 },
  { id: 8, name: 'Seventh Arrival', created_at: '2026-10-24T10:00:00.000000Z', is_active: true, selling_price: 8, category_id: 1 },
  { id: 1, name: 'Eighth Arrival', created_at: '2026-10-23T10:00:00.000000Z', is_active: true, selling_price: 6, category_id: 1 },
  { id: 999, name: 'Hidden Newest', created_at: '2026-10-31T10:00:00.000000Z', is_active: false, selling_price: 5, category_id: 1 },
];

function useNewArrivalFixtures() {
  axios.get.mockImplementation(url => Promise.resolve({
    data: url === '/products' ? newArrivalFixtures : url === '/products/best-sellers' ? [] : [{ id: 1, name: 'Clothes' }],
  }));
}

const bestSellerFixtures = [
  { id: 203, name: 'Top Seller', is_active: true, selling_price: 24, image_url: '/storage/products/top-seller.jpg' },
  { id: 202, name: 'Second Seller', is_active: true, selling_price: 18 },
  { id: 201, name: 'Third Seller', is_active: true, selling_price: 12 },
];

function useBestSellerFixtures() {
  axios.get.mockImplementation(url => Promise.resolve({
    data: url === '/products'
      ? newArrivalFixtures
      : url === '/products/best-sellers'
        ? bestSellerFixtures
        : [{ id: 1, name: 'Clothes' }],
  }));
}

function useCustomerShopFixtures(savedIds = []) {
  localStorage.setItem('user', JSON.stringify({ role: 'customer' }));
  localStorage.setItem('token', 'test-customer-session');
  axios.get.mockImplementation(url => Promise.resolve({
    data: url === '/products'
      ? newArrivalFixtures
      : url === '/products/best-sellers'
        ? bestSellerFixtures
        : url === '/me/wishlist'
          ? savedIds.map(id => ({ id }))
          : [{ id: 1, name: 'Clothes' }],
  }));
}

it('places New Arrivals directly after Categories and before the existing product sections', async () => {
  useNewArrivalFixtures();
  const { container } = await setup('shop', 'EN');
  const categorySection = container.querySelector('.shop-category-strip');
  const arrivalsSection = await waitFor(() => container.querySelector('#shop-section-new-arrivals'));
  const existingCategorySection = container.querySelector('#shop-section-category-1');

  expect(categorySection.nextElementSibling).toBe(arrivalsSection);
  expect(arrivalsSection.compareDocumentPosition(existingCategorySection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('places Best Sellers directly after New Arrivals and before the existing product sections', async () => {
  useBestSellerFixtures();
  const { container } = await setup('shop', 'EN');
  const arrivalsSection = await waitFor(() => container.querySelector('#shop-section-new-arrivals'));
  const bestSellersSection = await waitFor(() => container.querySelector('#shop-section-best-sellers'));
  const existingCategorySection = container.querySelector('#shop-section-category-1');

  expect(arrivalsSection.nextElementSibling).toBe(bestSellersSection);
  expect(bestSellersSection.compareDocumentPosition(existingCategorySection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('renders the backend sales ranking in order using the shared Home product tile and existing detail route', async () => {
  axios.defaults = { baseURL: 'https://api.example.test/api' };
  useBestSellerFixtures();
  const { container } = await setup('shop', 'EN');
  const section = await waitFor(() => container.querySelector('#shop-section-best-sellers'));
  const tiles = [...section.querySelectorAll('.shop-product-tile')];

  expect(tiles.map(tile => tile.querySelector('.shop-product-name').textContent)).toEqual([
    'Top Seller', 'Second Seller', 'Third Seller',
  ]);
  expect(tiles[0].querySelector('img')).toHaveAttribute('src', 'https://api.example.test/storage/products/top-seller.jpg');
  expect(tiles[0].querySelector('.shop-product-price')).toHaveTextContent('$24.00');
  expect(tiles[0].querySelector('.shop-product-view-details')).toHaveTextContent(langData.EN.viewDetails);

  fireEvent.click(tiles[0].querySelector('.shop-product-tile-link'));
  expect(screen.getByTestId('current-path')).toHaveTextContent('/product/203');
});

it.each(['EN', 'KH', 'CN'])('localizes the shared Home product detail action across all product sections in %s', async lang => {
  useBestSellerFixtures();
  const { container } = await setup('shop', lang);
  const t = langData[lang];
  const sections = await Promise.all([
    '#shop-section-new-arrivals',
    '#shop-section-best-sellers',
    '#shop-section-category-1',
  ].map(selector => waitFor(() => {
    const section = container.querySelector(selector);
    expect(section).toBeTruthy();
    return section;
  })));

  for (const section of sections) {
    const actions = [...section.querySelectorAll('.shop-product-view-details')];
    expect(actions.length).toBeGreaterThan(0);
    expect(actions.every(action => action.textContent === t.viewDetails)).toBe(true);
    expect(actions[0].closest('.shop-product-tile').tagName).toBe('ARTICLE');
  }

  fireEvent.click(sections[2].querySelector('.shop-product-view-details'));
  expect(screen.getByTestId('current-path')).toHaveTextContent('/product/49');
});

it('renders the decorative mascot asset on the shared Website Home tiles across all product sections', async () => {
  useBestSellerFixtures();
  const { container } = await setup('shop', 'EN');
  const sections = await Promise.all([
    '#shop-section-new-arrivals',
    '#shop-section-best-sellers',
    '#shop-section-category-1',
  ].map(selector => waitFor(() => {
    const section = container.querySelector(selector);
    expect(section).toBeTruthy();
    return section;
  })));

  for (const section of sections) {
    const tiles = [...section.querySelectorAll('.shop-product-tile')];
    expect(tiles.length).toBeGreaterThan(0);
    for (const tile of tiles) {
      const mascot = tile.querySelector('.home-product-mascot');
      expect(mascot).toHaveAttribute('src', '/images/bbs-product-hover-mascot.png');
      expect(mascot).toHaveAttribute('alt', '');
      expect(mascot).toHaveAttribute('aria-hidden', 'true');
    }
  }
});

it.each(['EN', 'KH', 'CN'])('loads saved hearts and adds/removes products using the customer wishlist API in %s', async lang => {
  useCustomerShopFixtures([49]);
  const { container } = await setup('shop', lang);
  const tile = await waitFor(() => {
    const found = [...container.querySelectorAll('.shop-product-tile')].find(card => card.querySelector('.shop-product-name')?.textContent === 'Newest Shirt');
    expect(found).toBeTruthy();
    return found;
  });
  const removeButton = within(tile).getByRole('button', { name: langData[lang].removeFromWishlist });
  expect(removeButton).toHaveAttribute('aria-pressed', 'true');
  expect(axios.get.mock.calls.filter(([url]) => url === '/me/wishlist')).toHaveLength(1);

  fireEvent.click(removeButton);
  await waitFor(() => expect(axios.delete).toHaveBeenCalledExactlyOnceWith('/me/wishlist/49'));
  expect(await within(tile).findByRole('button', { name: langData[lang].addToWishlist })).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByTestId('current-path')).toHaveTextContent('/');

  fireEvent.click(within(tile).getByRole('button', { name: langData[lang].addToWishlist }));
  await waitFor(() => expect(axios.post).toHaveBeenCalledExactlyOnceWith('/me/wishlist/49'));
  expect(await within(tile).findByRole('button', { name: langData[lang].removeFromWishlist })).toHaveAttribute('aria-pressed', 'true');
  expect(toast.success).toHaveBeenCalledWith(langData[lang].addedToWishlist);
});

it('does not navigate to Product Detail when a guest taps the wishlist heart and preserves the return path', async () => {
  localStorage.removeItem('user');
  localStorage.removeItem('token');
  useNewArrivalFixtures();
  const { container } = await setup('shop', 'EN');
  const tile = await waitFor(() => container.querySelector('.shop-product-tile'));
  fireEvent.click(within(tile).getByRole('button', { name: langData.EN.addToWishlist }));

  expect(screen.getByTestId('current-path')).toHaveTextContent('/login');
  expect(screen.getByTestId('route-state')).toHaveTextContent(JSON.stringify({ redirectTo: '/' }));
  expect(toast.info).toHaveBeenCalledWith(langData.EN.wishlistSignInRequired);
  expect(axios.post).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
});

it('reverts optimistic wishlist heart state when saving fails', async () => {
  useCustomerShopFixtures();
  axios.post.mockRejectedValueOnce(new Error('request failed'));
  const { container } = await setup('shop', 'EN');
  const tile = await waitFor(() => container.querySelector('.shop-product-tile'));
  fireEvent.click(within(tile).getByRole('button', { name: langData.EN.addToWishlist }));

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(langData.EN.wishlistUpdateFailed));
  expect(within(tile).getByRole('button', { name: langData.EN.addToWishlist })).toHaveAttribute('aria-pressed', 'false');
});

it('keeps mascot placement inside the rail for its leading visible card', async () => {
  useBestSellerFixtures();
  const { container } = await setup('shop', 'EN');
  const tiles = await waitFor(() => {
    const renderedTiles = [...container.querySelectorAll('#shop-section-new-arrivals .shop-product-tile')];
    expect(renderedTiles.length).toBeGreaterThan(1);
    return renderedTiles;
  });
  const carousel = tiles[0].closest('.shop-products-carousel');
  vi.spyOn(carousel, 'getBoundingClientRect').mockReturnValue({ left: 100 });
  vi.spyOn(tiles[0], 'getBoundingClientRect').mockReturnValue({ left: 140 });
  vi.spyOn(tiles[1], 'getBoundingClientRect').mockReturnValue({ left: 280 });

  fireEvent.pointerEnter(tiles[0], { pointerType: 'mouse' });
  expect(tiles[0]).toHaveClass('shop-product-tile--mascot-left-edge');
  fireEvent.pointerLeave(tiles[0]);
  expect(tiles[0]).not.toHaveClass('shop-product-tile--mascot-left-edge');

  fireEvent.pointerEnter(tiles[1], { pointerType: 'mouse' });
  expect(tiles[1]).not.toHaveClass('shop-product-tile--mascot-left-edge');
});

it('does not render the Home hover mascot in Admin Products cards', async () => {
  const { container } = await setup('admin', 'EN');
  expect(container.querySelector('.home-product-mascot')).toBeNull();
});

it.each(['admin', 'staff'])('does not show customer Wishlist controls to %s on Home', async role => {
  localStorage.setItem('user', JSON.stringify({ role, name: role }));
  useNewArrivalFixtures();
  const { container } = await setup('shop', 'EN');
  await waitFor(() => expect(container.querySelector('.shop-product-tile')).toBeInTheDocument());
  expect(container.querySelector('.shop-product-wishlist')).toBeNull();
});

it.each(['EN', 'KH', 'CN'])('localizes Best Sellers in %s while preserving New Arrivals and existing sections', async lang => {
  useBestSellerFixtures();
  const { container } = await setup('shop', lang);
  const t = langData[lang];
  const section = await waitFor(() => container.querySelector('#shop-section-best-sellers'));

  expect(within(section).getByRole('heading', { name: t.bestSellers })).toBeInTheDocument();
  expect(container.querySelector('#shop-section-new-arrivals')).toBeInTheDocument();
  expect(container.querySelector('#shop-section-category-1')).toBeInTheDocument();
});

it('hides Best Sellers when the backend has no completed online sales', async () => {
  useNewArrivalFixtures();
  const { container } = await setup('shop', 'EN');

  await screen.findAllByText('Newest Shirt');
  expect(container.querySelector('#shop-section-best-sellers')).toBeNull();
});

it('keeps the Best Sellers carousel controls available at narrow phone width', async () => {
  vi.stubGlobal('innerWidth', 320);
  useBestSellerFixtures();
  const { container } = await setup('shop', 'EN');
  const section = await waitFor(() => container.querySelector('#shop-section-best-sellers'));

  expect(within(section).getByRole('button', { name: langData.EN.previous })).toBeInTheDocument();
  expect(within(section).getByRole('button', { name: langData.EN.next })).toBeInTheDocument();
});

it('orders active arrivals by created_at newest-first and limits the rail to six', async () => {
  useNewArrivalFixtures();
  const { container } = await setup('shop', 'EN');
  const section = await waitFor(() => container.querySelector('#shop-section-new-arrivals'));
  const tiles = [...section.querySelectorAll('.shop-product-tile')];

  expect(tiles).toHaveLength(6);
  expect(tiles.map(tile => tile.querySelector('.shop-product-name').textContent)).toEqual([
    'Newest Shirt', 'Second Arrival', 'Third Arrival', 'Fourth Arrival', 'Fifth Arrival', 'Sixth Arrival',
  ]);
  expect(section.textContent).not.toContain('Hidden Newest');
  expect(section.querySelector('.shop-view-more')).toBeNull();
});

it('reuses the Website product tile details, media resolver, discount and Product Detail route', async () => {
  axios.defaults = { baseURL: 'https://api.example.test/api' };
  useNewArrivalFixtures();
  const { container } = await setup('shop', 'EN');
  const section = await waitFor(() => container.querySelector('#shop-section-new-arrivals'));
  const newestTile = section.querySelector('.shop-product-tile');

  expect(newestTile.querySelector('.shop-product-image-wrap img')).toHaveAttribute('src', 'https://api.example.test/storage/products/newest.jpg');
  expect(newestTile.querySelector('.shop-product-image-wrap img')).toHaveAttribute('alt', 'Newest Shirt');
  expect(newestTile.querySelector('.shop-product-price')).toHaveTextContent('$22.00');
  expect(newestTile.querySelector('.shop-product-price del')).toHaveTextContent('$30.00');
  expect(newestTile.querySelector('.home-product-discount')).toHaveTextContent('-27%');
  expect(newestTile.querySelector('.shop-product-view-details')).toHaveTextContent(langData.EN.viewDetails);

  fireEvent.click(newestTile.querySelector('.shop-product-tile-link'));
  expect(screen.getByTestId('current-path')).toHaveTextContent('/product/49');
});

it.each(['EN', 'KH', 'CN'])('localizes the New Arrivals title in %s and preserves the other Home sections', async lang => {
  useNewArrivalFixtures();
  const { container } = await setup('shop', lang);
  const t = langData[lang];
  const section = await waitFor(() => container.querySelector('#shop-section-new-arrivals'));

  expect(within(section).getByRole('heading', { name: t.newArrivals })).toBeInTheDocument();
  expect(container.querySelector('.home-slideshow')).toBeInTheDocument();
  expect(container.querySelector('.shop-category-strip')).toBeInTheDocument();
  expect(container.querySelector('#shop-section-category-1')).toBeInTheDocument();
});

it('hides New Arrivals when the storefront has no active customer-visible products', async () => {
  axios.get.mockImplementation(url => Promise.resolve({
    data: url === '/products' ? [{ ...newArrivalFixtures[0], is_active: false }] : [{ id: 1, name: 'Clothes' }],
  }));
  const { container } = await setup('shop', 'EN');

  await screen.findByText(langData.EN.noProductsFound);
  expect(container.querySelector('#shop-section-new-arrivals')).toBeNull();
});

const homeBenefitCategories = [
  { id: 1, name: "Men's Clothes" },
  { id: 2, name: "Men's Shoes" },
  { id: 3, name: "Men's Accessories" },
];
const homeBenefitProducts = homeBenefitCategories.map((category, index) => ({
  id: 601 + index,
  name: `Home product ${index + 1}`,
  category_id: category.id,
  is_active: true,
  stock: 8,
  selling_price: 20,
  created_at: `2026-10-${String(30 - index).padStart(2, '0')}T10:00:00.000000Z`,
}));

function useHomeBenefitsFixtures() {
  axios.get.mockImplementation(url => Promise.resolve({
    data: url === '/products'
      ? homeBenefitProducts
      : url === '/products/best-sellers'
        ? bestSellerFixtures
        : homeBenefitCategories,
  }));
}

const heroRegressionProducts = [
  { id: 701, name: 'Hero slide one', category_id: 1, is_active: true, stock: 8, selling_price: 20, image_url: '/hero-one.jpg', created_at: '2026-10-30T10:00:00.000000Z' },
  { id: 702, name: 'Hero slide two', category_id: 1, is_active: true, stock: 8, selling_price: 22, image_url: '/hero-two.jpg', created_at: '2026-10-29T10:00:00.000000Z' },
  { id: 703, name: 'Hero slide three', category_id: 1, is_active: true, stock: 8, selling_price: 24, image_url: '/hero-three.jpg', created_at: '2026-10-28T10:00:00.000000Z' },
];

function useHeroRegressionFixtures() {
  axios.get.mockImplementation(url => Promise.resolve({
    data: url === '/products'
      ? heroRegressionProducts
      : url === '/products/best-sellers'
        ? []
        : [{ id: 1, name: "Men's Clothes" }],
  }));
}

it('preserves the Hero slideshow controls and places Home sections after the Hero', async () => {
  useHeroRegressionFixtures();
  const { container } = await setup('shop', 'EN');
  const hero = await waitFor(() => {
    const section = container.querySelector('.home-slideshow');
    expect(section).toBeInTheDocument();
    return section;
  });
  const dots = [...hero.querySelectorAll('.home-slideshow-dots button')];

  expect(hero.querySelectorAll('.home-slide-panel')).toHaveLength(1);
  expect(dots).toHaveLength(3);
  expect(dots[0]).toHaveClass('active');
  expect(hero.nextElementSibling).toHaveClass('home-content-stack');
  expect(hero.nextElementSibling).not.toContainElement(hero);

  fireEvent.click(dots[2]);
  expect(dots[2]).toHaveClass('active');
  expect(hero.querySelector('.home-slide-panel h2')).toHaveTextContent('Hero slide three');

  const categories = container.querySelector('.shop-category-strip');
  const arrivals = container.querySelector('#shop-section-new-arrivals');
  expect(hero.compareDocumentPosition(categories) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(categories.nextElementSibling).toBe(arrivals);
});

it.each(['EN', 'KH', 'CN'])('renders the Home-only benefits in %s and keeps the footer after them', async lang => {
  useHomeBenefitsFixtures();
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  const { container } = render(
    <MemoryRouter initialEntries={['/home']}>
      <Routes>
        <Route path="/home" element={<ProductAdmin mode="shop" lang={lang} />} />
      </Routes>
      <Footer lang={lang} />
    </MemoryRouter>
  );
  await waitFor(() => expect(container.querySelector('#home-benefits')).toBeInTheDocument());
  const benefits = container.querySelector('#home-benefits');
  const t = langData[lang];

  expect(within(benefits).getByRole('heading', { name: t.homeBenefitsSection })).toBeInTheDocument();
  expect(benefits).toHaveTextContent(t.homeBenefitDelivery);
  expect(benefits).toHaveTextContent(t.homeBenefitPayment);
  expect(benefits).toHaveTextContent(t.homeBenefitSupport);
  expect(benefits.querySelectorAll('.home-benefits-item')).toHaveLength(3);
  expect(container.querySelectorAll('#home-benefits')).toHaveLength(1);
  expect(benefits.closest('.home-shop-compact').nextElementSibling).toHaveClass('site-footer');
});

it('places the new Home benefits after Categories, New Arrivals, Best Sellers, and all three product sections', async () => {
  useHomeBenefitsFixtures();
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  const { container } = render(
    <MemoryRouter initialEntries={['/home']}>
      <Routes>
        <Route path="/home" element={<ProductAdmin mode="shop" lang="EN" />} />
      </Routes>
      <Footer lang="EN" />
    </MemoryRouter>
  );
  const orderedSections = await waitFor(() => {
    const nodes = [
      container.querySelector('.shop-category-strip'),
      container.querySelector('#shop-section-new-arrivals'),
      container.querySelector('#shop-section-best-sellers'),
      ...homeBenefitCategories.map(category => container.querySelector(`#shop-section-category-${category.id}`)),
      container.querySelector('#home-benefits'),
      container.querySelector('footer.site-footer'),
    ];
    expect(nodes.every(Boolean)).toBe(true);
    return nodes;
  });

  for (let index = 0; index < orderedSections.length - 1; index += 1) {
    expect(orderedSections[index].compareDocumentPosition(orderedSections[index + 1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
});

it('does not render the Home benefits strip in Admin Products mode', async () => {
  const { container } = await setup('admin', 'EN');

  expect(container.querySelector('#home-benefits')).toBeNull();
});

it('keeps responsive carousel arrows for the six-item rail when fewer than six slots fit', async () => {
  vi.stubGlobal('innerWidth', 768);
  useNewArrivalFixtures();
  const { container } = await setup('shop', 'EN');
  const section = await waitFor(() => container.querySelector('#shop-section-new-arrivals'));

  expect(within(section).getByRole('button', { name: langData.EN.previous })).toBeInTheDocument();
  expect(within(section).getByRole('button', { name: langData.EN.next })).toBeInTheDocument();
});
