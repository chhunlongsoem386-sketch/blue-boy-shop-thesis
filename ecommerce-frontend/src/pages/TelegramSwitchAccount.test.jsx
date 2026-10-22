// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter, Outlet, Route, Routes, useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import { render, changeLanguage } from '../testUtils/telegramLanguage';
import langData from '../lang';
import TelegramSwitchAccount from './TelegramSwitchAccount';
import TelegramAccounts from './TelegramAccounts';
import TelegramSessionTransitionGate from '../components/TelegramSessionTransitionGate';
import TelegramMiniApp from './TelegramMiniApp';
import TelegramShop from './TelegramShop';
import TelegramCart from './TelegramCart';
import TelegramOrders from './TelegramOrders';
import TelegramCheckoutShippingAddress from './TelegramCheckoutShippingAddress';
import TelegramAbaPayment from './TelegramAbaPayment';
import TelegramActivationLayout from '../components/TelegramActivationLayout';
import { clearTelegramSessionBinding, primeTelegramSessionBinding, getTelegramSessionUser, trackTelegramMutation } from '../utils/telegramSession';
import { clearTelegramCheckoutDraft, saveTelegramCheckoutDraft, TELEGRAM_CHECKOUT_DRAFT_KEY } from '../utils/telegramCheckoutDraft';
vi.mock('axios', () => ({ default: { defaults: { baseURL: '/api', headers: { common: {} } }, create: vi.fn() } }));
const a = { link_id: 'A'.repeat(64), name: 'A Customer', email: 'a@example.com' };
const b = { link_id: 'B'.repeat(64), name: 'B Customer', email: 'b@example.com' };
const user = account => ({ id: account === a ? 1 : 2, role: 'customer', name: account.name, email: account.email });
const list = { current_account: a, accounts: [{ ...b, is_current: false }, { ...a, is_current: true }] };
const switched = () => ({ data: { switched: true, token: 'switch-B', expires_at: new Date(Date.now() + 86400000).toISOString(), user: user(b), account: b } });
const deferred = () => { let resolve, reject; const promise = new Promise((r,j) => { resolve=r; reject=j; }); return { promise, resolve, reject }; };
function NavigationProbe() {
  const navigate = useNavigate(), location = useLocation();
  return <><span data-testid="path">{location.pathname}</span>
    {['shop','switch-account','cart','orders','checkout/shipping-address','payment/OLD'].map(path => <button key={path} onClick={() => navigate(`/telegram-app/${path}`)}>{`Go ${path}`}</button>)}</>;
}
beforeEach(() => {
  window.Telegram = { WebApp: { initData: 'launch', platform: 'tdesktop', colorScheme: 'dark', ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  localStorage.setItem('token', 'switch-A'); localStorage.setItem('user', JSON.stringify(user(a)));
  primeTelegramSessionBinding({ initData: 'launch', token: 'switch-A', account: a, user: user(a) });
});
afterEach(() => { cleanup(); clearTelegramSessionBinding(); clearTelegramCheckoutDraft(); localStorage.clear(); sessionStorage.clear(); delete window.Telegram; delete axios.defaults.headers.common.Authorization; vi.restoreAllMocks(); vi.clearAllMocks(); });
function setup({ path = 'switch-account', accounts = () => Promise.resolve({ data: list }), switchRequest = () => Promise.resolve(switched()), me = () => Promise.resolve({ data: user(b) }), resource, sharedHeader = false } = {}) {
  const post = vi.fn((url, ...args) => {
    if (url.endsWith('/accounts')) return accounts(...args);
    if (url.endsWith('/switch-account')) return switchRequest(...args);
    if (url.endsWith('/validate')) return Promise.resolve({ data: { valid: true } });
    if (url.endsWith('/link-status')) return Promise.resolve({ data: { valid: true, linked: true, account: a } });
    throw Error('Unexpected mutation');
  });
  const get = vi.fn((url, config) => {
    if (url === '/me') return me(config);
    if (resource) { const response = resource(url, config); if (response) return response; }
    if (url === '/me/recoverable-payment') return Promise.resolve({ data: { recoverable_payment: null } });
    if (url === '/me/addresses') return Promise.resolve({ data: { addresses: [] } });
    return Promise.resolve({ data: [] });
  });
  const api = { post, get, put: vi.fn(), delete: vi.fn(), patch: vi.fn() }; axios.create.mockReturnValue(api);
  render(<MemoryRouter initialEntries={[`/telegram-app/${path}`]}><NavigationProbe /><Routes><Route element={sharedHeader ? <TelegramActivationLayout lang="EN" setLang={vi.fn()} /> : <Outlet />}><Route element={<TelegramSessionTransitionGate />}>
    <Route path="/telegram-app" element={<TelegramMiniApp />} />
    <Route path="/telegram-app/switch-account" element={<TelegramSwitchAccount />} />
    <Route path="/telegram-app/accounts" element={<TelegramAccounts />} />
    <Route path="/telegram-app/shop" element={<TelegramShop />} />
    <Route path="/telegram-app/cart" element={<TelegramCart />} />
    <Route path="/telegram-app/orders" element={<TelegramOrders />} />
    <Route path="/telegram-app/checkout/shipping-address" element={<TelegramCheckoutShippingAddress />} />
    <Route path="/telegram-app/payment/:merchantTranId" element={<TelegramAbaPayment />} />
  </Route></Route></Routes></MemoryRouter>);
  return api;
}
async function selectAndConfirm() {
  fireEvent.click(await screen.findByRole('button', { name: `${b.name} ${b.email}` }));
  fireEvent.click(screen.getByRole('button', { name: langData.EN.telegramSwitchAccount }));
}

it('moves Switch Account into Manage Accounts while Orders and Sign Out stay in the popup', async () => {
  setup({ path: 'shop', sharedHeader: true }); await waitFor(() => expect(getTelegramSessionUser()).toEqual(user(a)));
  fireEvent.click(screen.getByRole('button', { name: langData.EN.account }));
  const panel = screen.getByRole('button', { name: langData.EN.account }).getAttribute('aria-controls');
  expect(within(document.getElementById(panel)).queryByRole('link', { name: langData.EN.telegramSwitchAccount })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: langData.EN.myOrders })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: langData.EN.telegramSignOut })).toBeInTheDocument();
  const management = screen.getByRole('link', { name: langData.EN.telegramAccountsTitle });
  expect(management).toHaveAttribute('href', '/telegram-app/accounts');
  expect(screen.queryByText(/Disconnect/)).not.toBeInTheDocument();
  fireEvent.click(management);
  const switchAction = await screen.findByRole('link', { name: langData.EN.telegramSwitchAccount });
  expect(switchAction).toHaveAttribute('href', '/telegram-app/switch-account');
  fireEvent.click(switchAction);
  await screen.findByRole('heading', { name: langData.EN.telegramSwitchTitle });
});

