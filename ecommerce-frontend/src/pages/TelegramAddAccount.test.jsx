// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { StrictMode, useState } from 'react';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Link, MemoryRouter, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { render, changeLanguage } from '../testUtils/telegramLanguage';
import TelegramAddAccount from './TelegramAddAccount';
import TelegramAddAccountLayout from '../components/TelegramAddAccountLayout';
import TelegramActivationLayout from '../components/TelegramActivationLayout';
import TelegramRegister from './TelegramRegister';
import TelegramVerifyEmail from './TelegramVerifyEmail';
import TelegramShop from './TelegramShop';
import TelegramMiniApp from './TelegramMiniApp';
import TelegramSwitchAccount from './TelegramSwitchAccount';
import TelegramManageAccounts from './TelegramManageAccounts';
import TelegramAccounts from './TelegramAccounts';
import { clearTelegramSessionBinding, getTelegramSessionGeneration, getTelegramSessionUser, primeTelegramSessionBinding } from '../utils/telegramSession';
import { clearTelegramCheckoutDraft, saveTelegramCheckoutDraft, TELEGRAM_CHECKOUT_DRAFT_KEY } from '../utils/telegramCheckoutDraft';
import { clearTelegramGooglePending, TELEGRAM_GOOGLE_PENDING_KEY } from '../utils/telegramGoogleLink';
import { clearPendingRegistration, setPendingRegistration } from '../utils/pendingRegistration';
import langData from '../lang';

