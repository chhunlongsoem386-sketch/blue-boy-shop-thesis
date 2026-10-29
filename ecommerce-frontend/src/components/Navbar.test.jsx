// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter, useLocation } from 'react-router-dom';
import axios from 'axios';
import Navbar from './Navbar';
import langData from '../lang';
import ProductAdmin from '../ProductAdmin';
vi.mock('axios', () => ({ default: { get: vi.fn() } }));
vi.mock('./SoundToggle', () => ({ default: () => null }));
vi.mock('./UserAvatar', () => ({ default: () => <span>Avatar</span> }));
vi.mock('./ProfilePhotoDialog', () => ({ default: () => null }));
vi.mock('../utils/sounds', () => ({ playSuccess: vi.fn(), playError: vi.fn(), playAddToCart: vi.fn() }));
function Location() { const location = useLocation(); return <p data-testid="location">{location.pathname}{location.search}</p>; }
const products = [{ id: 49, name: 'Fixture Shirt', category_id: 1, category: { id: 1, name: 'Clothes' }, is_active: true, image_url: '/shirt.jpg', selling_price: 22 }];
beforeEach(() => {
  vi.stubGlobal('innerWidth', 375); vi.stubGlobal('scrollY', 0);
  axios.get.mockImplementation(url => Promise.resolve({ data: url === '/products' ? products : url === '/cart' ? [{ quantity: 4, product: products[0] }] : [{ id: 1, name: 'Clothes' }] }));
});
afterEach(() => { cleanup(); localStorage.clear(); vi.resetAllMocks(); vi.unstubAllGlobals(); });
function setup(home = false, initialPath = '/home', lang = 'EN') {
  return render(<MemoryRouter initialEntries={[initialPath]}><Navbar lang={lang} setLang={() => {}} />{home && <ProductAdmin mode="shop" lang={lang} />}<Location /></MemoryRouter>);
}
it('suppresses storefront navigation and contact strip on website Verify Email', () => {
  const { container } = setup(false, '/verify-email');
  expect(container.querySelector('.customer-contact-strip')).toBeNull();
  expect(container.querySelector('.customer-main-navbar')).toBeNull();
  expect(screen.getByTestId('location')).toHaveTextContent('/verify-email');
});
it('Home omits only the large search and keeps the hero, categories and product sections', async () => {
  const { container } = setup(true);
  expect(await screen.findByRole('region', { name: 'Featured products slideshow' })).toBeInTheDocument();
  expect(container.querySelector('.home-search-bar')).toBeNull();
  expect(container.querySelector('.home-top-search')).toBeNull();
  expect(container.querySelector('.shop-category-strip')).toBeInTheDocument();
  expect(container.querySelector('.shop-products-carousel')).toBeInTheDocument();
  expect(within(container.querySelector('.shop-products-carousel')).getByText('Fixture Shirt')).toBeInTheDocument();
  expect(container.querySelector('.shop-page-shell').firstElementChild).toHaveClass('home-slideshow');
  expect(container.querySelector('.compact-scroll-search')).toBeInTheDocument();
});
it.each(['EN', 'KH', 'CN'])('shows localized Wishlist in the compact customer menu in %s', lang => {
  localStorage.setItem('token', 'customer-token');
  localStorage.setItem('user', JSON.stringify({ role: 'customer', name: 'Customer' }));
  const { container } = setup(false, '/home', lang);

  fireEvent.click(container.querySelector('.customer-main-navbar .menu-btn'));
  expect(within(container.querySelector('#customer-main-navigation-menu')).getByRole('link', { name: langData[lang].wishlist })).toHaveAttribute('href', '/wishlist');
});
it('does not add Wishlist to guest or admin compact menus', () => {
  let { container } = setup();
  fireEvent.click(container.querySelector('.customer-main-navbar .menu-btn'));
  expect(within(container.querySelector('#customer-main-navigation-menu')).queryByRole('link', { name: langData.EN.wishlist })).not.toBeInTheDocument();

  cleanup();
  localStorage.setItem('user', JSON.stringify({ role: 'admin', name: 'Admin' }));
  ({ container } = setup());
  fireEvent.click(container.querySelector('.customer-main-navbar .menu-btn'));
  expect(within(container.querySelector('#customer-main-navigation-menu')).queryByRole('link', { name: langData.EN.wishlist })).not.toBeInTheDocument();
});
it('preserves compact-header search and its existing Home query navigation', async () => {
  const { container } = setup();
  const form = container.querySelector('.compact-scroll-search');
  fireEvent.change(within(form).getByRole('searchbox'), { target: { value: 'blue shirt' } });
  fireEvent.submit(form);
  expect(screen.getByTestId('location')).toHaveTextContent('/home?search=blue%20shirt');
  await act(async () => {});
});
it('shows a guest reminder with summed quantity, total and the existing Cart destination', async () => {
  localStorage.setItem('cart', JSON.stringify([
    { quantity: 2, price: 10 },
    { quantity: 1, price: 5 },
  ]));
  const { container } = setup();
  const reminder = await waitFor(() => container.querySelector('.customer-cart-reminder'));
  expect(within(reminder).getByText(/Cart \(3\)/)).toBeInTheDocument();
  expect(within(reminder).getByText(/25\.00/)).toBeInTheDocument();
  expect(within(reminder).getByRole('link', { name: /View Cart/ })).toHaveAttribute('href', '/cart');
});
it.each(['/home?search=boots', '/category/12', '/product/54'])('shows the reminder on discovery route %s', async path => {
  localStorage.setItem('cart', JSON.stringify([{ quantity: 1, price: 4 }]));
  const { container } = setup(false, path);
  expect(await waitFor(() => container.querySelector('.customer-cart-reminder'))).toBeInTheDocument();
});
it('uses authenticated API quantities and variant prices, and refreshes after cartUpdated', async () => {
  localStorage.setItem('token', 'customer-token');
  localStorage.setItem('user', JSON.stringify({ role: 'customer', name: 'Customer' }));
  let cart = [{ quantity: 2, product: { selling_price: 10 }, variant: { selling_price: 12 } }];
  axios.get.mockImplementation(url => Promise.resolve({ data: url === '/cart' ? cart : url === '/products' ? products : [{ id: 1, name: 'Clothes' }] }));
  const { container } = setup();
  await waitFor(() => expect(within(container.querySelector('.customer-cart-reminder')).getByText(/24\.00/)).toBeInTheDocument());
  cart = [{ quantity: 3, product: { selling_price: 10 }, variant: { selling_price: 12 } }];
  act(() => window.dispatchEvent(new Event('cartUpdated')));
  await waitFor(() => {
    const reminder = container.querySelector('.customer-cart-reminder');
    expect(within(reminder).getByText(/Cart \(3\)/)).toBeInTheDocument();
    expect(within(reminder).getByText(/36\.00/)).toBeInTheDocument();
  });
});
it.each(['/cart', '/checkout', '/orders', '/orders/4/detail', '/aba-payment/4', '/payment-simulator/4', '/login', '/register', '/admin/inventory'])('does not show the reminder outside discovery routes (%s)', async path => {
  localStorage.setItem('cart', JSON.stringify([{ quantity: 1, price: 4 }]));
  const { container } = setup(false, path);
  await act(async () => {});
  expect(container.querySelector('.customer-cart-reminder')).toBeNull();
});
it.each(['EN', 'KH', 'CN'])('localizes the reminder action using current language (%s)', async lang => {
  localStorage.setItem('cart', JSON.stringify([{ quantity: 1, price: 4 }]));
  const { container } = setup(false, '/home', lang);
  const reminder = await waitFor(() => container.querySelector('.customer-cart-reminder'));
  expect(within(reminder).getByRole('link', { name: new RegExp(langData[lang].viewCart) })).toHaveAttribute('href', '/cart');
});
it('does not render an empty reminder for an empty guest cart', async () => {
  const { container } = setup();
  await act(async () => {});
  expect(container.querySelector('.customer-cart-reminder')).toBeNull();
});
it.each([320, 360, 375, 390, 430, 480])('retains the compact responsive reminder at %spx', async width => {
  vi.stubGlobal('innerWidth', width);
  localStorage.setItem('cart', JSON.stringify([{ quantity: 1, price: 4 }]));
  const { container } = setup();
  const reminder = await waitFor(() => container.querySelector('.customer-cart-reminder'));
  expect(reminder).toBeInTheDocument();
  expect(reminder.querySelector('.customer-cart-reminder__action')).toBeInTheDocument();
});
it('mobile cart retains its quantity badge, updates through cartUpdated and navigates to cart', async () => {
  localStorage.setItem('cart', JSON.stringify([{ quantity: 2, price: 22 }, { quantity: 3, price: 10 }]));
  const { container } = setup();
  const cart = container.querySelector('.main-mobile-cart');
  await waitFor(() => expect(cart.querySelector('b')).toHaveTextContent('5'));
  expect(cart).toHaveAccessibleName('Cart');
  expect(cart).toHaveAttribute('href', '/cart');
  expect(cart.querySelector('.bi-cart3')).toHaveAttribute('aria-hidden', 'true');
  localStorage.setItem('cart', JSON.stringify([{ quantity: 1, price: 22 }]));
  act(() => window.dispatchEvent(new Event('cartUpdated')));
  await waitFor(() => expect(cart.querySelector('b')).toHaveTextContent('1'));
  fireEvent.click(cart);
  expect(screen.getByTestId('location')).toHaveTextContent('/cart');
});
it('keeps authenticated cart data and scrolled-cart navigation unchanged', async () => {
  localStorage.setItem('token', 'fixture-token');
  localStorage.setItem('user', JSON.stringify({ role: 'customer', name: 'Customer' }));
  const { container } = setup();
  const cart = container.querySelector('.compact-scroll-cart');
  await waitFor(() => expect(cart.querySelector('b')).toHaveTextContent('4'));
  expect(within(cart).getByText('$88.00')).toBeInTheDocument();
  expect(axios.get).toHaveBeenCalledWith('/cart');
  fireEvent.click(cart);
  expect(screen.getByTestId('location')).toHaveTextContent('/cart');
});

