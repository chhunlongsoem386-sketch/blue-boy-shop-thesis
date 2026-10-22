// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let draft;
let session;
const customer = { id: 7, role: 'customer', email: 'customer@example.test' };
const address = (id, patch = {}) => ({
  id, recipient_name: 'Customer', phone: '+855879273866',
  province_code: '01', district_code: '0102', commune_code: '010201', village_code: '01020101',
  ...patch,
});
const defaults = (customerId = 7) => ({
  customerId, selectedAddressId: null, shippingMethod: 'VET', deliveryLocation: '', deliveryNote: '', paymentMethod: 'KHQR',
});

function verify(user = customer) {
  session.primeTelegramSessionBinding({
    initData: window.Telegram.WebApp.initData,
    token: localStorage.getItem('token'), account: user, user,
  });
}

beforeEach(async () => {
  vi.resetModules();
  session = await import('./telegramSession');
  draft = await import('./telegramCheckoutDraft');
  window.Telegram = { WebApp: { initData: 'signed-launch', platform: 'ios' } };
  localStorage.setItem('token', 'verified-token');
});

afterEach(() => {
  vi.restoreAllMocks();
  draft.clearTelegramCheckoutDraft();
  session.clearTelegramSessionBinding();
  localStorage.clear();
  sessionStorage.clear();
  delete window.Telegram;
});

it('requires verified customer identity, even when localStorage claims to be that customer', () => {
  localStorage.setItem('user', JSON.stringify(customer));
  const previous = JSON.stringify({ ...defaults(), selectedAddressId: 12 });
  sessionStorage.setItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY, previous);
  expect(draft.readTelegramCheckoutDraft()).toBeNull();
  expect(draft.saveTelegramCheckoutDraft({ selectedAddressId: 15 })).toBeNull();
  expect(draft.resolveTelegramCheckoutAddress([address(12)])).toBeNull();
  expect(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY)).toBe(previous);
});

it('uses verified customer id instead of a forged localStorage customer', () => {
  verify();
  localStorage.setItem('user', JSON.stringify({ ...customer, id: 99 }));
  expect(draft.readTelegramCheckoutDraft()).toEqual(defaults());
  expect(draft.saveTelegramCheckoutDraft({ customerId: 99, selectedAddressId: '12' })).toEqual({ ...defaults(), selectedAddressId: 12 });
});

it.each([undefined, null, 0, -1, 1.5, true, 'unknown', Number.MAX_SAFE_INTEGER + 1])('rejects verified customer with invalid id %j', id => {
  verify({ ...customer, id });
  expect(draft.saveTelegramCheckoutDraft({ selectedAddressId: 12 })).toBeNull();
  expect(sessionStorage.length).toBe(0);
});

it('persists only scoped checkout choices and merges partial changes', () => {
  verify();
  draft.saveTelegramCheckoutDraft({
    customerId: 99, selectedAddressId: '12', shippingMethod: 'J&T Express', deliveryLocation: 'Branch 3', deliveryNote: 'Call when arriving', paymentMethod: 'ABA',
    token: 'secret', initData: 'signed', init_data: 'signed', address: address(12), cart: [{ price: 10 }], total: 99,
  });
  const expected = { customerId: 7, selectedAddressId: 12, shippingMethod: 'J&T Express', deliveryLocation: 'Branch 3', deliveryNote: 'Call when arriving', paymentMethod: 'ABA' };
  expect(JSON.parse(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY))).toEqual(expected);
  expect(draft.saveTelegramCheckoutDraft({ selectedAddressId: 13 })).toEqual({ ...expected, selectedAddressId: 13 });
  expect(draft.readTelegramCheckoutDraft()).toEqual({ ...expected, selectedAddressId: 13 });
});

it('adds an empty delivery note to older stored drafts while keeping their choices', () => {
  verify();
  const previous = { customerId: 7, selectedAddressId: 12, shippingMethod: 'J&T Express', deliveryLocation: 'Branch 3', paymentMethod: 'ABA' };
  sessionStorage.setItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY, JSON.stringify(previous));
  expect(draft.readTelegramCheckoutDraft()).toEqual({ ...previous, deliveryNote: '' });
  expect(JSON.parse(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY))).toEqual({ ...previous, deliveryNote: '' });
});

