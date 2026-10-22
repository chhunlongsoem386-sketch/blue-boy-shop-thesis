// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import axios from 'axios';
import { accountSwitchSession, readSwitchAccounts, switchTelegramAccount } from './telegramAccountSwitch';
import { clearTelegramSessionBinding, primeTelegramSessionBinding, getTelegramSessionUser, verifyTelegramSession, isTelegramSessionChanging, trackTelegramMutation } from './telegramSession';
import { clearTelegramCheckoutDraft, readTelegramCheckoutDraft, saveTelegramCheckoutDraft, TELEGRAM_CHECKOUT_DRAFT_KEY } from './telegramCheckoutDraft';
import { logoutTelegramSession } from './telegramLogout';

vi.mock('axios', () => ({ default: { defaults: { baseURL: '/api', headers: { common: {} } }, create: vi.fn() } }));
const a = { link_id: 'A'.repeat(64), name: 'Account A', email: 'a@example.com' };
const b = { link_id: 'B'.repeat(64), name: 'Account B', email: 'b@example.com' };
const userA = { id: 1, name: a.name, email: a.email, role: 'customer' };
const userB = { id: 2, name: b.name, email: b.email, role: 'customer' };
const success = () => ({ data: { switched: true, token: 'switch-B', expires_at: new Date(Date.now() + 86400000).toISOString(), user: userB, account: b } });
const deferred = () => { let resolve, reject; const promise = new Promise((r, j) => { resolve = r; reject = j; }); return { promise, resolve, reject }; };
beforeEach(() => {
  window.Telegram = { WebApp: { initData: 'launch', platform: 'tdesktop' } };
  localStorage.setItem('token', 'switch-A'); localStorage.setItem('user', JSON.stringify(userA));
  localStorage.setItem('lang', 'KH'); localStorage.setItem('bbs.theme', 'dark');
  axios.defaults.headers.common.Authorization = 'Bearer switch-A';
  primeTelegramSessionBinding({ initData: 'launch', token: 'switch-A', user: userA, account: a });
  saveTelegramCheckoutDraft({ selectedAddressId: 7, deliveryNote: 'A note', paymentMethod: 'ABA' });
});
afterEach(() => {
  clearTelegramSessionBinding(); clearTelegramCheckoutDraft(); localStorage.clear(); sessionStorage.clear();
  delete window.Telegram; delete axios.defaults.headers.common.Authorization; vi.restoreAllMocks(); vi.clearAllMocks();
});

it('replaces A only after confirmation, blocks binding until /me verifies B, clears draft and preserves preferences', async () => {
  const post = deferred(), me = deferred();
  const api = { post: vi.fn(() => post.promise), get: vi.fn(() => me.promise) };
  const running = switchTelegramAccount(api, accountSwitchSession(), a, b);
  expect(isTelegramSessionChanging()).toBe(true);
  expect(getTelegramSessionUser()).toBeNull();
  await expect(verifyTelegramSession(api)).rejects.toThrow();
  expect(localStorage.getItem('token')).toBe('switch-A');
  expect(api.post).toHaveBeenCalledExactlyOnceWith('/telegram-mini-app/switch-account', { init_data: 'launch', link_id: b.link_id }, { headers: { Authorization: 'Bearer switch-A' } });
  post.resolve(success()); await new Promise(resolve => setTimeout(resolve, 0));
  expect(localStorage.getItem('token')).toBe('switch-B');
  expect(axios.defaults.headers.common.Authorization).toBe('Bearer switch-B');
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(api.get).toHaveBeenCalledExactlyOnceWith('/me', { headers: { Authorization: 'Bearer switch-B' } });
  me.resolve({ data: userB }); expect(await running).toEqual({ kind: 'switched' });
  expect(getTelegramSessionUser()).toEqual(userB);
  expect(readTelegramCheckoutDraft()).toMatchObject({ customerId: 2, selectedAddressId: null, deliveryNote: '' });
  expect(localStorage.getItem('lang')).toBe('KH'); expect(localStorage.getItem('bbs.theme')).toBe('dark');
  expect(isTelegramSessionChanging()).toBe(false);
});

it('same-account no-op preserves token, user and draft and never calls /me', async () => {
  const api = { post: vi.fn().mockResolvedValue({ data: { switched: false, account: a } }), get: vi.fn() };
  expect(await switchTelegramAccount(api, accountSwitchSession(), a, b)).toEqual({ kind: 'noop' });
  expect(localStorage.getItem('token')).toBe('switch-A'); expect(getTelegramSessionUser()).toEqual(userA);
  expect(readTelegramCheckoutDraft().selectedAddressId).toBe(7); expect(api.get).not.toHaveBeenCalled();
});

it.each([[403, 'telegram_account_selection_invalid'], [401, 'telegram_session_unverified'], [422, 'telegram_account_request_invalid'], [429, undefined]])('definite rejection %s preserves A and never retries', async (status, code) => {
  const api = { post: vi.fn().mockRejectedValue({ response: { status, data: { code } } }) };
  expect((await switchTelegramAccount(api, accountSwitchSession(), a, b)).kind).toBe('rejected');
  expect(getTelegramSessionUser()).toEqual(userA); expect(readTelegramCheckoutDraft().selectedAddressId).toBe(7);
  expect(api.post).toHaveBeenCalledOnce();
});

