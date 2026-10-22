// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axios from 'axios';
import TelegramMiniApp from './TelegramMiniApp';
import TelegramLogoutButton from '../components/TelegramLogoutButton';
import { render, changeLanguage } from '../testUtils/telegramLanguage';
import { clearTelegramSessionBinding, primeTelegramSessionBinding, getTelegramSessionUser, invalidateTelegramSessionIfCurrent } from '../utils/telegramSession';
import { clearTelegramCheckoutDraft, saveTelegramCheckoutDraft, readTelegramCheckoutDraft, TELEGRAM_CHECKOUT_DRAFT_KEY } from '../utils/telegramCheckoutDraft';
import langData from '../lang';

vi.mock('axios', () => ({ default: { defaults: { baseURL: '/api', headers: { common: {} } }, create: vi.fn() } }));
const accounts = ['A', 'B', 'C'].map(letter => ({ link_id: letter.repeat(64), name: `Account ${letter}`, email: `${letter}@example.com` }));
const customer = index => ({ id: index + 1, name: accounts[index].name, email: accounts[index].email, role: 'customer' });
const success = index => ({ data: { token: `token-${index}`, user: customer(index), expires_at: new Date(Date.now() + 86400000).toISOString() } });
const selectionError = (choices = accounts) => ({ response: { status: 409, data: { code: 'telegram_account_selection_required', accounts: choices } } });
const multiStatus = { valid: true, linked: true, requires_account_selection: true, accounts };
const clickContinue = () => fireEvent.click(screen.getByRole('button', { name: langData.EN.telegramContinueToShop }));
const clickAccount = index => fireEvent.click(screen.getByRole('button', { name: `${accounts[index].name} ${accounts[index].email}` }));