it.each([null, 123, false, {}, [], ['Call first']])('replaces invalid delivery note %j with an empty string', deliveryNote => {
  verify();
  sessionStorage.setItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY, JSON.stringify({ ...defaults(), deliveryNote }));
  expect(draft.readTelegramCheckoutDraft()).toEqual(defaults());
  expect(JSON.parse(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY))).toEqual(defaults());
  expect(draft.saveTelegramCheckoutDraft({ deliveryNote })).toEqual(defaults());
});

it('preserves delivery note text without adding a limit absent from backend validation', () => {
  verify();
  const deliveryNote = `  Call first\n${'កំណត់ចំណាំ '.repeat(1000)}  `;
  expect(draft.saveTelegramCheckoutDraft({ deliveryNote }).deliveryNote).toBe(deliveryNote);
  expect(draft.readTelegramCheckoutDraft().deliveryNote).toBe(deliveryNote);
  expect(JSON.parse(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY)).deliveryNote).toBe(deliveryNote);
});

it('clears a delivery note independently and clears it with the whole draft', () => {
  verify();
  draft.saveTelegramCheckoutDraft({ selectedAddressId: 12, deliveryNote: 'Call first' });
  expect(draft.saveTelegramCheckoutDraft({ deliveryNote: '' })).toEqual({ ...defaults(), selectedAddressId: 12 });
  draft.saveTelegramCheckoutDraft({ deliveryNote: 'Leave at reception' });
  draft.clearTelegramCheckoutDraft();
  expect(draft.readTelegramCheckoutDraft()).toEqual(defaults());
  expect(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
});

it('never changes website checkout drafts or selected addresses', () => {
  verify();
  localStorage.setItem('checkoutDraft', 'website checkout draft');
  sessionStorage.setItem('bbs.checkoutAddress', 'website selected address');
  draft.saveTelegramCheckoutDraft({ selectedAddressId: 12 });
  draft.clearTelegramCheckoutDraft();
  expect(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
  expect(localStorage.getItem('checkoutDraft')).toBe('website checkout draft');
  expect(sessionStorage.getItem('bbs.checkoutAddress')).toBe('website selected address');
});

it.each(['invalid JSON', '[]', 'true', 'null', '3', '"text"', '{"customerId":99,"selectedAddressId":12}'])('handles malformed or foreign stored draft %s', stored => {
  verify();
  sessionStorage.setItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY, stored);
  expect(draft.readTelegramCheckoutDraft()).toEqual(defaults());
  expect(draft.resolveTelegramCheckoutAddress([address(14)])).toEqual(address(14));
});

it('sanitizes invalid choices and drops unknown stored fields after verification', () => {
  verify();
  sessionStorage.setItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY, JSON.stringify({
    customerId: '7', selectedAddressId: -1, shippingMethod: 'other', deliveryLocation: {}, paymentMethod: 'cash', token: 'unwanted',
  }));
  expect(draft.readTelegramCheckoutDraft()).toEqual(defaults());
  expect(JSON.parse(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY))).toEqual(defaults());
});

it.each(['ABA', 'ACLEDA', 'KHQR'])('restores allowed payment choice %s', paymentMethod => {
  verify();
  draft.saveTelegramCheckoutDraft({ paymentMethod });
  expect(draft.readTelegramCheckoutDraft().paymentMethod).toBe(paymentMethod);
});