it('loads with current bearer and initData, renders backend current account, and confirms explicitly', async () => {
  const api = setup(); await screen.findByRole('button', { name: `${b.name} ${b.email}` });
  expect(api.post).toHaveBeenCalledExactlyOnceWith('/telegram-mini-app/accounts', { init_data: 'launch' }, expect.objectContaining({ headers: { Authorization: 'Bearer switch-A' } }));
  expect(screen.queryByRole('button', { name: `${a.name} ${a.email}` })).not.toBeInTheDocument();
  expect(document.body.textContent).not.toContain(a.link_id); expect(document.body.textContent).not.toContain(b.link_id);
  fireEvent.click(screen.getByRole('button', { name: `${b.name} ${b.email}` }));
  expect(screen.getByRole('heading', { name: langData.EN.telegramSwitchConfirm })).toBeInTheDocument();
  expect(api.post).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: langData.EN.cancel }));
  expect(api.post).toHaveBeenCalledTimes(1);
});

it('one account shows a no-other-account notice and Back without targets', async () => {
  const api = setup({ accounts: () => Promise.resolve({ data: { current_account: a, accounts: [{ ...a, is_current: true }] } }) });
  await screen.findByText(langData.EN.telegramSwitchNone);
  expect(screen.getByRole('link', { name: langData.EN.back })).toHaveAttribute('href', '/telegram-app/shop');
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(screen.getByText(langData.EN.telegramSwitchEmptyHelp)).toBeInTheDocument();
  expect(document.querySelector(".telegram-switch__empty .bi-person")).toHaveAttribute("aria-hidden", "true");
  expect(screen.queryByRole('button', { name: langData.EN.telegramSwitchAccount })).not.toBeInTheDocument();
});