it('does not let an older authenticated cart response overwrite a newer badge count', async () => {
  localStorage.setItem('token', 'fixture-token');
  const pending = [];
  axios.get.mockImplementation(url => url === '/cart'
    ? new Promise(resolve => pending.push(resolve))
    : Promise.resolve({ data: [] }));
  const { container } = setup();
  const badge = container.querySelector('.main-mobile-cart');

  await waitFor(() => expect(pending).toHaveLength(1));
  act(() => window.dispatchEvent(new Event('cartUpdated')));
  await waitFor(() => expect(pending).toHaveLength(2));

  await act(async () => pending[1]({ data: [{ quantity: 2 }, { quantity: 1 }, { quantity: 1 }, { quantity: 1 }] }));
  expect(badge.querySelector('b')).toHaveTextContent('5');
  await act(async () => pending[0]({ data: [{ quantity: 4 }] }));
  expect(badge.querySelector('b')).toHaveTextContent('5');
});

it('does not replace an authenticated badge with a stale guest cart when the API fails', async () => {
  localStorage.setItem('token', 'fixture-token');
  localStorage.setItem('cart', JSON.stringify([{ quantity: 5 }]));
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  let cartRequests = 0;
  axios.get.mockImplementation(url => {
    if (url !== '/cart') return Promise.resolve({ data: [] });
    cartRequests += 1;
    return cartRequests === 1
      ? Promise.resolve({ data: [{ quantity: 2 }] })
      : Promise.reject(new Error('API unavailable'));
  });
  const { container } = setup();

  const badge = container.querySelector('.main-mobile-cart');
  await waitFor(() => expect(badge.querySelector('b')).toHaveTextContent('2'));
  act(() => window.dispatchEvent(new Event('cartUpdated')));
  await waitFor(() => expect(cartRequests).toBe(2));
  await act(async () => {});
  expect(badge.querySelector('b')).toHaveTextContent('2');
  log.mockRestore();
});
it('keeps the compact drawer toggle state and marks its current route', async () => {
  vi.stubGlobal('scrollY', 140);
  const { container } = setup();
  const menu = container.querySelector('.compact-scroll-menu');
  expect(menu).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(menu);
  expect(menu).toHaveAttribute('aria-expanded', 'true');
  expect(await container.querySelector('.compact-scroll-dropdown.is-open')).toBeInTheDocument();
  const homeLink = container.querySelector('.compact-scroll-link.is-active');
  expect(homeLink).toHaveAttribute('aria-current', 'page');
  fireEvent.click(menu);
  expect(menu).toHaveAttribute('aria-expanded', 'false');
});
it('responsive header retains mobile cart, avatar/menu and desktop/scrolled behavior', async () => {
  localStorage.setItem('user', JSON.stringify({ role: 'customer', name: 'Customer' }));
  const { container } = setup();
  await waitFor(() => expect(container.querySelector('.customer-mobile-avatar')).toBeInTheDocument());
  expect(container.querySelector('.main-mobile-cart')).toBeInTheDocument();
  expect(container.querySelector('.menu-btn')).toHaveStyle({ height: '44px' });
  vi.stubGlobal('innerWidth', 1024);
  act(() => window.dispatchEvent(new Event('resize')));
  expect(container.querySelector('.customer-main-navbar')).toHaveClass('customer-main-navbar--tablet');
  expect(container.querySelector('.customer-mobile-avatar')).toBeInTheDocument();
  expect(container.querySelector('.customer-tablet-orders')).toHaveAttribute('href', '/orders');
  expect(container.querySelector('.main-mobile-cart')).toBeInTheDocument();
  expect(container.querySelector('.menu-btn')).toHaveAttribute('aria-controls', 'customer-main-navigation-menu');
  vi.stubGlobal('innerWidth', 1200);
  act(() => window.dispatchEvent(new Event('resize')));
  expect(container.querySelector('.main-mobile-cart')).toBeNull();
  expect(container.querySelector('.compact-scroll-cart')).toBeInTheDocument();
  vi.stubGlobal('scrollY', 140);
  act(() => window.dispatchEvent(new Event('scroll')));
  expect(container.querySelector('.compact-scroll-navbar')).toHaveClass('is-visible');
});