it('removes previous choices when the verified customer changes with the same credentials', () => {
  verify();
  draft.saveTelegramCheckoutDraft({ selectedAddressId: 12, paymentMethod: 'ABA', deliveryLocation: 'Old branch', deliveryNote: 'Private customer note' });
  verify({ ...customer, id: 8, email: 'next@example.test' });
  expect(draft.readTelegramCheckoutDraft()).toEqual(defaults(8));
  expect(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
});

it.each(['token', 'launch'])('invalidates choices when the observed %s changes and rejects stale writes', change => {
  verify();
  draft.saveTelegramCheckoutDraft({ selectedAddressId: 12 });
  if (change === 'token') localStorage.setItem('token', 'next-token');
  else window.Telegram.WebApp.initData = 'next-launch';
  expect(draft.saveTelegramCheckoutDraft({ selectedAddressId: 13 })).toBeNull();
  expect(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
  verify();
  expect(draft.readTelegramCheckoutDraft()).toEqual(defaults());
});

it('restores choices after a full reload only once the same customer is verified', async () => {
  verify();
  const saved = draft.saveTelegramCheckoutDraft({ selectedAddressId: 12, paymentMethod: 'ACLEDA', deliveryLocation: 'Branch 2', deliveryNote: 'Call first' });
  vi.resetModules();
  session = await import('./telegramSession');
  draft = await import('./telegramCheckoutDraft');
  expect(draft.readTelegramCheckoutDraft()).toBeNull();
  expect(JSON.parse(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY))).toEqual(saved);
  verify();
  expect(draft.readTelegramCheckoutDraft()).toEqual(saved);
});

it('discards another customer draft when the first verified read follows a reload', () => {
  sessionStorage.setItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY, JSON.stringify({ ...defaults(8), selectedAddressId: 12 }));
  verify();
  expect(draft.readTelegramCheckoutDraft()).toEqual(defaults());
  expect(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
});

it('does not overwrite a draft while verification has been cleared', () => {
  verify();
  const saved = draft.saveTelegramCheckoutDraft({ selectedAddressId: 12 });
  session.clearTelegramSessionBinding();
  expect(draft.saveTelegramCheckoutDraft({ selectedAddressId: 13 })).toBeNull();
  expect(JSON.parse(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY))).toEqual(saved);
  verify();
  expect(draft.readTelegramCheckoutDraft()).toEqual(saved);
});

it.each([false, true])('preserves expired-session choices for the same verified customer (reload=%s)', async reload => {
  verify();
  const saved = draft.saveTelegramCheckoutDraft({ selectedAddressId: 12, deliveryNote: 'Call first', paymentMethod: 'ABA' });
  session.invalidateTelegramSessionIfCurrent('verified-token');
  expect(draft.readTelegramCheckoutDraft()).toBeNull();
  expect(draft.saveTelegramCheckoutDraft({ selectedAddressId: 99 })).toBeNull();
  expect(JSON.parse(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY))).toEqual(saved);
  if (reload) {
    vi.resetModules();
    session = await import('./telegramSession');
    draft = await import('./telegramCheckoutDraft');
  }
  localStorage.setItem('token', 'new-token');
  localStorage.setItem('user', JSON.stringify(customer));
  expect(draft.readTelegramCheckoutDraft()).toBeNull();
  verify();
  expect(draft.readTelegramCheckoutDraft()).toEqual(saved);
});

it('does not give an expired customer draft to another verified customer', () => {
  verify(); draft.saveTelegramCheckoutDraft({ selectedAddressId: 12, deliveryNote: 'Private note' });
  session.invalidateTelegramSessionIfCurrent('verified-token');
  localStorage.setItem('token', 'other-token');
  verify({ ...customer, id: 8, email: 'other@example.test' });
  expect(draft.readTelegramCheckoutDraft()).toEqual(defaults(8));
  expect(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
});

it('preserves unpersisted choices across expiration but still scopes memory to its customer', () => {
  verify();
  const originalSet = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
    if (this === sessionStorage) throw new Error('storage full');
    return originalSet.call(this, key, value);
  });
  const saved = draft.saveTelegramCheckoutDraft({ selectedAddressId: 12, paymentMethod: 'ABA' });
  session.invalidateTelegramSessionIfCurrent('verified-token');
  expect(draft.readTelegramCheckoutDraft()).toBeNull();
  localStorage.setItem('token', 'new-token'); verify();
  expect(draft.readTelegramCheckoutDraft()).toEqual(saved);
  session.invalidateTelegramSessionIfCurrent('new-token');
  localStorage.setItem('token', 'other-token'); verify({ ...customer, id: 8 });
  expect(draft.readTelegramCheckoutDraft()).toEqual(defaults(8));
});

it('chooses the explicit usable address ahead of a usable default', () => {
  verify();
  draft.saveTelegramCheckoutDraft({ selectedAddressId: 12 });
  const explicit = address('12');
  expect(draft.resolveTelegramCheckoutAddress([address(13, { is_default: true }), explicit])).toBe(explicit);
});