it('blocks A UI and routes during rotation, verifies B, clears draft, and refetches Shop under B', async () => {
  const pending = deferred(), me = deferred();
  saveTelegramCheckoutDraft({ selectedAddressId: 9, deliveryNote: 'A note' });
  const api = setup({ switchRequest: () => pending.promise, me: () => me.promise });
  await selectAndConfirm();
  expect(screen.getByText(langData.EN.telegramSwitchingAccount)).toBeInTheDocument();
  expect(screen.queryByText(a.email)).not.toBeInTheDocument();
  expect(screen.queryByText(b.email)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Go cart' }));
  expect(screen.queryByText(langData.EN.loadingCart)).not.toBeInTheDocument();
  expect(api.get.mock.calls.some(([url]) => url === '/cart')).toBe(false);
  await act(async () => pending.resolve(switched()));
  expect(localStorage.getItem('token')).toBe('switch-B');
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  await act(async () => me.resolve({ data: user(b) }));
  await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/telegram-app/shop'));
  await waitFor(() => expect(api.get).toHaveBeenCalledWith('/me/recoverable-payment', expect.objectContaining({ headers: { Authorization: 'Bearer switch-B' } })));
  expect(getTelegramSessionUser()).toEqual(user(b));
  expect(api.post.mock.calls.filter(([url]) => url.endsWith('/switch-account'))).toHaveLength(1);
});

it.each(['network','malformed','me'])('returns to entry with recovery guidance after %s failure, with no retry', async mode => {
  const api = setup({ switchRequest: () => mode === 'network' ? Promise.reject(Error('offline')) : Promise.resolve(mode === 'malformed' ? { data: {} } : switched()), me: () => Promise.reject({ response: { status: 401 } }) });
  await selectAndConfirm();
  await screen.findByText(langData.EN.telegramSwitchUncertain);
  expect(localStorage.getItem('token')).toBeNull(); expect(getTelegramSessionUser()).toBeNull();
  expect(api.post.mock.calls.filter(([url]) => url.endsWith('/switch-account'))).toHaveLength(1);
});

it.each(['EN', 'KH', 'CN'])('stale launch shows a neutral security notice in %s and Back preserves A without switching', async code => {
  const api = setup({ accounts: () => Promise.reject({ response: { status: 401, data: { code: 'telegram_session_unverified' } } }) });
  await screen.findByText(langData.EN.telegramSwitchReopen);
  changeLanguage(code);
  const t = langData[code];
  expect(screen.getByRole('heading', { name: t.telegramSwitchSecurityTitle })).toBeInTheDocument();
  expect(screen.getByText(t.telegramSwitchReopen)).toBeInTheDocument();
  const notice = screen.getByRole('status');
  expect(notice).toHaveClass('telegram-switch__security');
  expect(notice).not.toHaveClass('telegram-mini-app__connect-error');
  expect(notice.querySelector('.bi-shield-lock')).toHaveAttribute('aria-hidden', 'true');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: t.telegramSwitchAccount })).not.toBeInTheDocument();
  expect(api.post).toHaveBeenCalledOnce();
  expect(localStorage.getItem('token')).toBe('switch-A'); expect(getTelegramSessionUser()).toEqual(user(a));
  fireEvent.click(screen.getByRole('link', { name: t.back }));
  await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/telegram-app/shop'));
  expect(api.post.mock.calls.some(([url]) => url.endsWith('/switch-account'))).toBe(false);
  expect(localStorage.getItem('token')).toBe('switch-A'); expect(getTelegramSessionUser()).toEqual(user(a));
});