vi.mock('axios', () => ({ default: { defaults: { baseURL: '/api', headers: { common: {} } }, create: vi.fn() } }));
const t = langData.EN;
const a = { id: 1, name: 'Account A', email: 'a@example.test', role: 'customer' };
const b = { name: 'Account B', email: 'b@example.test' };
const account = (user, letter) => ({ name: user.name, email: user.email, link_id: letter.repeat(64) });
const intent = { challenge_id: 'a'.repeat(64), challenge_secret: 'b'.repeat(64), expires_in: 300, browser_start_url: `https://api-bbs.teamkh.com/auth/google/telegram/${'a'.repeat(64)}` };
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
let api, link, googleStart, googleStatus, googleConfirm, me, webApp, events, linked, baseline, userChanged;
const failure = (status, message, code) => ({ response: { status, data: { message, code } } });
function Probe() {
  const location = useLocation(); const navigate = useNavigate();
  return <><span data-testid="path">{location.pathname}</span><span data-testid="state">{JSON.stringify(location.state)}</span>
    <button onClick={() => navigate('/telegram-app/accounts/add/existing')}>Go existing</button>
    <button onClick={() => navigate('/telegram-app')}>Go entry</button></>;
}
function SharedLayout() {
  const [lang, setLang] = useState(() => localStorage.getItem('lang') || 'EN');
  return <TelegramActivationLayout lang={lang} setLang={setLang} />;
}
function show(path = '/telegram-app/accounts/add', sharedHeader = false) {
  return render(<StrictMode><MemoryRouter initialEntries={[path]}><Probe /><Routes><Route element={sharedHeader ? <SharedLayout /> : <Outlet />}>
    <Route path="/telegram-app/accounts/add" element={<TelegramAddAccountLayout />}>
      <Route index element={<TelegramAddAccount key="hub" />} />
      <Route path="existing" element={<TelegramAddAccount key="existing" existing />} />
      <Route path="register" element={<TelegramRegister addAccount />} />
      <Route path="register/verify" element={<TelegramVerifyEmail addAccount />} />
    </Route>
    <Route path="/telegram-app/shop" element={<TelegramShop />} />
    <Route path="/telegram-app" element={<TelegramMiniApp />} />
    <Route path="/telegram-app/profile" element={<Link to="/telegram-app/accounts">{t.telegramAccountsTitle}</Link>} />
    <Route path="/telegram-app/accounts" element={<TelegramAccounts />} />
    <Route path="/telegram-app/accounts/manage" element={<TelegramManageAccounts />} />
    <Route path="/telegram-app/switch-account" element={<TelegramSwitchAccount />} />
  </Route></Routes></MemoryRouter></StrictMode>);
}
beforeEach(() => {
  vi.stubEnv('VITE_TELEGRAM_GOOGLE_LINK_ORIGIN', 'https://api-bbs.teamkh.com');
  HTMLDialogElement.prototype.showModal = vi.fn(function () { this.setAttribute('open', ''); });
  HTMLDialogElement.prototype.close = vi.fn(function () { this.removeAttribute('open'); });
  events = new Map();
  webApp = { initData: 'signed-launch', platform: 'tdesktop', colorScheme: 'dark', ready: vi.fn(), openLink: vi.fn(),
    onEvent: vi.fn((event, callback) => { if (!events.has(event)) events.set(event, new Set()); events.get(event).add(callback); }),
    offEvent: vi.fn((event, callback) => events.get(event)?.delete(callback)) };
  window.Telegram = { WebApp: webApp };
  localStorage.setItem('token', 'token-A'); localStorage.setItem('user', JSON.stringify(a));
  axios.defaults.headers.common.Authorization = 'Bearer token-A';
  primeTelegramSessionBinding({ initData: webApp.initData, token: 'token-A', account: a, user: a });
  saveTelegramCheckoutDraft({ selectedAddressId: 7, shippingMethod: 'VET', paymentMethod: 'ABA', deliveryNote: 'A draft' });
  baseline = { generation: getTelegramSessionGeneration(), user: localStorage.getItem('user'), draft: sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY) };
  userChanged = vi.fn(); window.addEventListener('userChanged', userChanged);
  linked = [account(a, 'A')];
  me = vi.fn().mockResolvedValue({ data: a });
  link = vi.fn(async payload => { if (!linked.some(value => value.email === payload.email)) linked.push(account({ name: payload.email, email: payload.email }, linked.length === 1 ? 'B' : 'C')); return { data: { linked: true } }; });
  googleStart = vi.fn().mockResolvedValue({ status: 201, data: intent });
  googleStatus = vi.fn().mockResolvedValue({ data: { status: 'google_completed', account: b } });
  googleConfirm = vi.fn(async () => { linked.push(account(b, 'B')); return { data: { linked: true } }; });
  api = {
    get: vi.fn((url) => {
      if (url === '/me') return me();
      if (url === '/me/recoverable-payment') return Promise.resolve({ data: { recoverable_payment: null } });
      return Promise.resolve({ data: [] });
    }),
    post: vi.fn(async (url, payload) => {
      if (url.endsWith('/link-existing')) return link(payload);
      if (url.endsWith('/google-link/start')) return googleStart(payload);
      if (url.endsWith('/google-link/status')) return googleStatus(payload);
      if (url.endsWith('/google-link/confirm')) return googleConfirm(payload);
      if (url === '/register') return { status: 202, data: { challenge_token: 'c'.repeat(64), retry_after: 60 } };
      if (url === '/register/verify') return { status: 201, data: { code: 'verificationSuccess' } };
      if (url.endsWith('/restore-session')) return { data: { restored: true, user: a } };
      if (url.endsWith('/accounts') || url.endsWith('/linked-accounts')) return { data: { current_account: account(a, 'A'), accounts: linked.map((item, index) => ({ ...item, is_current: index === 0 })) } };
      if (url === '/logout') return { status: 200 };
      if (url.endsWith('/validate')) return { data: { valid: true } };
      if (url.endsWith('/login')) throw { response: { status: 409, data: { code: 'telegram_account_selection_required', accounts: linked } } };
      if (url.endsWith('/link-status')) return { data: { valid: true, linked: true, accounts: linked, requires_account_selection: linked.length > 1 } };
      throw new Error('Unexpected mutation');
    }), put: vi.fn(), delete: vi.fn(), patch: vi.fn(),
  };
  axios.create.mockReturnValue(api);
});
afterEach(() => {
  cleanup(); window.removeEventListener('userChanged', userChanged); clearTelegramGooglePending(); clearPendingRegistration(); clearTelegramCheckoutDraft(); clearTelegramSessionBinding();
  localStorage.clear(); sessionStorage.clear(); delete window.Telegram; delete axios.defaults.headers.common.Authorization; vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.clearAllMocks();
});
function preserved({ generation = true } = {}) {
  expect(localStorage.getItem('token')).toBe('token-A'); expect(localStorage.getItem('user')).toBe(baseline.user);
  expect(getTelegramSessionUser()).toEqual(a); expect(axios.defaults.headers.common.Authorization).toBe('Bearer token-A');
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBe(baseline.draft);
  if (generation) expect(getTelegramSessionGeneration()).toBe(baseline.generation);
  expect(api.post.mock.calls.some(([url]) => /\/login$|\/switch-account$|\/checkout$/.test(url))).toBe(false);
  expect(api.put).not.toHaveBeenCalled(); expect(api.delete).not.toHaveBeenCalled();
}
async function password(email = b.email, code = 'EN') {
  const words = langData[code];
  fireEvent.change(await screen.findByLabelText(words.email), { target: { value: email } });
  fireEvent.change(screen.getByLabelText(words.password), { target: { value: 'private-password' } });
  fireEvent.click(screen.getByRole('button', { name: words.telegramConnectAccountAction }));
}
async function startGoogle() {
  fireEvent.click(await screen.findByRole('button', { name: t.googleContinue }));
  await screen.findByText(t.telegramGoogleWaiting);
}
async function confirmGoogle() {
  await startGoogle();
  await act(async () => { for (const callback of events.get('activated') || []) callback(); });
  await waitFor(() => expect(googleConfirm).toHaveBeenCalledOnce());
}