it('chooses a usable default and then the first usable address', () => {
  verify();
  const first = address(12);
  const preferred = address(13, { is_default: true });
  expect(draft.resolveTelegramCheckoutAddress([address(10, { is_default: true, recipient_name: '' }), first, preferred])).toBe(preferred);
  expect(draft.resolveTelegramCheckoutAddress([address(10, { is_default: true, recipient_name: '' }), first])).toBe(first);
});

it.each(['missing', 'unusable'])('clears a %s explicit selection while preserving other checkout choices', mode => {
  verify();
  draft.saveTelegramCheckoutDraft({ selectedAddressId: 12, shippingMethod: 'J&T Express', deliveryLocation: 'Branch 2', paymentMethod: 'ABA' });
  const preferred = address(13, { is_default: true });
  const addresses = mode === 'missing' ? [preferred] : [address(12, { phone: '' }), preferred];
  expect(draft.resolveTelegramCheckoutAddress(addresses)).toBe(preferred);
  expect(draft.readTelegramCheckoutDraft()).toEqual({ ...defaults(), shippingMethod: 'J&T Express', deliveryLocation: 'Branch 2', paymentMethod: 'ABA' });
});

it('returns null for no usable addresses and clears the explicit selection', () => {
  verify();
  draft.saveTelegramCheckoutDraft({ selectedAddressId: 12 });
  expect(draft.resolveTelegramCheckoutAddress([null, {}, address(12, { village_code: 'unknown' })])).toBeNull();
  expect(draft.readTelegramCheckoutDraft().selectedAddressId).toBeNull();
  expect(draft.resolveTelegramCheckoutAddress(undefined)).toBeNull();
});

it.each([
  { id: 0 }, { id: -1 }, { id: true }, { id: 'unknown' }, { id: 1.5 },
  { recipient_name: ' ' }, { recipient_name: 42 }, { phone: '\t' }, { phone: 123 },
  { province_code: 'unknown' }, { district_code: '9999' }, { commune_code: '999999' }, { village_code: '99999999' },
])('rejects unusable saved address fields %j', patch => {
  expect(draft.isUsableTelegramCheckoutAddress(address(12, patch))).toBe(false);
});

it('accepts usable address records and safely rejects non-address values', () => {
  expect(draft.isUsableTelegramCheckoutAddress(address('12'))).toBe(true);
  for (const value of [null, undefined, false, 12, 'address', []]) expect(draft.isUsableTelegramCheckoutAddress(value)).toBe(false);
});

it.each([
  [12, 12], ['0012', 12], [' 12 ', 12], [0, null], [-1, null], [true, null], ['', null],
  ['1e2', null], ['1.0', null], ['invalid', null], [1.5, null], [Infinity, null], [Number.MAX_SAFE_INTEGER + 1, null],
])('normalizes address id %j to %j', (value, expected) => {
  expect(draft.telegramCheckoutAddressId(value)).toBe(expected);
});

it('continues safely when sessionStorage reads, writes, or removals throw', () => {
  verify();
  const originalGet = Storage.prototype.getItem;
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (key) {
    if (this === sessionStorage) throw new Error('storage denied');
    return originalGet.call(this, key);
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('storage denied'); });
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('storage denied'); });
  expect(draft.readTelegramCheckoutDraft()).toEqual(defaults());
  expect(draft.saveTelegramCheckoutDraft({ selectedAddressId: 12 })).toEqual({ ...defaults(), selectedAddressId: 12 });
  expect(draft.readTelegramCheckoutDraft()).toEqual({ ...defaults(), selectedAddressId: 12 });
  expect(draft.clearTelegramCheckoutDraft()).toBeUndefined();
  expect(draft.readTelegramCheckoutDraft()).toEqual(defaults());
});

it('restores selected address and choices across SPA reads when storage writes fail', () => {
  verify();
  draft.saveTelegramCheckoutDraft({ selectedAddressId: 12 });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('storage full'); });
  draft.saveTelegramCheckoutDraft({ selectedAddressId: 13, shippingMethod: 'J&T Express', deliveryLocation: 'Branch 2', paymentMethod: 'ABA' });
  expect(JSON.parse(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY)).selectedAddressId).toBe(12);
  expect(draft.readTelegramCheckoutDraft()).toEqual({ ...defaults(), selectedAddressId: 13, shippingMethod: 'J&T Express', deliveryLocation: 'Branch 2', paymentMethod: 'ABA' });
  const selected = address(13);
  expect(draft.resolveTelegramCheckoutAddress([address(12, { is_default: true }), selected])).toBe(selected);
});