it('blocks switching during an unresolved owned mutation even on a direct switch route', async () => {
  const held = deferred(); const mutation = trackTelegramMutation(() => held.promise);
  const api = setup(); await selectAndConfirm();
  expect(screen.getByText(langData.EN.telegramSwitchBusy)).toBeInTheDocument();
  expect(api.post.mock.calls.filter(([url]) => url.endsWith('/switch-account'))).toHaveLength(0);
  await act(async () => held.resolve({})); await mutation;
});

it('translates switch and confirmation in EN/KH/CN while preserving dark theme', async () => {
  const api = setup(); await screen.findByRole('button', { name: `${b.name} ${b.email}` });
  for (const code of ['EN','KH','CN']) {
    changeLanguage(code); expect(screen.getByText(langData[code].telegramSwitchCurrent)).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('data-telegram-theme','dark');
    expect(screen.getByText(langData[code].telegramSwitchHelp)).toBeInTheDocument();
    expect(screen.getByText(langData[code].telegramManageCurrent)).toHaveClass('telegram-switch__badge');
    fireEvent.click(screen.getByRole('button', { name: `${b.name} ${b.email}` }));
    expect(screen.getByText(langData[code].telegramSwitchConfirm)).toBeInTheDocument();
    expect(screen.getByText(langData[code].telegramSwitchSessionHelp)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: langData[code].telegramSwitchAccount })).toHaveClass('telegram-mini-app__connect-submit');
    expect(screen.getByRole('button', { name: langData[code].cancel })).toHaveClass('telegram-mini-app__connect-back');
    expect(screen.queryByRole('link', { name: langData[code].back })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain('undefined');
    fireEvent.click(screen.getByRole('button', { name: langData[code].cancel }));
    expect(screen.getByRole('link', { name: langData[code].back })).toHaveAttribute('href', '/telegram-app/shop');
    expect(screen.queryByRole('button', { name: langData[code].cancel })).not.toBeInTheDocument();
  }
  expect(api.post).toHaveBeenCalledTimes(1);
});

it('ignores A recovery response arriving after B has switched and loaded', async () => {
  const old = deferred();
  const api = setup({ path:'shop', resource: (url, config) => url === '/me/recoverable-payment' && config.headers.Authorization === 'Bearer switch-A' ? old.promise : null });
  await waitFor(() => expect(api.get.mock.calls.some(([url]) => url === '/me/recoverable-payment')).toBe(true));
  fireEvent.click(screen.getByRole('button', { name: 'Go switch-account' })); await selectAndConfirm();
  await waitFor(() => expect(getTelegramSessionUser()).toEqual(user(b)));
  await act(async () => old.resolve({ data: { recoverable_payment: { order_id: 991, status: 'pending', merchant_tran_id: 'OLD', amount: '999.00', currency:'USD', expires_at: new Date(Date.now()+60000).toISOString() } } }));
  expect(screen.queryByText(/991|999.00/)).not.toBeInTheDocument();
});

it.each(['cart','orders'])('unmounts A %s data and refetches B with B bearer', async path => {
  const api = setup({ path, resource: (url, config) => {
    const owner = config?.headers?.Authorization === 'Bearer switch-A' ? 'A' : 'B';
    if (url === '/cart') return Promise.resolve({ data: [{ id:1, quantity:1, product:{ name:`${owner} private item`, selling_price:5 } }] });
    if (url === '/orders') return Promise.resolve({ data:[{ id: owner === 'A' ? 901 : 902, created_at:'2026-10-01',status:'completed',payment_method:'ABA',total_amount:5 }] });
  } });
  await screen.findByText(path === 'cart' ? 'A private item' : /901/);
  fireEvent.click(screen.getByRole('button',{name:'Go switch-account'}));
  expect(screen.queryByText(path === 'cart' ? 'A private item' : /901/)).not.toBeInTheDocument();
  await selectAndConfirm(); await waitFor(() => expect(getTelegramSessionUser()).toEqual(user(b)));
  fireEvent.click(screen.getByRole('button',{name:`Go ${path}`}));
  await screen.findByText(path === 'cart' ? 'B private item' : /902/);
  expect(screen.queryByText(path === 'cart' ? 'A private item' : /901/)).not.toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith(`/${path}`,expect.objectContaining({headers:{Authorization:'Bearer switch-B'}}));
});