it('opens the guarded add-account hub through Manage Accounts', async () => {
  localStorage.setItem('lang', 'EN');
  show('/telegram-app/shop', true);
  fireEvent.click(await screen.findByRole('button', { name: a.name }));
  const management = await screen.findByRole('link', { name: t.telegramAccountsTitle });
  const panel = management.parentElement;
  expect(within(panel).getAllByRole('link').map(node => node.textContent)).toEqual([t.telegramConnectedMenuStatus, t.myOrders, t.telegramAccountsTitle]);
  expect(within(panel).queryByRole('link', { name: t.telegramSwitchAccount })).not.toBeInTheDocument();
  expect(within(panel).getByText(a.name)).toBeInTheDocument(); fireEvent.click(management);
  fireEvent.click(await screen.findByRole('link', { name: t.telegramAccountsTitle }));
  expect(await screen.findByRole('link', { name: t.telegramSwitchAccount })).toHaveAttribute('href', '/telegram-app/switch-account');
  fireEvent.click(await screen.findByRole('link', { name: t.telegramAddAccount }));
  await screen.findByRole('button', { name: t.googleContinue });
  expect(screen.getByRole('link', { name: t.telegramConnectExistingAccount })).toHaveAttribute('href', '/telegram-app/accounts/add/existing');
  expect(screen.getByRole('link', { name: t.createAccountTitle })).toHaveAttribute('href', '/telegram-app/accounts/add/register');
  preserved();
});
it.each([b.email, 'third@example.test', a.email])('connects %s idempotently without session/draft changes', async email => {
  linked.push(account(b, 'B'));
  show('/telegram-app/accounts/add/existing'); await password(email);
  await screen.findByRole('heading', { name: t.telegramAddSuccess });
  expect(link).toHaveBeenCalledExactlyOnceWith({ init_data: webApp.initData, email, password: 'private-password' });
  expect(screen.getByText(t.telegramAddStay)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: t.backToShop })).toHaveAttribute('href', '/telegram-app/shop');
  expect(screen.queryByLabelText(t.password)).not.toBeInTheDocument();
  expect(localStorage.length).toBe(2); expect(userChanged).not.toHaveBeenCalled(); preserved();
});
it('serializes password submits and ignores double clicks', async () => {
  const held = deferred(); link.mockReturnValue(held.promise);
  show('/telegram-app/accounts/add/existing'); await password();
  const form = screen.getByRole('form'); fireEvent.submit(form); fireEvent.submit(form);
  await waitFor(() => expect(link).toHaveBeenCalledTimes(1));
  expect(screen.getByRole('button', { name: t.telegramLinking })).toBeDisabled();
  await act(async () => held.resolve({ data: { linked: true } })); await screen.findByText(t.telegramAddSuccess); preserved();
});
it.each([
  [401, 'Invalid email or password.', 'telegramLinkInvalidCredentials'],
  [409, 'This BBS account is already linked to another Telegram account.', 'telegramBbsAlreadyLinked'],
  [401, 'Telegram session could not be verified. Reopen the Mini App.', 'telegramAddReopen'],
  [503, 'private stack or gateway secrets', 'telegramAddFailed'],
])('keeps A active for public link error %s %s', async (status, message, key) => {
  link.mockRejectedValue(failure(status, message)); show('/telegram-app/accounts/add/existing'); await password();
  await screen.findByText(t[key]); expect(screen.queryByDisplayValue('private-password')).not.toBeInTheDocument();
  expect(screen.queryByText('private stack or gateway secrets')).not.toBeInTheDocument(); preserved(); expect(userChanged).not.toHaveBeenCalled();
});
it('handles throttling without logging out A', async () => {
  link.mockRejectedValue(failure(429)); show('/telegram-app/accounts/add/existing'); await password();
  await screen.findByText(t.emailChange.limited); preserved();
});
it('rejects a missing or expired BBS session before offering actions', async () => {
  me.mockRejectedValue(failure(401)); show(); await screen.findByText(t.bbsSignInAgain);
  expect(screen.queryByRole('button', { name: t.googleContinue })).not.toBeInTheDocument();
  expect(localStorage.getItem('token')).toBeNull(); expect(link).not.toHaveBeenCalled(); expect(googleStart).not.toHaveBeenCalled();
});
it('checks BBS session again before password submission and ignores late results after token change', async () => {
  const held = deferred(); link.mockReturnValue(held.promise); show('/telegram-app/accounts/add/existing'); await password();
  await waitFor(() => expect(link).toHaveBeenCalledOnce());
  act(() => { localStorage.setItem('token', 'another-session'); window.dispatchEvent(new Event('userChanged')); });
  await act(async () => held.resolve({ data: { linked: true } }));
  await screen.findByText(t.bbsSignInAgain); expect(screen.queryByText(t.telegramAddSuccess)).not.toBeInTheDocument(); expect(localStorage.getItem('token')).toBe('another-session');
});
it('restores the original Google challenge after activation and automatically confirms without login', async () => {
  show(); await confirmGoogle(); await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/telegram-app/shop'));
  expect(webApp.openLink).toHaveBeenCalledExactlyOnceWith(intent.browser_start_url);
  expect(googleStatus).toHaveBeenCalledWith({ init_data: webApp.initData, challenge_id: intent.challenge_id, challenge_secret: intent.challenge_secret });
  expect(googleConfirm).toHaveBeenCalledOnce(); expect(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).toBeNull();
  expect(document.body.textContent).not.toContain(intent.challenge_secret); expect(screen.getByTestId('state')).not.toHaveTextContent(intent.challenge_id);
  expect(userChanged).not.toHaveBeenCalled(); preserved();
});
it('reuses pending Google state in the original context after remount without starting another intent', async () => {
  const view = show(); await startGoogle(); view.unmount(); show();
  await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/telegram-app/shop'));
  expect(googleStart).toHaveBeenCalledOnce(); expect(googleConfirm).toHaveBeenCalledOnce(); preserved();
});
it('lost Google context requires safe recovery and never guesses a resolved account', async () => {
  const view = show(); await startGoogle(); view.unmount(); sessionStorage.removeItem(TELEGRAM_GOOGLE_PENDING_KEY); show();
  await screen.findByText(t.telegramGoogleLost); expect(googleConfirm).not.toHaveBeenCalled(); preserved();
});
it.each([['telegramGoogleConflict',409,'telegramGoogleConflict'],['telegramGoogleLaunchInvalid',401,'telegramGoogleReopenCompleted'],['telegramGoogleExpired',410,'telegramGoogleExpired']])('Google %s leaves A usable', async (code,status,key) => {
  googleConfirm.mockRejectedValue(failure(status,'private info',code)); show(); await confirmGoogle();
  await screen.findByText(t[key]); preserved(); expect(userChanged).not.toHaveBeenCalled();
});
it('Google start is serialized across double clicks', async () => {
  const held = deferred(); googleStart.mockReturnValue(held.promise); show();
  const button = await screen.findByRole('button', { name: t.googleContinue }); fireEvent.click(button); fireEvent.click(button);
  await waitFor(() => expect(googleStart).toHaveBeenCalledOnce());
  await act(async () => held.resolve({ status: 201, data: intent })); preserved();
});
it('registers/verifies B then prefills email for explicit password connection, preserving A', async () => {
  show('/telegram-app/accounts/add/register');
  fireEvent.change(await screen.findByLabelText(t.name), { target: { value: 'New B' } });
  fireEvent.change(screen.getByLabelText(t.email), { target: { value: b.email } });
  fireEvent.change(screen.getByLabelText(t.password), { target: { value: 'private-password' } });
  fireEvent.change(screen.getByLabelText(t.confirmPassword), { target: { value: 'private-password' } });
  fireEvent.click(screen.getByRole('button', { name: t.createAccountTitle }));
  fireEvent.change(await screen.findByLabelText(t.verificationCode), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: t.verificationTitle }));
  await screen.findByText(t.telegramAddCreated); expect(link).not.toHaveBeenCalled(); preserved();
  fireEvent.click(screen.getByRole('link', { name: t.telegramConnectAccountAction }));
  expect(await screen.findByLabelText(t.email)).toHaveValue(b.email); expect(screen.getByLabelText(t.password)).toHaveValue('');
  expect(screen.getByTestId('state')).not.toHaveTextContent(b.email);
  await password(); await screen.findByText(t.telegramAddSuccess); preserved();
});
it('canceling registration or connection returns safely without auth changes', async () => {
  show('/telegram-app/accounts/add/register'); fireEvent.click(await screen.findByRole('link', { name: t.back }));
  await screen.findByRole('button', { name: t.googleContinue });
  fireEvent.click(screen.getByRole('link', { name: t.telegramConnectExistingAccount }));
  fireEvent.click(await screen.findByRole('link', { name: t.back }));
  fireEvent.click(await screen.findByRole('link', { name: t.back }));
  await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/telegram-app/shop'));
  expect(link).not.toHaveBeenCalled(); preserved();
});
it('success Switch Account opens the existing chooser without rotating until explicitly confirmed', async () => {
  show('/telegram-app/accounts/add/existing'); await password();
  fireEvent.click(await screen.findByRole('link', { name: t.telegramSwitchAccount }));
  await screen.findByRole('heading', { name: t.telegramSwitchTitle });
  await screen.findByRole('button', { name: `${b.email} ${b.email}` }); preserved();
});
it('reload after add restores A rather than choosing newly linked B', async () => {
  const view = show('/telegram-app/accounts/add/existing'); await password(); await screen.findByText(t.telegramAddSuccess);
  view.unmount(); clearTelegramSessionBinding(); show('/telegram-app');
  await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/telegram-app/shop'));
  expect(api.post).toHaveBeenCalledWith('/telegram-mini-app/restore-session', { init_data: webApp.initData }, { headers: { Authorization: 'Bearer token-A' } });
  preserved({ generation: false });
});
it('logout after add revokes only A and the entry chooser still offers both accounts', async () => {
  localStorage.setItem('lang', 'EN');
  show('/telegram-app/accounts/add/existing', true); await password();
  fireEvent.click(await screen.findByRole('link', { name: t.backToShop }));
  fireEvent.click(await screen.findByRole('button', { name: a.name }));
  fireEvent.click(await screen.findByRole('button', { name: t.telegramSignOut }));
  const dialog = screen.getByRole('dialog'); fireEvent.click(within(dialog).getByRole('button', { name: t.telegramSignOut }));
  fireEvent.click(await screen.findByRole('button', { name: t.telegramContinueToShop }));
  await screen.findByRole('heading', { name: t.telegramChooseAccount });
  expect(api.post).toHaveBeenCalledWith('/logout', {}, { headers: { Authorization: 'Bearer token-A' } });
  expect(linked).toHaveLength(2); expect(localStorage.getItem('token')).toBeNull();
});
it.each(['EN','KH','CN'])('renders hub, error and success in %s without extra requests', async code => {
  show(); await screen.findByRole('button', { name: t.googleContinue }); changeLanguage(code); const words = langData[code];
  expect(screen.getByRole('heading', { name: words.telegramAddAccount })).toBeInTheDocument();
  expect(screen.getByRole('main')).toHaveClass('telegram-registration--add-hub');
  expect(document.querySelector('.telegram-mini-app__logo')).toHaveAttribute('width', '48');
  expect(screen.getByText(words.telegramAddStay).closest('p')).toHaveClass('telegram-add-hub__notice');
  expect(document.querySelector('.telegram-add-hub__notice .bi-shield-check')).toHaveAttribute('aria-hidden', 'true');
  const google = screen.getByRole('button', { name: words.googleContinue });
  expect(google).toHaveClass('telegram-add-hub__choice', 'telegram-add-hub__google');
  expect(google.querySelector('.bi-google')).toHaveAttribute('aria-hidden', 'true');
  expect(screen.getByText(words.telegramAddGoogleHelp)).toBeInTheDocument();
  for (const [title, help, route, icon] of [
    [words.telegramConnectExistingAccount, words.telegramAddExistingHelp, 'existing', 'person-check'],
    [words.createAccountTitle, words.telegramAddCreateHelp, 'register', 'person-plus'],
  ]) {
    const action = screen.getByRole('link', { name: title });
    expect(action).toHaveAttribute('href', `/telegram-app/accounts/add/${route}`);
    expect(action).toHaveAccessibleDescription(help);
    expect(action.querySelector(`.bi-${icon}`)).toHaveAttribute('aria-hidden', 'true');
    expect(action.querySelector('.bi-chevron-right')).toHaveAttribute('aria-hidden', 'true');
  }
  expect(screen.getByRole('link', { name: words.back })).toHaveAttribute('href', '/telegram-app/shop');
  expect(screen.getByRole('link', { name: words.back })).toHaveClass('telegram-mini-app__connect-back');
  expect(screen.getByRole('link', { name: words.browseProductsAction })).toHaveAttribute('href', '/telegram-app/shop');
  expect(screen.getByRole('link', { name: words.browseProductsAction })).toHaveClass('telegram-mini-app__connect-browse');
  expect(googleStart).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('link', { name: words.telegramConnectExistingAccount }));
  expect(screen.getByRole('main')).not.toHaveClass('telegram-registration--add-hub');
  link.mockRejectedValueOnce(failure(503)); await password(b.email, code); await screen.findByText(words.telegramAddFailed);
  await password(b.email,code); await screen.findByText(words.telegramAddSuccess);
  expect(screen.getByRole('main')).toHaveClass('telegram-registration--success');
  expect(document.querySelector('.telegram-mini-app__success-icon')).toHaveAttribute('aria-hidden', 'true');
  expect(screen.getByText(words.telegramAddConnected)).toBeInTheDocument();
  expect(screen.getByText(words.telegramSignInAvailable)).toBeInTheDocument();
  expect(document.querySelector('.telegram-mini-app__connected-status-note .bi-telegram')).toHaveAttribute('aria-hidden', 'true');
  expect(screen.getByText(words.telegramAddStay)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: words.backToShop })).toHaveClass('telegram-mini-app__success-primary');
  expect(screen.getByRole('link', { name: words.telegramSwitchAccount })).toHaveClass('telegram-mini-app__success-secondary');
  expect(screen.getByRole('link', { name: words.browseProductsAction })).toHaveAttribute('href', '/telegram-app/shop');
  expect(document.body.textContent).not.toMatch(/✅|undefined|membership|provider.subject/); expect(link).toHaveBeenCalledTimes(2); preserved();
});