it('keeps mobile support actions collapsed until requested and exposes them accessibly', async () => {
  vi.stubGlobal('scrollY', 140);
  const { container } = setup();
  const support = container.querySelector('.side-quick-actions');
  const toggle = within(support).getByRole('button', { name: 'Contact' });

  expect(support).not.toHaveClass('is-open');
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(toggle);
  expect(support).toHaveClass('is-open');
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(within(support).getByRole('link', { name: 'Phone' })).toHaveAttribute('href', 'tel:087927386');
  expect(within(support).getByRole('link', { name: 'Facebook' })).toHaveAttribute('target', '_blank');
  expect(within(support).getByRole('link', { name: 'Telegram' })).toHaveAttribute('href', 'https://t.me/chhunlongsoem');

  vi.stubGlobal('scrollY', 0);
  act(() => window.dispatchEvent(new Event('scroll')));
  expect(support).not.toHaveClass('is-open');
});


it.each([false, true])('groups Cart and Menu together without reserved profile space (customer=%s)', async customer => {
  if (customer) localStorage.setItem('user', JSON.stringify({ role: 'customer', name: 'Customer' }));
  const { container } = setup();
  await act(async () => {});
  const group = container.querySelector('.customer-mobile-actions');
  const cart = within(group).getByRole('link', { name: 'Cart' });
  const menu = within(group).getByRole('button', { name: 'Menu' });
  expect(cart.nextElementSibling).toBe(menu);
  expect(group.children).toHaveLength(customer ? 3 : 2);
  expect(menu).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(menu);
  expect(menu).toHaveAttribute('aria-expanded', 'true');
  expect(menu.querySelector('.bi-x-lg')).toBeInTheDocument();
  fireEvent.click(menu);
  expect(menu).toHaveAttribute('aria-expanded', 'false');
  expect(group.parentElement.firstElementChild).toHaveStyle({ flex: '0 0 auto', minWidth: 'max-content' });
  vi.stubGlobal('innerWidth', 1200);
  act(() => window.dispatchEvent(new Event('resize')));
  expect(container.querySelector('.customer-mobile-actions')).toBeNull();
  expect(container.querySelector('.main-mobile-cart')).toBeNull();
  expect(container.querySelector('.customer-main-navbar .container-fluid')).toHaveStyle({ position: 'absolute' });
});