it('stops old payment timers on navigation and ignores late A payment status after switching', async () => {
  const timer = vi.spyOn(window,'setInterval'), clear = vi.spyOn(window,'clearInterval');
  const old = deferred();
  const api = setup({ path:'payment/OLD', resource: url => url.startsWith('/payment-gateway/') ? old.promise : null });
  await waitFor(() => expect(api.get.mock.calls.some(([url]) => url.startsWith('/payment-gateway/'))).toBe(true));
  const timerIds = timer.mock.results.map(result => result.value);
  fireEvent.click(screen.getByRole('button',{name:'Go switch-account'}));
  for (const id of timerIds) expect(clear).toHaveBeenCalledWith(id);
  await selectAndConfirm(); await waitFor(() => expect(getTelegramSessionUser()).toEqual(user(b)));
  await act(async () => old.resolve({ data:{payment_transaction:{merchant_tran_id:'OLD',status:'pending',order_id:991,amount:'999.00'},payment_gateway:{qr_string:'A-secret-QR'}} }));
  expect(document.body.textContent).not.toContain('A-secret-QR');
  expect(api.post.mock.calls.some(([url])=>url.includes('/expire')||url.includes('/retry'))).toBe(false);
  expect(api.get.mock.calls.filter(([url])=>url.startsWith('/payment-gateway/'))).toHaveLength(1);
});

it('keeps A active on definite rejection and allows returning safely after a same-account no-op', async () => {
  let rejected = true;
  saveTelegramCheckoutDraft({ selectedAddressId: 7 });
  const api = setup({ switchRequest: () => rejected ? Promise.reject({ response: { status: 403, data: { code: 'telegram_account_selection_invalid' } } })
    : Promise.resolve({ data: { switched: false, account: a } }) });
  await selectAndConfirm(); await screen.findByText(langData.EN.telegramSwitchRejected);
  expect(getTelegramSessionUser()).toEqual(user(a));
  expect(localStorage.getItem('token')).toBe('switch-A');
  rejected = false; await selectAndConfirm();
  await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/telegram-app/shop'));
  expect(localStorage.getItem('token')).toBe('switch-A');
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toContain('7');
  expect(api.get.mock.calls.some(([url]) => url === '/me')).toBe(false);
});

it('duplicate confirmation dispatches one switch', async () => {
  const pending = deferred(); const api = setup({ switchRequest: () => pending.promise });
  fireEvent.click(await screen.findByRole('button', { name: `${b.name} ${b.email}` }));
  const confirm = screen.getByRole('button', { name: langData.EN.telegramSwitchAccount });
  fireEvent.click(confirm); fireEvent.click(confirm);
  expect(api.post.mock.calls.filter(([url]) => url.endsWith('/switch-account'))).toHaveLength(1);
  await act(async () => pending.resolve(switched()));
});

it('real cart mutation remains tracked after leaving Cart and blocks switching until settled', async () => {
  const held = deferred();
  const api = setup({ path: 'cart', resource: url => url === '/cart' ? Promise.resolve({ data: [{ id:1,quantity:1, product:{name:'A cart item',selling_price:5} }] }) : null });
  api.put.mockImplementation(() => held.promise);
  await screen.findByText('A cart item');
  fireEvent.click(screen.getByRole('button', { name: `${langData.EN.increaseQuantity}: A cart item` }));
  await waitFor(() => expect(api.put).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByRole('button', { name: 'Go switch-account' }));
  await selectAndConfirm(); await screen.findByText(langData.EN.telegramSwitchBusy);
  expect(api.post.mock.calls.some(([url]) => url.endsWith('/switch-account'))).toBe(false);
  await act(async () => held.resolve({ data: [] }));
  fireEvent.click(screen.getByRole('button', { name: langData.EN.telegramSwitchAccount }));
  await waitFor(() => expect(getTelegramSessionUser()).toEqual(user(b)));
});