beforeEach(() => {
  vi.stubEnv('VITE_TELEGRAM_TECHNICAL_DETAILS', undefined);
  window.Telegram = { WebApp: { platform: 'tdesktop', initData: 'fresh-launch', colorScheme: 'dark', ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
afterEach(() => {
  cleanup(); clearTelegramSessionBinding(); clearTelegramCheckoutDraft();
  localStorage.clear(); sessionStorage.clear(); delete window.Telegram;
  delete axios.defaults.headers.common.Authorization;
  vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllEnvs();
});

async function setup({ status = multiStatus, login = () => Promise.reject(selectionError()), get = vi.fn().mockResolvedValue({ data: customer(1) }) } = {}) {
  const post = vi.fn((url, body) => {
    if (url.endsWith('/validate')) return Promise.resolve({ data: { valid: true } });
    if (url.endsWith('/link-status')) return Promise.resolve({ data: status });
    if (url.endsWith('/login')) return login(body);
    if (url === '/logout') return Promise.resolve({ status: 200 });
    throw new Error('Unexpected request');
  });
  axios.create.mockReturnValue({ post, get });
  const mount = () => render(<MemoryRouter initialEntries={['/telegram-app']}><Routes>
    <Route path='/telegram-app' element={<TelegramMiniApp />} />
    <Route path='/telegram-app/shop' element={<><p>Shop destination</p><TelegramLogoutButton /></>} />
  </Routes></MemoryRouter>);
  const view = mount();
  await screen.findByRole('button', { name: langData.EN.telegramContinueToShop });
  return { ...view, post, get, mount };
}

it('keeps one-account login selector-free with no chooser flash', async () => {
  const { post } = await setup({ status: { valid: true, linked: true, account: accounts[0], accounts: [accounts[0]], requires_account_selection: false }, login: () => Promise.resolve(success(0)), get: vi.fn().mockResolvedValue({ data: customer(0) }) });
  expect(screen.getByText(langData.EN.telegramWelcomeBack.replace('{name}', accounts[0].name))).toBeInTheDocument();
  clickContinue();
  await screen.findByText('Shop destination');
  expect(post).toHaveBeenCalledWith('/telegram-mini-app/login', { init_data: 'fresh-launch' });
  expect(screen.queryByText(langData.EN.telegramChooseAccount)).not.toBeInTheDocument();
  expect(getTelegramSessionUser()).toEqual(customer(0));
});

it('negotiates first, then installs only selected B through the existing /me and binding path', async () => {
  const { post, get } = await setup({ login: body => body.link_id ? Promise.resolve(success(1)) : Promise.reject(selectionError()) });
  expect(screen.getByText(langData.EN.telegramWelcomeBackNeutral)).toBeInTheDocument();
  expect(screen.getByText(langData.EN.telegramMultipleAccountsConnected)).toBeInTheDocument();
  expect(screen.queryByText(accounts[0].email)).not.toBeInTheDocument();
  expect(post.mock.calls.some(([url]) => url.endsWith('/login'))).toBe(false);
  clickContinue();
  await screen.findByRole('heading', { name: langData.EN.telegramChooseAccount });
  for (const account of accounts) {
    expect(screen.getByRole('button', { name: `${account.name} ${account.email}` })).toBeEnabled();
    expect(document.body.textContent).not.toContain(account.link_id);
  }
  expect(localStorage.getItem('token')).toBeNull();
  clickAccount(1);
  await screen.findByText('Shop destination');
  expect(post.mock.calls.filter(([url]) => url.endsWith('/login')).map(([, body]) => body)).toEqual([
    { init_data: 'fresh-launch' }, { init_data: 'fresh-launch', link_id: accounts[1].link_id },
  ]);
  expect(get).toHaveBeenCalledExactlyOnceWith('/me', { headers: { Authorization: 'Bearer token-1' } });
  expect(localStorage.getItem('token')).toBe('token-1');
  expect(JSON.parse(localStorage.getItem('user'))).toEqual(customer(1));
  expect(getTelegramSessionUser()).toEqual(customer(1));
  for (const store of [localStorage, sessionStorage]) for (let i = 0; i < store.length; i++) {
    expect(store.getItem(store.key(i))).not.toContain(accounts[1].link_id);
  }
  expect(window.location.href).not.toContain(accounts[1].link_id);
});

it('uses only login 409 accounts even if link-status advertises additional accounts', async () => {
  await setup({ login: () => Promise.reject(selectionError([accounts[0]])) });
  clickContinue();
  await screen.findByText(langData.EN.telegramChooseAccount);
  expect(screen.getByText(accounts[0].email)).toBeInTheDocument();
  expect(screen.queryByText(accounts[1].email)).not.toBeInTheDocument();
  expect(screen.queryByText(accounts[2].email)).not.toBeInTheDocument();
});

it('does not force a chooser for multiple linked but only one login-eligible account', async () => {
  const { post } = await setup({ login: () => Promise.resolve(success(0)), get: vi.fn().mockResolvedValue({ data: customer(0) }) });
  clickContinue();
  await screen.findByText('Shop destination');
  expect(screen.queryByText(langData.EN.telegramChooseAccount)).not.toBeInTheDocument();
  expect(post.mock.calls.filter(([url]) => url.endsWith('/login'))).toEqual([['/telegram-mini-app/login', { init_data: 'fresh-launch' }]]);
  expect(getTelegramSessionUser()).toEqual(customer(0));
});

it('serializes selection including duplicate A then B clicks and /me verification', async () => {
  let resolveLogin, resolveMe;
  const get = vi.fn(() => new Promise(resolve => { resolveMe = resolve; }));
  const { post } = await setup({ get, login: body => body.link_id ? new Promise(resolve => { resolveLogin = resolve; }) : Promise.reject(selectionError()) });
  clickContinue(); await screen.findByText(langData.EN.telegramChooseAccount);
  const a = screen.getByRole('button', { name: `${accounts[0].name} ${accounts[0].email}` });
  const b = screen.getByRole('button', { name: `${accounts[1].name} ${accounts[1].email}` });
  fireEvent.click(a); fireEvent.click(a); fireEvent.click(b);
  for (const button of within(screen.getByRole('region', { name: langData.EN.telegramChooseAccount })).getAllByRole('button')) expect(button).toBeDisabled();
  await act(async () => resolveLogin(success(0)));
  expect(b).toBeDisabled();
  await act(async () => resolveMe({ data: customer(0) }));
  expect(post.mock.calls.filter(([url]) => url.endsWith('/login'))).toHaveLength(2);
  expect(getTelegramSessionUser()).toEqual(customer(0));
});

it.each(['token', 'generation', 'launch', 'unmount'])('ignores a late selected-account response after %s changes', async mode => {
  let resolveLogin;
  const view = await setup({ login: body => body.link_id ? new Promise(resolve => { resolveLogin = resolve; }) : Promise.reject(selectionError()) });
  clickContinue(); await screen.findByText(langData.EN.telegramChooseAccount); clickAccount(0);
  if (mode === 'token') localStorage.setItem('token', 'newer-token');
  if (mode === 'generation') clearTelegramSessionBinding();
  if (mode === 'launch') window.Telegram.WebApp.initData = 'other-launch';
  if (mode === 'unmount') view.unmount();
  await act(async () => resolveLogin(success(0)));
  expect(localStorage.getItem('token')).toBe(mode === 'token' ? 'newer-token' : null);
  expect(view.get).not.toHaveBeenCalled();
  expect(screen.queryByText('Shop destination')).not.toBeInTheDocument();
});

it('Back and logged-out remount discard the chooser and renegotiate without a saved selector', async () => {
  const view = await setup();
  clickContinue(); await screen.findByText(langData.EN.telegramChooseAccount);
  fireEvent.click(screen.getByRole('button', { name: langData.EN.back }));
  expect(screen.queryByText(langData.EN.telegramChooseAccount)).not.toBeInTheDocument();
  clickContinue(); await screen.findByText(langData.EN.telegramChooseAccount);
  view.unmount(); view.mount();
  await screen.findByRole('button', { name: langData.EN.telegramContinueToShop });
  expect(screen.queryByText(langData.EN.telegramChooseAccount)).not.toBeInTheDocument();
  clickContinue(); await screen.findByText(langData.EN.telegramChooseAccount);
  expect(view.post.mock.calls.filter(([url]) => url.endsWith('/login')).map(([, body]) => body)).toEqual(Array(3).fill({ init_data: 'fresh-launch' }));
});

it.each([403, 422, 503, 429])('shows safe selection failure for %s without silently choosing another account', async status => {
  const { post } = await setup({ login: body => body.link_id ? Promise.reject({ response: { status, data: { message: 'secret details' } } }) : Promise.reject(selectionError()) });
  clickContinue(); await screen.findByText(langData.EN.telegramChooseAccount); clickAccount(1);
  expect(await screen.findByRole('alert')).toHaveTextContent(langData.EN.telegramLoginFailed);
  expect(screen.getByRole('button', { name: `${accounts[1].name} ${accounts[1].email}` })).toBeEnabled();
  expect(post.mock.calls.filter(([url]) => url.endsWith('/login'))).toHaveLength(2);
  expect(document.body.textContent).not.toContain('secret details');
  expect(localStorage.getItem('token')).toBeNull();
});

it('uses existing reopen guidance for stale initData on selection', async () => {
  await setup({ login: body => body.link_id ? Promise.reject({ response: { status: 401, data: { message: 'Telegram session could not be verified. Reopen the Mini App.' } } }) : Promise.reject(selectionError()) });
  clickContinue(); await screen.findByText(langData.EN.telegramChooseAccount); clickAccount(1);
  await screen.findByText(langData.EN.telegramReopenShop);
  expect(screen.queryByText(langData.EN.telegramChooseAccount)).not.toBeInTheDocument();
});

it.each([[], [{ ...accounts[0], link_id: 'invalid' }], [accounts[0], accounts[0]], [{ ...accounts[0], email: null }]].map(choices => [choices]))('rejects malformed chooser responses safely: %j', async choices => {
  await setup({ login: () => Promise.reject(selectionError(choices)) });
  clickContinue(); await screen.findByRole('alert');
  expect(screen.queryByText(langData.EN.telegramChooseAccount)).not.toBeInTheDocument();
  expect(localStorage.getItem('token')).toBeNull();
});

it('retains dark theme and translates neutral entry and chooser in EN/KH/CN without new requests', async () => {
  const { post } = await setup();
  for (const code of ['KH', 'CN', 'EN']) {
    changeLanguage(code);
    expect(screen.getByText(langData[code].telegramWelcomeBackNeutral)).toBeInTheDocument();
    expect(screen.getByText(langData[code].telegramMultipleAccountsConnected)).toBeInTheDocument();
  }
  clickContinue(); await screen.findByText(langData.EN.telegramChooseAccount);
  const calls = post.mock.calls.length;
  for (const code of ['EN', 'KH', 'CN']) {
    changeLanguage(code);
    for (const key of ['telegramChooseAccount', 'telegramChooseAccountHelp', 'back']) expect(screen.getByText(langData[code][key])).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('data-telegram-theme', 'dark');
    expect(document.body.textContent).not.toContain('undefined');
  }
  expect(post).toHaveBeenCalledTimes(calls);
});

it('keeps logout revocation and returns to neutral linked entry with new login negotiation', async () => {
  const { post } = await setup({ login: body => body.link_id ? Promise.resolve(success(1)) : Promise.reject(selectionError()) });
  clickContinue(); await screen.findByText(langData.EN.telegramChooseAccount); clickAccount(1);
  await screen.findByText('Shop destination');
  fireEvent.click(screen.getByRole('button', { name: langData.EN.logout }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: langData.EN.telegramSignOut }));
  await screen.findByText(langData.EN.telegramWelcomeBackNeutral);
  expect(localStorage.getItem('token')).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(post).toHaveBeenCalledWith('/logout', {}, { headers: { Authorization: 'Bearer token-1' } });
  clickContinue(); await screen.findByText(langData.EN.telegramChooseAccount);
  expect(post.mock.calls.filter(([url]) => url.endsWith('/login')).at(-1)[1]).toEqual({ init_data: 'fresh-launch' });
  expect(post.mock.calls.every(([url]) => ['/logout', '/telegram-mini-app/login', '/telegram-mini-app/link-status', '/telegram-mini-app/validate'].includes(url))).toBe(true);
});

it('prevents B from using A checkout draft preserved on session expiration', async () => {
  localStorage.setItem('token', 'expired-A');
  primeTelegramSessionBinding({ initData: 'fresh-launch', token: 'expired-A', user: customer(0), account: customer(0) });
  saveTelegramCheckoutDraft({ selectedAddressId: 19, deliveryNote: 'A private note', paymentMethod: 'ABA' });
  invalidateTelegramSessionIfCurrent('expired-A');
  expect(readTelegramCheckoutDraft()).toBeNull();
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toContain('A private note');
  await setup({ login: body => body.link_id ? Promise.resolve(success(1)) : Promise.reject(selectionError()) });
  clickContinue(); await screen.findByText(langData.EN.telegramChooseAccount); clickAccount(1);
  await screen.findByText('Shop destination');
  expect(readTelegramCheckoutDraft()).toMatchObject({ customerId: 2, selectedAddressId: null, deliveryNote: '', paymentMethod: 'KHQR' });
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
});

it('rejects a selected B response verified as A instead of installing the wrong account', async () => {
  await setup({ login: body => body.link_id ? Promise.resolve(success(0)) : Promise.reject(selectionError()), get: vi.fn().mockResolvedValue({ data: customer(0) }) });
  clickContinue(); await screen.findByText(langData.EN.telegramChooseAccount); clickAccount(1);
  await screen.findByRole('alert');
  expect(localStorage.getItem('token')).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(screen.queryByText('Shop destination')).not.toBeInTheDocument();
});

it('does not let late A /me overwrite a newer B session', async () => {
  let resolveMe;
  const get = vi.fn(() => new Promise(resolve => { resolveMe = resolve; }));
  await setup({ get, login: body => body.link_id ? Promise.resolve(success(0)) : Promise.reject(selectionError()) });
  clickContinue(); await screen.findByText(langData.EN.telegramChooseAccount); clickAccount(0);
  await act(async () => {});
  expect(get).toHaveBeenCalledOnce();
  localStorage.setItem('token', 'newer-B');
  localStorage.setItem('user', JSON.stringify(customer(1)));
  primeTelegramSessionBinding({ initData: 'fresh-launch', token: 'newer-B', user: customer(1), account: customer(1) });
  await act(async () => resolveMe({ data: customer(0) }));
  expect(localStorage.getItem('token')).toBe('newer-B');
  expect(JSON.parse(localStorage.getItem('user'))).toEqual(customer(1));
  expect(getTelegramSessionUser()).toEqual(customer(1));
  expect(screen.queryByText('Shop destination')).not.toBeInTheDocument();
});