it('canceling verification never links the new account or damages A', async () => {
  setPendingRegistration({ challenge_token: 'c'.repeat(64), retry_after: 60 }, b.email);
  show('/telegram-app/accounts/add/register/verify');
  fireEvent.click(await screen.findByRole('link', { name: t.back }));
  await screen.findByRole('form', { name: t.createAccountTitle });
  fireEvent.click(screen.getByRole('link', { name: t.back }));
  await screen.findByRole('button', { name: t.googleContinue });
  expect(link).not.toHaveBeenCalled(); expect(googleStart).not.toHaveBeenCalled(); preserved();
});
it('does not show management choices with no stored token', async () => {
  localStorage.removeItem('token'); clearTelegramSessionBinding(); show();
  await screen.findByText(t.bbsSignInAgain);
  expect(screen.queryByRole('button', { name: t.googleContinue })).not.toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});
it('a genuine bearer expiry before an action invalidates A and prevents linking', async () => {
  show('/telegram-app/accounts/add/existing'); await screen.findByLabelText(t.email);
  me.mockRejectedValue(failure(401)); await password(); await screen.findByText(t.bbsSignInAgain);
  expect(link).not.toHaveBeenCalled(); expect(localStorage.getItem('token')).toBeNull();
});
it('stops on a consumed uncertain Google confirmation without resubmitting or switching', async () => {
  googleConfirm.mockImplementation(async () => { googleStatus.mockResolvedValue({ data: { status: 'consumed' } }); throw new Error('network'); });
  show(); await confirmGoogle(); await screen.findByText(t.telegramGoogleLost);
  expect(googleConfirm).toHaveBeenCalledOnce(); preserved();
});
it('theme and language updates do not restart requests or change A', async () => {
  show(); await screen.findByRole('button', { name: t.googleContinue });
  expect(document.querySelector('main')).toHaveAttribute('data-telegram-theme', 'dark');
  const count = api.get.mock.calls.length;
  act(() => { webApp.colorScheme = 'light'; for (const callback of events.get('themeChanged') || []) callback(); });
  changeLanguage('KH');
  expect(document.querySelector('main')).toHaveAttribute('data-telegram-theme', 'light');
  expect(api.get).toHaveBeenCalledTimes(count); expect(api.post).not.toHaveBeenCalled(); preserved();
});