it('does not carry A saved-address display or selection into B', async () => {
  const { addressOptions, locationFields } = await import('../utils/customerAddresses');
  const location = {};
  for (const [index, field] of locationFields.entries()) location[field] = addressOptions(location)[index][0].code;
  const api = setup({ path:'checkout/shipping-address', resource: (url, config) => {
    if (url !== '/me/addresses') return null;
    const owner = config.headers.Authorization === 'Bearer switch-A' ? 'A' : 'B';
    return Promise.resolve({ data: { addresses: [{ id:owner === 'A' ? 7 : 8, label:`${owner} private address`,recipient_name:`${owner} Recipient`,phone:'+85512345678',address_detail:'House',is_default:true,...location }] } });
  } });
  await screen.findByText('A private address');
  fireEvent.click(screen.getByRole('button',{name:'Go switch-account'}));
  expect(screen.queryByText('A private address')).not.toBeInTheDocument();
  await selectAndConfirm(); await waitFor(() => expect(getTelegramSessionUser()).toEqual(user(b)));
  fireEvent.click(screen.getByRole('button',{name:'Go checkout/shipping-address'}));
  await screen.findByText('B private address');
  expect(screen.queryByText('A private address')).not.toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith('/me/addresses',expect.objectContaining({headers:{Authorization:'Bearer switch-B'}}));
});


it('shows a non-actionable current card and multiple premium account rows without changing account data', async () => {
  const c = { link_id: 'C'.repeat(64), name: 'គណនីអតិថិជន', email: `${'long-address'.repeat(8)}@example.com`, is_current: false };
  const d = { link_id: 'D'.repeat(64), name: '客户账户', email: 'd@example.com', is_current: false };
  const api = setup({ accounts: () => Promise.resolve({ data: { current_account: a, accounts: [...list.accounts, c, d] } }) });
  await screen.findByRole('button', { name: `${b.name} ${b.email}` });
  const t = langData.EN;
  expect(screen.getByRole('heading', { name: t.blueBoyShop, level: 1 })).toBeInTheDocument();
  expect(document.querySelector('.telegram-mini-app__logo')).toHaveAttribute('width', '48');
  const current = screen.getByRole('region', { name: t.telegramSwitchCurrent });
  expect(within(current).getByText(a.name)).toBeInTheDocument();
  expect(within(current).getByText(a.email)).toBeInTheDocument();
  expect(within(current).queryByRole('button')).not.toBeInTheDocument();
  expect(current.querySelector('.bi-person-check')).toHaveAttribute('aria-hidden', 'true');
  const other = screen.getByRole('region', { name: t.telegramSwitchOthers });
  expect(within(other).getAllByRole('button')).toHaveLength(3);
  for (const account of [b,c,d]) {
    const row = within(screen.getByRole('region', { name: t.telegramSwitchOthers })).getByRole('button', { name: `${account.name} ${account.email}` });
    expect(row).toHaveClass('telegram-switch__choice');
    expect(row.querySelector('.bi-chevron-right')).toHaveAttribute('aria-hidden', 'true');
    expect(row.querySelector('.bi-person')).toHaveAttribute('aria-hidden', 'true');
    expect(document.body).not.toHaveTextContent(account.link_id);
    fireEvent.click(row);
    const confirm = screen.getByRole('region', { name: t.telegramSwitchConfirm });
    expect(within(confirm).getByText(account.email)).toBeInTheDocument();
    expect(within(confirm).getByText(a.email)).toBeInTheDocument();
    expect(confirm.querySelector('.bi-arrow-left-right')).toHaveAttribute('aria-hidden', 'true');
    fireEvent.click(within(confirm).getByRole('button', { name: t.cancel }));
  }
  expect(api.post).toHaveBeenCalledOnce();
  expect(localStorage.getItem('token')).toBe('switch-A');
  fireEvent.click(screen.getByRole('link', { name: t.back }));
  await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/telegram-app/shop'));
  expect(getTelegramSessionUser()).toEqual(user(a));
});