it.each([
  ['EN', 'customer', '/orders', 'My Order History'],
  ['KH', 'customer', '/orders', langData.KH.myOrderHistory],
  ['CN', 'customer', '/orders', langData.CN.myOrderHistory],
  ['EN', 'admin', '/admin/orders', langData.EN.orders],
  ['EN', 'staff', '/admin/orders', langData.EN.orders],
])('shows compact tablet essentials and localized menu actions (%s, %s)', async (lang, role, ordersPath, orderLabel) => {
  vi.stubGlobal('innerWidth', 768);
  localStorage.setItem('user', JSON.stringify({ role, name: 'A Very Long Customer Display Name for Khmer Text' }));
  const { container } = setup(false, '/home', lang);
  const header = container.querySelector('.customer-main-navbar');
  const actionGroup = container.querySelector('.customer-tablet-actions');

  expect(header).toHaveClass('customer-main-navbar--tablet');
  expect(container.querySelector('.customer-tablet-orders')).toHaveAttribute('href', ordersPath);
  expect(within(actionGroup).getByRole('link', { name: langData[lang].cart })).toBeInTheDocument();
  expect(within(actionGroup).getByRole('link', { name: orderLabel })).toBeInTheDocument();
  expect(within(actionGroup).getByRole('button', { name: new RegExp(langData[lang].menu, 'i') })).toHaveAttribute('aria-expanded', 'false');
  const languageTrigger = container.querySelector('.customer-language-trigger');
  expect(languageTrigger).toHaveAttribute('aria-controls', 'customer-language-menu');
  fireEvent.click(languageTrigger);
  expect(languageTrigger).toHaveAttribute('aria-expanded', 'true');
  expect(within(container.querySelector('#customer-language-menu')).getByRole('button', { name: /CN/ })).toBeInTheDocument();
  fireEvent.click(within(container.querySelector('#customer-language-menu')).getByRole('button', { name: /CN/ }));
  expect(languageTrigger).toHaveAttribute('aria-expanded', 'false');

  const menu = within(actionGroup).getByRole('button', { name: new RegExp(langData[lang].menu, 'i') });
  fireEvent.click(menu);
  expect(menu).toHaveAttribute('aria-expanded', 'true');
  const expandedMenu = container.querySelector('#customer-main-navigation-menu');
  expect(within(expandedMenu).getByText(orderLabel)).toBeInTheDocument();
  expect(within(expandedMenu).getByText('A Very Long Customer Display Name for Khmer Text')).toBeInTheDocument();
  const profilePill = expandedMenu.querySelector('.customer-profile-pill');
  if (role === 'customer') {
    expect(within(profilePill).queryByText(langData[lang].customer, { exact: true })).toBeNull();
  } else {
    expect(within(profilePill).getByText(langData[lang][role] || role, { exact: true })).toBeInTheDocument();
  }
});