it('flushes a failed save when storage recovers, then honors normal stored reads', () => {
  verify();
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('storage full'); });
  draft.saveTelegramCheckoutDraft({ selectedAddressId: 13 });
  write.mockRestore();
  expect(draft.readTelegramCheckoutDraft().selectedAddressId).toBe(13);
  expect(JSON.parse(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY)).selectedAddressId).toBe(13);
  sessionStorage.setItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY, JSON.stringify({ ...defaults(), selectedAddressId: 14 }));
  expect(draft.readTelegramCheckoutDraft().selectedAddressId).toBe(14);
  sessionStorage.removeItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY);
  expect(draft.readTelegramCheckoutDraft()).toEqual(defaults());
});

it('retains the last saved choices during a storage read failure without overwriting them', () => {
  verify();
  draft.saveTelegramCheckoutDraft({ selectedAddressId: 13, paymentMethod: 'ABA' });
  const originalGet = Storage.prototype.getItem;
  const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (key) {
    if (this === sessionStorage) throw new Error('storage denied');
    return originalGet.call(this, key);
  });
  expect(draft.readTelegramCheckoutDraft()).toEqual({ ...defaults(), selectedAddressId: 13, paymentMethod: 'ABA' });
  draft.saveTelegramCheckoutDraft({ deliveryLocation: 'Branch 2' });
  expect(draft.readTelegramCheckoutDraft()).toEqual({ ...defaults(), selectedAddressId: 13, paymentMethod: 'ABA', deliveryLocation: 'Branch 2' });
  read.mockRestore();
  expect(draft.readTelegramCheckoutDraft()).toEqual({ ...defaults(), selectedAddressId: 13, paymentMethod: 'ABA', deliveryLocation: 'Branch 2' });
});

it('clears fallback choices even when storage removal fails and never resurrects the old record', () => {
  verify();
  draft.saveTelegramCheckoutDraft({ selectedAddressId: 12 });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('storage full'); });
  draft.saveTelegramCheckoutDraft({ selectedAddressId: 13 });
  const remove = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('storage denied'); });
  draft.clearTelegramCheckoutDraft();
  expect(draft.readTelegramCheckoutDraft()).toEqual(defaults());
  expect(JSON.parse(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY)).selectedAddressId).toBe(12);
  remove.mockRestore();
  expect(draft.readTelegramCheckoutDraft()).toEqual(defaults());
  expect(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
});

it('drops fallback choices when the verified customer changes', () => {
  verify();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('storage full'); });
  draft.saveTelegramCheckoutDraft({ selectedAddressId: 13, deliveryLocation: 'Old branch', deliveryNote: 'Private customer note' });
  verify({ ...customer, id: 8, email: 'next@example.test' });
  expect(draft.readTelegramCheckoutDraft()).toEqual(defaults(8));
  verify();
  expect(draft.readTelegramCheckoutDraft()).toEqual(defaults());
});

it('drops fallback choices when the observed launch changes', () => {
  verify();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('storage full'); });
  draft.saveTelegramCheckoutDraft({ selectedAddressId: 13 });
  window.Telegram.WebApp.initData = 'new-launch';
  expect(draft.readTelegramCheckoutDraft()).toBeNull();
  verify();
  expect(draft.readTelegramCheckoutDraft()).toEqual(defaults());
});

it('keeps the fallback private from callers that mutate returned draft objects', () => {
  verify();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('storage full'); });
  const saved = draft.saveTelegramCheckoutDraft({ selectedAddressId: 13 });
  saved.selectedAddressId = 99;
  const read = draft.readTelegramCheckoutDraft();
  expect(read.selectedAddressId).toBe(13);
  read.selectedAddressId = 99;
  expect(draft.readTelegramCheckoutDraft().selectedAddressId).toBe(13);
});

it('rejects draft access safely when authentication storage is unavailable', () => {
  verify();
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('storage denied'); });
  expect(draft.readTelegramCheckoutDraft()).toBeNull();
  expect(draft.saveTelegramCheckoutDraft({ selectedAddressId: 12 })).toBeNull();
});
