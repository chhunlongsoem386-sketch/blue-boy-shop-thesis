import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import { logout } from '../src/utils/logout.js';
import langData from '../src/lang.js';

function setup() {
  const values = new Map([['token', 'test-only-credential'], ['user', '{}'], ['lang', 'KH'], ['cart', '[]']]);
  const events = [];
  globalThis.localStorage = { getItem: key => values.get(key) ?? null, removeItem: key => values.delete(key) };
  globalThis.window = { dispatchEvent: event => events.push(event.type) };
  axios.defaults.headers.common.Authorization = 'Bearer test-only-credential';
  return { values, events };
}

function checkCleanup(values, events) {
  assert.equal(values.has('token'), false);
  assert.equal(values.has('user'), false);
  assert.equal(values.get('lang'), 'KH');
  assert.equal(values.get('cart'), '[]');
  assert.equal(axios.defaults.headers.common.Authorization, undefined);
  assert.deepEqual(events, ['userChanged']);
}

test('revokes before cleanup, deduplicates requests, and allows later logout', async () => {
  const { values, events } = setup();
  let finish;
  let requests = 0;
  axios.defaults.adapter = config => {
    requests++;
    assert.equal(config.url, '/logout');
    assert.equal(config.method, 'post');
    assert.ok(config.headers.get('Authorization')?.startsWith('Bearer '));
    assert.equal(config.timeout, 8000);
    return new Promise(resolve => { finish = () => resolve({ status: 200, data: {}, headers: {}, config }); });
  };
  const first = logout();
  const second = logout();
  assert.equal(first, second);
  assert.equal(values.has('token'), true);
  assert.deepEqual(events, []);
  finish();
  assert.deepEqual(await first, { revoked: true });
  assert.equal(requests, 1);
  checkCleanup(values, events);
  setup();
  const next = logout();
  finish();
  await next;
  assert.equal(requests, 2);
});

for (const [failure, status, revoked] of [['network', undefined, false], ['timeout', undefined, false], ['server', 500, false], ['already unauthorized', 401, true]]) {
  test(`${failure}: still clears local session without leaking raw error`, async () => {
    const { values, events } = setup();
    axios.defaults.adapter = async () => { throw { response: status ? { status } : undefined, message: 'Private request detail' }; };
    assert.deepEqual(await logout(), { revoked });
    checkCleanup(values, events);
  });
}

test('missing token clears stale local user without API request', async () => {
  const { values, events } = setup();
  values.delete('token');
  axios.defaults.adapter = () => { throw new Error('Unexpected API request'); };
  assert.deepEqual(await logout(), { revoked: true });
  checkCleanup(values, events);
});

test('local-only logout warning exists in EN/KH/CN', () => {
  for (const lang of ['EN', 'KH', 'CN']) assert.ok(langData[lang].logoutLocalOnly);
  assert.notEqual(langData.KH.logoutLocalOnly, langData.EN.logoutLocalOnly);
  assert.notEqual(langData.CN.logoutLocalOnly, langData.EN.logoutLocalOnly);
});