it.each([['phone', 375], ['tablet', 768], ['desktop', 1200]])('hides only the customer role badge in the %s profile and keeps profile navigation', async (_layout, width) => {
  vi.stubGlobal('innerWidth', width);
  localStorage.setItem('user', JSON.stringify({ role: 'customer', name: 'Sample Buyer' }));
  const { container } = setup(false, '/home', 'EN');
  if (width < 1200) {
    fireEvent.click(container.querySelector('.menu-btn'));
  }
  const profilePill = container.querySelector('.customer-profile-pill');
  expect(profilePill).toBeInTheDocument();
  expect(within(profilePill).getByText('Sample Buyer')).toBeInTheDocument();
  expect(within(profilePill).queryByText('Customer', { exact: true })).toBeNull();
  fireEvent.click(within(profilePill).getByRole('button', { name: 'My Profile: Sample Buyer' }));
  expect(screen.getByTestId('location')).toHaveTextContent('/my-profile');
});

it('hides Customer in the scrolled account control while retaining privileged role labels', async () => {
  vi.stubGlobal('innerWidth', 1200);
  vi.stubGlobal('scrollY', 140);
  localStorage.setItem('user', JSON.stringify({ role: 'customer', name: 'Sample Buyer' }));
  const { container } = setup();
  const scrolledAccount = container.querySelector('.compact-scroll-user');
  await waitFor(() => expect(within(scrolledAccount).getByText('Sample Buyer')).toBeInTheDocument());
  expect(within(scrolledAccount).queryByText('Customer', { exact: true })).toBeNull();

  cleanup();
  localStorage.setItem('user', JSON.stringify({ role: 'admin', name: 'Admin User' }));
  const { container: adminContainer } = setup();
  await waitFor(() => expect(within(adminContainer.querySelector('.compact-scroll-user')).getByText('Admin', { exact: true })).toBeInTheDocument());
});

