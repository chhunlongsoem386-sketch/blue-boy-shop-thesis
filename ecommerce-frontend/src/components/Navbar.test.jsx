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
  expect(group.parentElement.firstElementChild).toHaveStyle({ flex: '1 1 auto', minWidth: '0' });
  vi.stubGlobal('innerWidth', 1024);
  act(() => window.dispatchEvent(new Event('resize')));
  expect(container.querySelector('.customer-mobile-actions')).toBeNull();
  expect(container.querySelector('.main-mobile-cart')).toBeNull();
  expect(container.querySelector('.customer-main-navbar .container-fluid')).toHaveStyle({ position: 'absolute' });
});