it('newly added account appears in a freshly loaded management list without switching A', async () => {
  localStorage.setItem('lang', 'EN');
  show('/telegram-app/accounts/add/existing', true); await password();
  await screen.findByRole('heading', { name: t.telegramAddSuccess });
  fireEvent.click(screen.getByRole('link', { name: t.backToShop }));
  fireEvent.click(await screen.findByRole('button', { name: a.name }));
  fireEvent.click(await screen.findByRole('link', { name: t.telegramAccountsTitle }));
  fireEvent.click(await screen.findByRole('link', { name: t.telegramAccountsTitle }));
  fireEvent.click(await screen.findByRole('link', { name: t.telegramManageTitle }));
  await screen.findByRole('button', { name: new RegExp(b.email) });
  expect(api.post).toHaveBeenCalledWith('/telegram-mini-app/linked-accounts', { init_data: webApp.initData }, expect.objectContaining({ headers: { Authorization: 'Bearer token-A' } }));
  expect(api.post.mock.calls.some(([url]) => url.endsWith('/disconnect-account'))).toBe(false);
  preserved();
});

it.each([['EN', 'en'], ['KH', 'km'], ['CN', 'zh']])('add-account starts Google with shared %s language without changing session', async (code, locale) => {
  show();
  await screen.findByRole('button', { name: t.googleContinue });
  changeLanguage(code);
  fireEvent.click(screen.getByRole('button', { name: langData[code].googleContinue }));
  await waitFor(() => expect(googleStart).toHaveBeenCalledExactlyOnceWith({ init_data: webApp.initData, locale }));
  await screen.findByText(langData[code].telegramGoogleWaiting);
  const saved = sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY);
  changeLanguage(code === 'CN' ? 'KH' : 'CN');
  expect(googleStart).toHaveBeenCalledTimes(1);
  expect(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).toBe(saved);
  preserved();
});

