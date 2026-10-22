import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import { startGoogle, getGoogleAttempt, clearGoogleAttempt, customerRedirect, finishGoogleLogin } from '../src/utils/googleAuth.js';
import langData from '../src/lang.js';
function storage() {
  const entries = new Map();
  return { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value), removeItem: key => entries.delete(key) };
}
function setup() {
  globalThis.sessionStorage = storage();
  globalThis.localStorage = storage();
  const state = { destination: '', events: [] };
  globalThis.window = { location: { origin: 'https://shop.example.test', assign: url => { state.destination = url; } }, dispatchEvent: event => state.events.push(event.type) };
  axios.defaults.baseURL = '/api';
  axios.defaults.adapter = async config => ({ status: 200, data: { redirect_url: 'https://api.example.test/auth/google/redirect' }, headers: {}, config });
  return state;
}
test('redirect sends only a digest and stores a temporary browser proof', async () => {
  const state = setup();
  await startGoogle('/cart');
  const pending = getGoogleAttempt();
  const target = new URL(state.destination);
  assert.equal(target.origin, 'https://api.example.test');
  assert.equal(target.pathname, '/auth/google/redirect');
  assert.deepEqual([...target.searchParams.keys()], ['challenge']);
  assert.notEqual(target.searchParams.get('challenge'), pending.verifier);
  assert.match(pending.verifier, /^[a-f0-9]{64}$/);
  assert.equal(pending.redirectTo, '/cart');
  assert.equal(localStorage.getItem('token'), null);
  clearGoogleAttempt();
  assert.equal(getGoogleAttempt(), null);
});
test('safe customer redirects reject external and privileged destinations', () => {
  for (const path of ['https://attacker.test', '//attacker.test', '/\\attacker.test', '/dashboard', '/admin/users', '/login', null]) assert.equal(customerRedirect(path), null);
  assert.equal(customerRedirect('/cart?from=shop'), '/cart?from=shop');
});
test('customer completion preserves authentication, guest cart merge and events', async () => {
  const state = setup();
  localStorage.setItem('cart', JSON.stringify([{ id: 12, quantity: 2 }]));
  let calls = 0;
  axios.defaults.adapter = async config => {
    calls++;
    assert.equal(config.url, '/cart/merge');
    const payload = JSON.parse(config.data);
    assert.equal(payload.items[0].id, 12);
    assert.equal(payload.items[0].quantity, 2);
    return { status: 200, data: {}, headers: {}, config };
  };
  assert.equal(await finishGoogleLogin({ token: 'test-token', user: { id: 1, role: 'customer' } }, null), '/cart');
  assert.equal(calls, 1);
  assert.equal(localStorage.getItem('cart'), null);
  assert.equal(JSON.parse(localStorage.getItem('user')).role, 'customer');
  assert.deepEqual(state.events, ['userChanged']);
});
test('failed cart merge retains guest cart without blocking customer login', async () => {
  setup();
  localStorage.setItem('cart', JSON.stringify([{ id: 12, quantity: 2 }]));
  axios.defaults.adapter = async () => { throw new Error('Test failure'); };
  assert.equal(await finishGoogleLogin({ token: 'test-token', user: { role: 'customer' } }, '/home'), '/home');
  assert.notEqual(localStorage.getItem('cart'), null);
});
test('privileged completion cannot overwrite local authentication', async () => {
  setup();
  for (const role of ['admin', 'staff', 'user']) await assert.rejects(finishGoogleLogin({ token: 'test-token', user: { role } }));
  assert.equal(localStorage.getItem('token'), null);
});
test('Google messages are available in EN/KH/CN', () => {
  const keys = Object.keys(langData.EN).filter(key => key.startsWith('google'));
  assert.equal(keys.length, 21);
  for (const lang of ['EN', 'KH', 'CN']) for (const key of keys) assert.equal(typeof langData[lang][key], 'string');
});
