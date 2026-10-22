// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import axios from 'axios';
import TelegramActivationLayout from './TelegramActivationLayout';
import TelegramMiniApp from '../pages/TelegramMiniApp';
import TelegramProductDetail from '../pages/TelegramProductDetail';
import TelegramShop from '../pages/TelegramShop';
import { clearTelegramSessionBinding } from '../utils/telegramSession';
import { clearTelegramGooglePending } from '../utils/telegramGoogleLink';
import { createTelegramProductNavigation } from '../context/telegramProductNavigation';
import langData from '../lang';

vi.mock('axios', () => ({ default: { defaults: { baseURL: '/api', headers: { common: {} } }, create: vi.fn() } }));
const t = langData.EN;
const user = { id: 8, name: 'Customer', email: 'customer@example.test', role: 'customer' };
const intent = { challenge_id: 'a'.repeat(64), challenge_secret: 'b'.repeat(64), expires_in: 300, browser_start_url: `https://api-bbs.teamkh.com/auth/google/telegram/${'a'.repeat(64)}` };
let api, webApp, events, linked;
function Probe() {
  const location = useLocation(); const navigate = useNavigate();
  return <><output data-testid="location">{location.pathname}|{location.key}</output>
    <button onClick={() => navigate('/telegram-app')}>Reenter</button>
    <button onClick={() => navigate('/telegram-app', { state: { telegramGooglePending: true, telegramGoogleProductId: '49' } })}>Stale Google return</button></>;
}
function show(path = '/telegram-app') {
  return render(<StrictMode><MemoryRouter initialEntries={[path]}><Probe /><Routes>
    <Route element={<TelegramActivationLayout lang="EN" setLang={() => {}} />}>
      <Route path="/telegram-app" element={<TelegramMiniApp />} />
      <Route path="/telegram-app/shop" element={<TelegramShop />} />
      <Route path="/telegram-app/product/:id" element={<TelegramProductDetail />} />
    </Route>
  </Routes></MemoryRouter></StrictMode>);
}
const activate = () => act(() => { for (const fn of events.get('activated') || []) fn(); });
const product = id => screen.findByRole('heading', { name: `Product ${id}` });
const at = path => expect(screen.getByTestId('location').textContent.split('|')[0]).toBe(path);
async function backToShop() {
  fireEvent.click(screen.getByRole('link', { name: /Back to Shop/ }));
  await screen.findByRole('button', { name: /^(Account|Customer)$/ }); at('/telegram-app/shop');
}
async function login() {
  fireEvent.click(await screen.findByRole('button', { name: t.telegramContinueToShop }));
  await waitFor(() => expect(localStorage.getItem('token')).toBe('verified-token'));
}
async function google() {
  fireEvent.click(await screen.findByRole('button', { name: t.googleContinue }));
  await waitFor(() => expect(api.post.mock.calls.some(([url]) => url.endsWith('/google-link/confirm'))).toBe(true));
}
beforeEach(() => {
  vi.stubEnv('VITE_TELEGRAM_GOOGLE_LINK_ORIGIN', 'https://api-bbs.teamkh.com');
  localStorage.setItem('lang', 'EN'); linked = true; events = new Map();
  webApp = { platform: 'tdesktop', colorScheme: 'dark', initData: 'signed-launch', initDataUnsafe: { start_param: 'product_49' }, ready: vi.fn(), openLink: vi.fn(),
    onEvent: vi.fn((event, fn) => { if (!events.has(event)) events.set(event, new Set()); events.get(event).add(fn); }),
    offEvent: vi.fn((event, fn) => events.get(event)?.delete(fn)) };
  window.Telegram = { WebApp: webApp };
  api = {
    get: vi.fn(async url => {
      if (url === '/me') return { data: user };
      if (/^\/products\//.test(url)) return { data: { id: Number(url.split('/').pop()), name: `Product ${url.split('/').pop()}`, is_active: true, selling_price: 12, stock: 3 } };
      if (url === '/me/recoverable-payment') return { data: { recoverable_payment: null } };
      return { data: [] };
    }),
    post: vi.fn(async url => {
      if (url.endsWith('/validate')) return { data: { valid: true } };
      if (url.endsWith('/link-status')) return { data: { valid: true, linked, account: linked ? { name: user.name, email: user.email } : undefined } };
      if (url.endsWith('/login')) return { data: { token: 'verified-token', user, expires_at: new Date(Date.now() + 86400000).toISOString() } };
      if (url.endsWith('/google-link/start')) return { status: 201, data: intent };
      if (url.endsWith('/google-link/status')) return { data: { status: 'google_completed', account: { name: user.name, email: user.email } } };
      if (url.endsWith('/google-link/confirm')) { linked = true; return { data: { linked: true } }; }
      throw new Error('Unexpected API request');
    }), put: vi.fn(), delete: vi.fn(),
  };
  axios.create.mockReturnValue(api);
});
afterEach(() => {
  cleanup(); clearTelegramSessionBinding(); clearTelegramGooglePending(); localStorage.clear(); sessionStorage.clear();
  delete window.Telegram; delete axios.defaults.headers.common.Authorization; window.history.replaceState({}, '', '/');
  vi.unstubAllEnvs(); vi.clearAllMocks();
});

it('opens the initial product once under StrictMode and does not replay on entry remount', async () => {
  show(); await product(49);
  const location = screen.getByTestId('location').textContent;
  activate(); activate(); expect(screen.getByTestId('location')).toHaveTextContent(location);
  fireEvent.click(screen.getByRole('button', { name: 'Reenter' }));
  await screen.findByRole('button', { name: t.telegramContinueToShop }); at('/telegram-app');
  expect(api.post.mock.calls.filter(([url]) => url.endsWith('/login'))).toHaveLength(0);
});
it('Back to Shop consumes A; entry, Browse and unchanged activation stay away from A', async () => {
  show(); await product(49); await backToShop();
  fireEvent.click(screen.getByRole('button', { name: /^(Account|Customer)$/ }));
  fireEvent.click(screen.getByRole('link', { name: t.telegramContinueToBbs }));
  await screen.findByRole('button', { name: t.telegramContinueToShop }); at('/telegram-app');
  fireEvent.click(screen.getByRole('link', { name: t.browseProductsAction }));
  await screen.findByRole('button', { name: /^(Account|Customer)$/ });
  const location = screen.getByTestId('location').textContent;
  activate(); activate(); expect(screen.getByTestId('location')).toHaveTextContent(location);
  expect(webApp.initDataUnsafe.start_param).toBe('product_49');
});
it('explicit product sign-in retains A until verified login returns to A', async () => {
  show(); await product(49);
  fireEvent.click(await screen.findByRole('link', { name: t.returnToBbsSignIn }));
  await login(); await product(49); at('/telegram-app/product/49');
  expect(api.post.mock.calls.filter(([url]) => url.endsWith('/login'))).toHaveLength(1);
  expect(api.get).toHaveBeenCalledWith('/me', { headers: { Authorization: 'Bearer verified-token' } });
});
it.each(['Reenter', 'Stale Google return'])('abandoned A cannot return after login through %s', async action => {
  show(); await product(49); await backToShop();
  fireEvent.click(screen.getByRole('button', { name: action }));
  await login(); await screen.findByRole('button', { name: /^(Account|Customer)$/ }); at('/telegram-app/shop');
});
it('Browse Products explicitly abandons a still-active product continuation', async () => {
  show(); await product(49);
  fireEvent.click(await screen.findByRole('link', { name: t.returnToBbsSignIn }));
  fireEvent.click(await screen.findByRole('link', { name: t.browseProductsAction }));
  await screen.findByRole('button', { name: /^(Account|Customer)$/ });
  fireEvent.click(screen.getByRole('button', { name: 'Reenter' }));
  await login(); await screen.findByRole('button', { name: /^(Account|Customer)$/ }); at('/telegram-app/shop');
});
it('Automatic Google linking and verified login preserve an active product continuation', async () => {
  linked = false; show(); await product(49);
  fireEvent.click(await screen.findByRole('link', { name: t.returnToBbsSignIn }));
  fireEvent.click(await screen.findByRole('button', { name: t.back }));
  await google(); await product(49); at('/telegram-app/product/49');
  expect(localStorage.getItem('token')).toBe('verified-token');
});
it('Google linking after abandonment ignores stale router product metadata', async () => {
  linked = false; show(); await product(49); await backToShop();
  fireEvent.click(screen.getByRole('button', { name: 'Stale Google return' }));
  // Stale metadata without challenge data correctly reports lost context. Cancel
  // that display hint before explicitly starting a new Google flow.
  fireEvent.click(await screen.findByRole('button', { name: t.cancel }));
  await google(); await waitFor(() => at('/telegram-app/shop'));
  await screen.findByRole('button', { name: /^(Account|Customer)$/ });
  fireEvent.click(screen.getByRole('button', { name: /^(Account|Customer)$/ }));
  expect(screen.getByText(user.email)).toBeInTheDocument();
  expect(screen.queryByText(t.telegramContinueToBbs)).not.toBeInTheDocument();
});
it.each(['WebApp', 'URL'])('consumed A accepts a genuinely new B from %s and resets detail data', async source => {
  const view = show(); await product(49); await backToShop();
  if (source === 'WebApp') webApp.initDataUnsafe.start_param = 'product_50';
  else window.history.replaceState({}, '', '/?tgWebAppStartParam=product_50');
  activate(); await product(50); at('/telegram-app/product/50');
  expect(screen.queryByRole('heading', { name: 'Product 49' })).not.toBeInTheDocument();
  await backToShop(); const location = screen.getByTestId('location').textContent;
  activate(); expect(screen.getByTestId('location')).toHaveTextContent(location);
  expect(events.get('activated').size).toBe(2); // Layout navigation + existing Shop session observer.
  view.unmount(); expect(events.get('activated').size).toBe(0);
});
it('a new browsing instance may open the same A again', async () => {
  const view = show(); await product(49); await backToShop(); view.unmount();
  show(); await product(49); at('/telegram-app/product/49');
});
it('ordinary launch login still goes to Shop', async () => {
  delete webApp.initDataUnsafe.start_param; show(); await login();
  await screen.findByRole('button', { name: /^(Account|Customer)$/ }); at('/telegram-app/shop');
});
it('navigation state itself performs no storage or API actions and cannot revive consumed Google hints', () => {
  const before = [localStorage.length, sessionStorage.length];
  const navigation = createTelegramProductNavigation();
  expect(navigation.claimAutomatic()).toBe(true); expect(navigation.claimAutomatic()).toBe(false);
  navigation.consume(); expect(navigation.destination('49')).toBeNull();
  navigation.continueProduct('../admin'); expect(navigation.destination('49')).toBeNull();
  navigation.activate({ type: 'product', productId: '50' });
  expect(navigation.destination('49').productId).toBe('50');
  expect(navigation.claimAutomatic()).toBe(false);
  expect([localStorage.length, sessionStorage.length]).toEqual(before);
  expect(axios.create).not.toHaveBeenCalled(); expect(api.post).not.toHaveBeenCalled();
});
it('keeps shop as a distinct automatic destination in the shared navigation state', () => {
  webApp.initDataUnsafe.start_param = 'shop';
  const navigation = createTelegramProductNavigation();
  expect(navigation.destination()).toEqual({ type: 'shop' });
  expect(navigation.claimAutomatic()).toBe(true);
  expect(navigation.claimAutomatic()).toBe(false);
});