it.each(['EN', 'KH', 'CN'])('shows the localized full tablet brand and keeps actions in %s for guest and customer layouts', async lang => {
  const tabletBrandName = langData[lang].blueBoyShop;
  for (const role of ['guest', 'customer']) {
    cleanup();
    localStorage.clear();
    vi.stubGlobal('innerWidth', 768);
    if (role === 'customer') localStorage.setItem('user', JSON.stringify({ role, name: 'Customer' }));
    const { container } = setup(false, '/home', lang);
    const brand = within(container.querySelector('.customer-main-navbar')).getByRole('link', { name: tabletBrandName });
    const actions = container.querySelector('.customer-tablet-actions');

    expect(brand).toHaveAttribute('href', '/home');
    expect(brand.querySelector('span')).toHaveTextContent(tabletBrandName);
    expect(within(actions).getByRole('link', { name: langData[lang].cart })).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: new RegExp(langData[lang].menu, 'i') })).toBeInTheDocument();
    expect(Boolean(container.querySelector('.customer-mobile-avatar'))).toBe(role === 'customer');
    expect(Boolean(container.querySelector('.customer-tablet-orders'))).toBe(role === 'customer');
  }
});

it.each([320, 360, 375, 390, 430])('shows the full localized brand and keeps phone actions at %spx in EN/KH/CN', async width => {
  vi.stubGlobal('innerWidth', width);
  for (const lang of ['EN', 'KH', 'CN']) {
    cleanup();
    localStorage.clear();
    localStorage.setItem('user', JSON.stringify({ role: 'customer', name: 'Customer' }));
    const { container } = setup(false, '/home', lang);
    const header = container.querySelector('.customer-main-navbar');
    const brand = within(header).getByRole('link', { name: langData[lang].blueBoyShop });
    const actions = header.querySelector('.customer-mobile-actions');

    expect(brand).toHaveAttribute('href', '/home');
    expect(brand.querySelector('img')).toHaveAttribute('alt', '');
    expect(brand.querySelector('span')).toHaveTextContent(langData[lang].blueBoyShop);
    expect(brand.querySelector('span').style.textOverflow).toBe('');
    expect(header.querySelectorAll('.customer-brand-link span')).toHaveLength(1);
    expect(actions.querySelector('.customer-mobile-avatar')).toBeInTheDocument();
    expect(within(actions).getByRole('link', { name: langData[lang].cart })).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: langData[lang].menu })).toBeInTheDocument();
  }
});