it.each(['network', 'timeout', 'server', 'malformed', 'wrong-account'])('fails closed for uncertain %s without retry or reuse of A', async mode => {
  const post = mode === 'malformed' ? vi.fn().mockResolvedValue({ data: {} }) : mode === 'wrong-account' ? vi.fn().mockResolvedValue({ data: { ...success().data, account: a } })
    : vi.fn().mockRejectedValue(mode === 'server' ? { response: { status: 503 } } : new Error(mode));
  expect(await switchTelegramAccount({ post }, accountSwitchSession(), a, b)).toEqual({ kind: 'recover' });
  expect(localStorage.getItem('token')).toBeNull(); expect(localStorage.getItem('user')).toBeNull();
  expect(getTelegramSessionUser()).toBeNull(); expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
  expect(axios.defaults.headers.common.Authorization).toBeUndefined(); expect(post).toHaveBeenCalledOnce();
});

it.each(['401', 'network', 'mismatch'])('never restores A after B /me %s', async mode => {
  const get = mode === 'mismatch' ? vi.fn().mockResolvedValue({ data: userA }) : vi.fn().mockRejectedValue(mode === '401' ? { response: { status: 401 } } : new Error('offline'));
  const api = { post: vi.fn().mockResolvedValue(success()), get };
  expect(await switchTelegramAccount(api, accountSwitchSession(), a, b)).toEqual({ kind: 'recover' });
  expect(localStorage.getItem('token')).toBeNull(); expect(getTelegramSessionUser()).toBeNull();
  expect(api.post).toHaveBeenCalledOnce(); expect(get).toHaveBeenCalledOnce();
});

it('serializes switches and refuses switching during an unresolved customer mutation', async () => {
  const request = deferred(); const mutation = trackTelegramMutation(() => request.promise);
  const api = { post: vi.fn().mockResolvedValue(success()), get: vi.fn().mockResolvedValue({ data: userB }) };
  expect(await switchTelegramAccount(api, accountSwitchSession(), a, b)).toMatchObject({ kind: 'rejected', message: 'telegramSwitchBusy' });
  expect(api.post).not.toHaveBeenCalled(); request.resolve({}); await mutation;
  const sent = deferred(); api.post.mockImplementation(() => sent.promise);
  const session = accountSwitchSession(); const first = switchTelegramAccount(api, session, a, b);
  expect((await switchTelegramAccount(api, session, a, b)).kind).toBe('rejected');
  await expect(trackTelegramMutation(() => { throw Error('must not send'); })).rejects.toThrow('Please sign in');
  sent.resolve(success()); await first; expect(api.post).toHaveBeenCalledOnce();
});

it('a late A switch result cannot replace newer credentials or clear their draft', async () => {
  const pending = deferred(); const api = { post: vi.fn(() => pending.promise), get: vi.fn() };
  const running = switchTelegramAccount(api, accountSwitchSession(), a, b);
  clearTelegramSessionBinding(); localStorage.setItem('token', 'newer'); localStorage.setItem('user', 'newer user');
  pending.resolve(success()); expect(await running).toEqual({ kind: 'stale' });
  expect(localStorage.getItem('token')).toBe('newer'); expect(localStorage.getItem('user')).toBe('newer user'); expect(api.get).not.toHaveBeenCalled();
});

it('logout after switching uses B and reload restoration restores B, without selectors persisted', async () => {
  const api = { post: vi.fn().mockResolvedValue(success()), get: vi.fn().mockResolvedValue({ data: userB }) };
  await switchTelegramAccount(api, accountSwitchSession(), a, b);
  clearTelegramSessionBinding();
  const restore = { post: vi.fn().mockResolvedValue({ data: { restored: true, user: userB } }) };
  expect(await verifyTelegramSession(restore)).toBe('switch-B'); expect(getTelegramSessionUser()).toEqual(userB);
  expect(restore.post).toHaveBeenCalledWith('/telegram-mini-app/restore-session', { init_data: 'launch' }, { headers: { Authorization: 'Bearer switch-B' } });
  for (const store of [localStorage, sessionStorage]) for (let i = 0; i < store.length; i++) expect(store.getItem(store.key(i))).not.toContain(b.link_id);
  const logout = vi.fn().mockResolvedValue({ status: 200 }); axios.create.mockReturnValue({ post: logout });
  expect((await logoutTelegramSession()).cleared).toBe(true);
  expect(logout).toHaveBeenCalledWith('/logout', {}, { headers: { Authorization: 'Bearer switch-B' } });
});

it('uses backend current_account and rejects misleading current flags', () => {
  const data = { current_account: a, accounts: [{ ...b, is_current: false }, { ...a, is_current: true }] };
  expect(readSwitchAccounts(data).current_account).toEqual(a);
  expect(() => readSwitchAccounts({ ...data, accounts: [{ ...b, is_current: true }] })).toThrow();
});