it('uses the shared premium existing-account form without changing values, routes or the current session', async () => {
  show('/telegram-app/accounts/add/existing');
  await screen.findByLabelText(t.email);
  fireEvent.change(screen.getByLabelText(t.email), { target: { value: b.email } });
  fireEvent.change(screen.getByLabelText(t.password), { target: { value: 'private-password' } });
  const requests = [api.get.mock.calls.length, api.post.mock.calls.length];
  for (const code of ['EN', 'KH', 'CN']) {
    changeLanguage(code); const words = langData[code];
    expect(screen.getByRole('main')).toHaveClass('telegram-registration--add-existing');
    expect(screen.getByRole('main')).not.toHaveClass('telegram-registration--add-hub');
    expect(screen.getByRole('heading', { name: words.telegramConnectExistingAccount, level: 2 })).toBeInTheDocument();
    expect(document.querySelector('.telegram-mini-app__logo')).toHaveAttribute('width', '48');
    expect(screen.getByRole('form')).toHaveAccessibleDescription(words.telegramAddStay);
    const email = screen.getByLabelText(words.email), passwordInput = screen.getByLabelText(words.password);
    expect(email).toHaveValue(b.email); expect(email).toHaveAttribute('type', 'email');
    expect(email.closest('.telegram-mini-app__connect-input').querySelector('.bi-envelope')).toHaveAttribute('aria-hidden', 'true');
    expect(passwordInput).toHaveValue('private-password'); expect(passwordInput).toHaveAttribute('type', 'password');
    expect(passwordInput).toHaveAttribute('autocomplete', 'current-password');
    expect(passwordInput.closest('.telegram-mini-app__connect-input').querySelector('.bi-lock')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('button', { name: words.telegramConnectAccountAction })).toHaveClass('telegram-mini-app__connect-submit');
    expect(screen.getByText(words.telegramSecureAccountConnection)).toBeInTheDocument();
    const back = screen.getByRole('link', { name: words.back });
    expect(back).toHaveClass('telegram-mini-app__connect-back'); expect(back).toHaveAttribute('href', '/telegram-app/accounts/add');
    const browse = screen.getByRole('link', { name: words.browseProductsAction });
    expect(browse).toHaveClass('telegram-mini-app__connect-browse'); expect(browse).toHaveAttribute('href', '/telegram-app/shop');
    expect([api.get.mock.calls.length, api.post.mock.calls.length]).toEqual(requests); preserved();
  }
  expect(link).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('link', { name: langData.CN.browseProductsAction }));
  await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/telegram-app/shop'));
  preserved();
});