it('uses localized brand names on tablet and desktop', () => {
  vi.stubGlobal('innerWidth', 375);
  const { container, rerender } = setup(false, '/home', 'KH');
  let brand = container.querySelector('.customer-brand-link');
  expect(brand).toHaveTextContent(langData.KH.blueBoyShop);

  vi.stubGlobal('innerWidth', 768);
  act(() => window.dispatchEvent(new Event('resize')));
  brand = container.querySelector('.customer-brand-link');
  expect(brand).toHaveTextContent(langData.KH.blueBoyShop);

  vi.stubGlobal('innerWidth', 1200);
  act(() => window.dispatchEvent(new Event('resize')));
  rerender(<MemoryRouter initialEntries={['/home']}><Navbar lang="EN" setLang={() => {}} /><Location /></MemoryRouter>);
  brand = container.querySelector('.customer-brand-link');
  expect(brand).toHaveTextContent(langData.EN.blueBoyShop);
});

it.each(['EN', 'KH', 'CN'])('uses the existing localized full brand on desktop in %s', lang => {
  vi.stubGlobal('innerWidth', 1200);
  const { container } = setup(false, '/home', lang);
  expect(within(container.querySelector('.customer-main-navbar')).getByRole('link', {
    name: langData[lang].blueBoyShop,
  })).toBeInTheDocument();
});

it.each([1200, 1280, 1366, 1440, 1600])('uses readable desktop navbar typography at %spx in EN/KH/CN', async width => {
  vi.stubGlobal('innerWidth', width);
  for (const lang of ['EN', 'KH', 'CN']) {
    cleanup();
    localStorage.clear();
    localStorage.setItem('user', JSON.stringify({ role: 'customer', name: 'Sample Buyer' }));
    const { container } = setup(false, '/home', lang);
    const navbar = container.querySelector('.customer-main-navbar');
    const t = langData[lang];

    await waitFor(() => expect(within(navbar).getByRole('link', { name: t.myOrderHistory })).toBeInTheDocument());
    expect(navbar).not.toHaveClass('customer-main-navbar--tablet');
    const homeLink = within(navbar).getByRole('link', { name: t.home });
    const wishlistLink = within(navbar).getByRole('link', { name: t.myWishlist });
    const cartLink = within(navbar).getByRole('link', { name: t.cart });
    const ordersLink = within(navbar).getByRole('link', { name: t.myOrderHistory });
    const navLinks = [...navbar.querySelectorAll('.customer-main-nav-link')];
    expect(navLinks.map(link => link.querySelector('span').textContent.trim())).toEqual([
      t.home,
      t.myWishlist,
      t.cart,
      t.myOrderHistory,
    ]);
    expect(wishlistLink).toHaveAttribute('href', '/wishlist');
    expect(wishlistLink.querySelector('.bi-heart')).toBeInTheDocument();
    expect(homeLink).toHaveStyle({ fontSize: '15px', whiteSpace: 'nowrap' });
    expect(wishlistLink).toHaveStyle({ fontSize: '15px', whiteSpace: 'nowrap' });
    expect(cartLink).toHaveStyle({ fontSize: '15px', whiteSpace: 'nowrap' });
    expect(ordersLink).toHaveStyle({ fontSize: '15px', whiteSpace: 'nowrap' });
    expect(navbar.querySelector('.customer-main-navbar-menu > ul')).toHaveStyle({ flexWrap: 'nowrap' });
    expect(navbar.querySelector('.customer-brand-link span')).toHaveStyle({ fontSize: '22px' });
    expect(navbar.querySelector('.customer-profile-pill > span')).toHaveStyle({ fontSize: '16px', whiteSpace: 'nowrap' });
    expect(within(navbar).getByRole('button', { name: t.logout })).toHaveStyle({ fontSize: '15px' });
  }
});

