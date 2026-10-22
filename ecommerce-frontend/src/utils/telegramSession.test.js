// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import axios from 'axios';
import { clearTelegramSessionBinding, verifyTelegramSession, invalidateTelegramSessionIfCurrent, getTelegramSessionUser, getTelegramSessionGeneration } from './telegramSession';
afterEach(() => { clearTelegramSessionBinding(); localStorage.clear(); sessionStorage.clear(); delete window.Telegram; delete axios.defaults.headers.common.Authorization; vi.restoreAllMocks(); });
function setup() {
  window.Telegram = { WebApp: { initData: 'signed-launch', platform: 'ios' } };
  localStorage.setItem('token', 'existing');
  return { post: vi.fn().mockResolvedValue({ data: { restored: true, user: { role: 'customer', email: 'a@test.com' } } }), get: vi.fn().mockResolvedValue({ data: { role: 'customer', email: 'a@test.com' } }) };
}
it('bootstraps once and reuses even when old launch would be rejected', async () => {
  const api = setup();
  await Promise.all([verifyTelegramSession(api), verifyTelegramSession(api)]);
  api.post.mockRejectedValue(new Error('stale'));
  expect(await verifyTelegramSession(api)).toBe('existing');
  expect(api.post).toHaveBeenCalledTimes(1); expect(api.get).not.toHaveBeenCalled();
  expect(localStorage.length).toBe(2); expect(sessionStorage.length).toBe(0);
});
it.each(['launch', 'token', 'clear'])('fresh bootstrap after %s changes', async mode => {
  const api = setup(); await verifyTelegramSession(api);
  if (mode === 'launch') window.Telegram.WebApp.initData = 'new-launch';
  if (mode === 'token') localStorage.setItem('token', 'new-token');
  if (mode === 'clear') clearTelegramSessionBinding();
  await verifyTelegramSession(api); expect(api.post).toHaveBeenCalledTimes(2);
});
it.each(['401', 'mismatch'])('clears invalid auth for %s', async mode => {
  const api = setup(); localStorage.setItem('user', 'old'); axios.defaults.headers.common.Authorization = 'Bearer existing';
  if (mode === '401') api.post.mockRejectedValue({ response: { status: 401 } });
  else api.post.mockRejectedValue({ response: { status: 403 } });
  await expect(verifyTelegramSession(api)).rejects.toThrow();
  expect(localStorage.getItem('token')).toBeNull(); expect(localStorage.getItem('user')).toBeNull();
  expect(axios.defaults.headers.common.Authorization).toBeUndefined();
});
it('retains stored auth on temporary failure without login', async () => {
  const api = setup(); api.post.mockRejectedValue(new Error('offline'));
  await expect(verifyTelegramSession(api)).rejects.toThrow(); expect(localStorage.getItem('token')).toBe('existing');
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(['/telegram-mini-app/restore-session']);
});

it('invalidates only current auth, not preferences or data, and notifies observers once', async () => {
  const api = setup(); await verifyTelegramSession(api);
  localStorage.setItem('lang', 'KH'); localStorage.setItem('bbs.theme', 'dark');
  localStorage.setItem('cart', 'guest cart');
  sessionStorage.setItem('bbs.telegramCheckoutDraft', 'customer draft');
  const events = vi.spyOn(window, 'dispatchEvent');
  const revision = getTelegramSessionGeneration();
  expect(invalidateTelegramSessionIfCurrent('existing')).toBe(true);
  expect(localStorage.getItem('token')).toBeNull(); expect(localStorage.getItem('user')).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(getTelegramSessionGeneration()).toBe(revision + 1);
  expect(axios.defaults.headers.common.Authorization).toBeUndefined();
  expect(localStorage.getItem('lang')).toBe('KH'); expect(localStorage.getItem('bbs.theme')).toBe('dark');
  expect(localStorage.getItem('cart')).toBe('guest cart');
  expect(sessionStorage.getItem('bbs.telegramCheckoutDraft')).toBe('customer draft');
  expect(events.mock.calls.map(([event]) => event.type)).toEqual(['userChanged', 'cartUpdated']);
  expect(invalidateTelegramSessionIfCurrent('existing')).toBe(false);
  expect(events).toHaveBeenCalledTimes(2);
  expect(api.post).toHaveBeenCalledTimes(1); expect(api.get).not.toHaveBeenCalled();
});

it('does not clear a different Axios Authorization header', async () => {
  const api = setup(); await verifyTelegramSession(api);
  axios.defaults.headers.common.Authorization = 'Bearer different-token';
  expect(invalidateTelegramSessionIfCurrent('existing')).toBe(true);
  expect(axios.defaults.headers.common.Authorization).toBe('Bearer different-token');
});

it.each(['old-token', null, undefined, ''])('ignores invalidation for noncurrent captured token %j', async token => {
  const api = setup(); await verifyTelegramSession(api);
  const user = getTelegramSessionUser(); const generation = getTelegramSessionGeneration();
  const events = vi.spyOn(window, 'dispatchEvent');
  expect(invalidateTelegramSessionIfCurrent(token)).toBe(false);
  expect(localStorage.getItem('token')).toBe('existing');
  expect(JSON.parse(localStorage.getItem('user'))).toEqual(user);
  expect(getTelegramSessionUser()).toEqual(user); expect(getTelegramSessionGeneration()).toBe(generation);
  expect(axios.defaults.headers.common.Authorization).toBe('Bearer existing');
  expect(events).not.toHaveBeenCalled();
});

it('cannot let a late bootstrap rejection clear a newer verified session', async () => {
  const api = setup(); let rejectOld;
  api.post.mockImplementationOnce(() => new Promise((_, reject) => { rejectOld = reject; }));
  const old = verifyTelegramSession(api).catch(error => error);
  localStorage.setItem('token', 'new-token');
  await verifyTelegramSession(api);
  rejectOld({ response: { status: 401 } }); await old;
  expect(localStorage.getItem('token')).toBe('new-token');
  expect(getTelegramSessionUser()?.email).toBe('a@test.com');
  expect(axios.defaults.headers.common.Authorization).toBe('Bearer new-token');
});

it.each([500, 502, 503, 'timeout', 'offline'])('preserves auth on bootstrap %s', async status => {
  const api = setup(); localStorage.setItem('user', 'stored');
  axios.defaults.headers.common.Authorization = 'Bearer existing';
  api.post.mockRejectedValue(typeof status === 'number' ? { response: { status } } : new Error(status));
  await expect(verifyTelegramSession(api)).rejects.toBeDefined();
  expect(localStorage.getItem('token')).toBe('existing'); expect(localStorage.getItem('user')).toBe('stored');
  expect(axios.defaults.headers.common.Authorization).toBe('Bearer existing');
});
