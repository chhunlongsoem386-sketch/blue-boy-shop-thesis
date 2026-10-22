// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import axios from 'axios';
import { accountSwitchSession } from './telegramAccountSwitch';
import { canNavigateAfterDisconnect, disconnectTelegramAccount, readLinkedAccounts } from './telegramAccountDisconnect';
import { clearTelegramSessionBinding, getTelegramSessionGeneration, getTelegramSessionUser, isTelegramSessionChanging, primeTelegramSessionBinding, trackTelegramMutation } from './telegramSession';
import { clearTelegramCheckoutDraft, readTelegramCheckoutDraft, saveTelegramCheckoutDraft, TELEGRAM_CHECKOUT_DRAFT_KEY } from './telegramCheckoutDraft';
import { clearTelegramGooglePending, readTelegramGooglePending, saveTelegramGooglePending } from './telegramGoogleLink';
vi.mock('axios', () => ({ default: { defaults: { baseURL: '/api', headers: { common: {} } }, create: vi.fn() } }));
const a = { link_id: 'A'.repeat(64), name: 'Account A', email: 'a@example.com', is_current: true };
const b = { link_id: 'B'.repeat(64), name: 'Account B', email: 'b@example.com', is_current: false };
const user = { id: 1, name: a.name, email: a.email, role: 'customer' };
const deferred = () => { let resolve, reject; const promise = new Promise((r,j) => { resolve=r; reject=j; }); return { promise, resolve, reject }; };
const ok = current => ({ data: { disconnected: true, current_account_disconnected: current } });
function prime(token = 'A-token', profile = user) {
  localStorage.setItem('token', token); localStorage.setItem('user', JSON.stringify(profile));
  axios.defaults.headers.common.Authorization = `Bearer ${token}`;
  primeTelegramSessionBinding({ initData: 'launch', token, account: profile, user: profile });
}
beforeEach(() => {
  window.Telegram = { WebApp: { initData: 'launch', platform: 'tdesktop' } };
  prime(); saveTelegramCheckoutDraft({ selectedAddressId: 7, deliveryNote: 'A note', paymentMethod: 'ABA' });
});
afterEach(() => {
  clearTelegramSessionBinding(); clearTelegramCheckoutDraft(); clearTelegramGooglePending();
  localStorage.clear(); sessionStorage.clear(); delete window.Telegram; delete axios.defaults.headers.common.Authorization;
  vi.restoreAllMocks(); vi.unstubAllEnvs();
});
it('posts only signed data and opaque selector, preserves all A session/draft state for B', async () => {
  const before = { session: accountSwitchSession(), user: localStorage.getItem('user'), draft: sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY) };
  const api = { post: vi.fn().mockResolvedValue(ok(false)) };
  expect(await disconnectTelegramAccount(api, before.session, b)).toEqual({ kind: 'disconnected' });
  expect(api.post).toHaveBeenCalledExactlyOnceWith('/telegram-mini-app/disconnect-account', { init_data: 'launch', link_id: b.link_id }, { headers: { Authorization: 'Bearer A-token' } });
  expect(accountSwitchSession()).toEqual(before.session); expect(getTelegramSessionUser()).toEqual(user);
  expect(localStorage.getItem('user')).toBe(before.user); expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBe(before.draft);
  expect(readTelegramCheckoutDraft().selectedAddressId).toBe(7); expect(axios.defaults.headers.common.Authorization).toBe('Bearer A-token');
});
it('current disconnect blocks actions then clears transport, binding, draft and generation without a login/logout request', async () => {
  localStorage.setItem('lang','KH'); const wait = deferred(); const api = { post: vi.fn(() => wait.promise) };
  const generation = getTelegramSessionGeneration();
  const running = disconnectTelegramAccount(api, accountSwitchSession(), a);
  expect(isTelegramSessionChanging()).toBe(true); expect(getTelegramSessionUser()).toBeNull();
  await expect(trackTelegramMutation(() => Promise.resolve())).rejects.toThrow();
  wait.resolve(ok(true)); const result = await running;
  expect(canNavigateAfterDisconnect(result)).toBe(true); expect(getTelegramSessionGeneration()).toBeGreaterThan(generation);
  expect(localStorage.getItem('token')).toBeNull(); expect(localStorage.getItem('user')).toBeNull();
  expect(axios.defaults.headers.common.Authorization).toBeUndefined(); expect(getTelegramSessionUser()).toBeNull();
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull(); expect(isTelegramSessionChanging()).toBe(false);
  expect(localStorage.getItem('lang')).toBe('KH'); expect(api.post).toHaveBeenCalledOnce();
  prime(); expect(readTelegramCheckoutDraft().selectedAddressId).toBeNull();
});
it('clears the checkout memory fallback even when storage is blocked', async () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('blocked'); });
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function(key) { if (this === sessionStorage) throw Error('blocked'); return key === 'token' ? 'A-token' : null; });
  saveTelegramCheckoutDraft({ selectedAddressId: 99 });
  vi.restoreAllMocks();
  await disconnectTelegramAccount({ post: vi.fn().mockResolvedValue(ok(true)) }, accountSwitchSession(), a);
  prime(); expect(readTelegramCheckoutDraft().selectedAddressId).toBeNull();
});
it.each([a,b])('stale launch rejection preserves the current session for $name', async target => {
  const api = { post: vi.fn().mockRejectedValue({ response: { status:401, data:{code:'telegram_session_unverified'} } }) };
  expect(await disconnectTelegramAccount(api, accountSwitchSession(), target)).toEqual({kind:'rejected',message:'telegramManageReopen'});
  expect(getTelegramSessionUser()).toEqual(user); expect(readTelegramCheckoutDraft().selectedAddressId).toBe(7);
});
it.each([[404,'telegram_account_not_found'],[422,'telegram_account_request_invalid'],[403,'telegram_account_mismatch'],[403,'telegram_session_unavailable'],[429,undefined]])('definite rejection %s preserves session and never repeats', async (status,code) => {
  const api = { post: vi.fn().mockRejectedValue({response:{status,data:{code}}}) };
  expect((await disconnectTelegramAccount(api,accountSwitchSession(),a)).kind).toBe('rejected');
  expect(getTelegramSessionUser()).toEqual(user); expect(readTelegramCheckoutDraft().selectedAddressId).toBe(7); expect(api.post).toHaveBeenCalledOnce();
});
it.each(['network','timeout','server','malformed'])('non-current uncertain %s retains A, no retry', async mode => {
  const post = mode === 'malformed' ? vi.fn().mockResolvedValue({data:{}}) : vi.fn().mockRejectedValue(mode === 'server' ? {response:{status:503}} : Error(mode));
  expect(await disconnectTelegramAccount({post},accountSwitchSession(),b)).toEqual({kind:'uncertain'});
  expect(getTelegramSessionUser()).toEqual(user); expect(readTelegramCheckoutDraft().selectedAddressId).toBe(7); expect(post).toHaveBeenCalledOnce();
});
it.each(['network','timeout','server','malformed'])('current uncertain %s fails closed, no retry', async mode => {
  const post = mode === 'malformed' ? vi.fn().mockResolvedValue({data:{}}) : vi.fn().mockRejectedValue(mode === 'server' ? {response:{status:503}} : Error(mode));
  expect(canNavigateAfterDisconnect(await disconnectTelegramAccount({post},accountSwitchSession(),a))).toBe(true);
  expect(localStorage.getItem('token')).toBeNull(); expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull(); expect(post).toHaveBeenCalledOnce();
});
it('real bearer 401 is distinct from stale launch and invalidates A even for B', async () => {
  const result = await disconnectTelegramAccount({post:vi.fn().mockRejectedValue({response:{status:401}})},accountSwitchSession(),b);
  expect(canNavigateAfterDisconnect(result)).toBe(true); expect(localStorage.getItem('token')).toBeNull();
});
it.each(['success','network'])('late current %s cannot clear newer token, generation or draft', async mode => {
  const wait=deferred(); const running=disconnectTelegramAccount({post:()=>wait.promise},accountSwitchSession(),a);
  clearTelegramSessionBinding(); prime('newer', {...user,id:2,email:b.email});
  sessionStorage.setItem(TELEGRAM_CHECKOUT_DRAFT_KEY,'newer draft');
  if(mode==='success') wait.resolve(ok(true)); else wait.reject(Error('offline'));
  expect(await running).toEqual({kind:'stale'});
  expect(localStorage.getItem('token')).toBe('newer'); expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBe('newer draft');
});
it('same token with a newer session generation is protected, including delayed recovery navigation', async () => {
  const wait=deferred(); const running=disconnectTelegramAccount({post:()=>wait.promise},accountSwitchSession(),a);
  clearTelegramSessionBinding(); prime(); wait.resolve(ok(true)); expect(await running).toEqual({kind:'stale'});
  const result=await disconnectTelegramAccount({post:vi.fn().mockResolvedValue(ok(true))},accountSwitchSession(),a);
  prime('newer'); expect(canNavigateAfterDisconnect(result)).toBe(false);
});
it('serializes duplicate disconnect and blocks while a cart mutation is unresolved', async () => {
  const held=deferred(); const mutation=trackTelegramMutation(()=>held.promise); const api={post:vi.fn().mockResolvedValue(ok(false))};
  expect((await disconnectTelegramAccount(api,accountSwitchSession(),b)).message).toBe('telegramManageBusy'); expect(api.post).not.toHaveBeenCalled();
  held.resolve(); await mutation;
  const wait=deferred(); api.post.mockImplementation(()=>wait.promise); const session=accountSwitchSession();
  const first=disconnectTelegramAccount(api,session,b);
  expect((await disconnectTelegramAccount(api,session,b)).message).toBe('telegramManageBusy');
  wait.resolve(ok(false)); await first; expect(api.post).toHaveBeenCalledOnce();
});
function googlePending(char='a') {
  vi.stubEnv('VITE_TELEGRAM_GOOGLE_LINK_ORIGIN','https://api.example.test');
  return saveTelegramGooglePending({challenge_id:char.repeat(64),challenge_secret:'c'.repeat(64),expires_in:300,browser_start_url:`https://api.example.test/auth/google/telegram/${char.repeat(64)}`}).intent;
}
it.each(['failed','google_completed','pending'])('reconciles Google %s without discarding another account proof', async status => {
  const intent=googlePending(); const api={post:vi.fn((url)=>Promise.resolve(url.endsWith('/status')?{data:{status}}:ok(false)))};
  await disconnectTelegramAccount(api,accountSwitchSession(),b); await Promise.resolve();
  expect(readTelegramGooglePending().kind).toBe(status==='failed'?'none':'pending');
  expect(api.post).toHaveBeenCalledWith('/telegram-mini-app/google-link/status',{init_data:'launch',challenge_id:intent.challenge_id,challenge_secret:intent.challenge_secret});
});
it('late Google reconciliation cannot clear a newer pending context', async () => {
  googlePending(); const wait=deferred(); const api={post:vi.fn(url=>url.endsWith('/status')?wait.promise:Promise.resolve(ok(false)))};
  await disconnectTelegramAccount(api,accountSwitchSession(),b); const newer=googlePending('b');
  wait.resolve({data:{status:'failed'}}); await Promise.resolve(); await Promise.resolve();
  expect(readTelegramGooglePending().intent.challenge_id).toBe(newer.challenge_id);
});
it('validates the shared safe wire shape without eligibility filtering or selector persistence', async () => {
  const c={...b,link_id:'C'.repeat(64),email:'c@example.com'};
  expect(readLinkedAccounts({current_account:a,accounts:[a,b,c]}).accounts).toHaveLength(3);
  expect(()=>readLinkedAccounts({current_account:a,accounts:[b]})).toThrow();
  await disconnectTelegramAccount({post:vi.fn().mockResolvedValue(ok(false))},accountSwitchSession(),b);
  for(const store of [localStorage,sessionStorage]) for(let i=0;i<store.length;i++) expect(store.getItem(store.key(i))).not.toContain(b.link_id);
});