it.each(['EN', 'KH', 'CN'])('marks the desktop Wishlist link active on its route in %s', lang => {
  vi.stubGlobal('innerWidth', 1200);
  localStorage.setItem('user', JSON.stringify({ role: 'customer', name: 'Sample Buyer' }));
  const { container } = setup(false, '/wishlist', lang);
  const wishlistLink = within(container.querySelector('.customer-main-navbar')).getByRole('link', {
    name: langData[lang].myWishlist,
  });

  expect(wishlistLink).toHaveAttribute('href', '/wishlist');
  expect(wishlistLink).toHaveClass('is-active');
  expect(wishlistLink).toHaveAttribute('aria-current', 'page');
});

it.each(['guest', 'admin', 'staff'])('does not show desktop Wishlist navigation to %s accounts', role => {
  vi.stubGlobal('innerWidth', 1200);
  if (role !== 'guest') localStorage.setItem('user', JSON.stringify({ role, name: 'Staff Account' }));
  const { container } = setup(false, '/home', 'EN');

  expect(within(container.querySelector('.customer-main-navbar')).queryByRole('link', {
    name: langData.EN.myWishlist,
  })).toBeNull();
});

it.each([1024, 820, 768, 390])('keeps compact navbar typography unchanged at %spx', async width => {
  vi.stubGlobal('innerWidth', width);
  localStorage.setItem('user', JSON.stringify({ role: 'customer', name: 'Sample Buyer' }));
  const { container } = setup(false, '/home', 'EN');
  const navbar = container.querySelector('.customer-main-navbar');

  await waitFor(() => expect(navbar.querySelectorAll('.customer-main-nav-link')).toHaveLength(4));
  expect(navbar.querySelector('.customer-main-nav-link')).toHaveStyle({ fontSize: '15px' });
  expect(navbar.querySelector('.customer-profile-pill > span')).toHaveStyle({ fontSize: '16px' });
  expect(navbar.querySelector('.customer-main-navbar-menu > ul > li:last-child button')).toHaveStyle({ fontSize: '15px' });
});

it('keeps guest tablet Cart and menu actions without showing a customer profile control', async () => {
  vi.stubGlobal('innerWidth', 810);
  const { container } = setup(false, '/home', 'EN');
  const actions = container.querySelector('.customer-tablet-actions');
  expect(within(container.querySelector('.customer-main-navbar')).getByRole('link', { name: langData.EN.blueBoyShop })).toBeInTheDocument();
  expect(within(actions).getByRole('link', { name: 'Cart' })).toBeInTheDocument();
  expect(within(actions).getByRole('button', { name: 'Menu' })).toBeInTheDocument();
  expect(within(actions).queryByRole('link', { name: /orders/i })).toBeNull();
  expect(container.querySelector('.customer-mobile-avatar')).toBeNull();
  fireEvent.click(within(actions).getByRole('button', { name: 'Menu' }));
  expect(within(container.querySelector('#customer-main-navigation-menu')).getByText('Login', { exact: true })).toBeInTheDocument();
});

it('updates the visible brand immediately when the Navbar language prop changes', () => {
  vi.stubGlobal('innerWidth', 375);
  const { container, rerender } = setup(false, '/home', 'KH');
  const renderLanguage = lang => rerender(<MemoryRouter initialEntries={['/home']}><Navbar lang={lang} setLang={() => {}} /><Location /></MemoryRouter>);

  expect(within(container.querySelector('.customer-main-navbar')).getByRole('link', { name: langData.KH.blueBoyShop })).toBeInTheDocument();
  renderLanguage('EN');
  expect(within(container.querySelector('.customer-main-navbar')).getByRole('link', { name: langData.EN.blueBoyShop })).toBeInTheDocument();
  renderLanguage('CN');
  expect(within(container.querySelector('.customer-main-navbar')).getByRole('link', { name: langData.CN.blueBoyShop })).toBeInTheDocument();
});
