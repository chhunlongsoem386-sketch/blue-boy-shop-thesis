import { safeLocalStorageGet } from "./safeStorage.js";
import { savedAddressCheckoutFields } from './checkoutAddresses';
import { getTelegramSessionUser, getTelegramSessionInvalidationGeneration } from './telegramSession';

export const TELEGRAM_CHECKOUT_DRAFT_KEY = 'bbs.telegramCheckoutDraft';
const shippingMethods = ['VET', 'J&T Express'];
const paymentMethods = ['ABA', 'ACLEDA', 'KHQR'];

// Session credentials only identify changes during this page lifetime. They are
// never part of the persisted draft, so a verified reload can restore choices.
let observedSession = null;
let rememberedDraft = null;
let pendingStorageWrite = false;
let pendingStorageRemoval = false;

export function telegramCheckoutAddressId(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value.trim()))) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function removeStoredDraft() {
  rememberedDraft = null;
  pendingStorageWrite = false;
  pendingStorageRemoval = true;
  return flushStoredRemoval();
}

function flushStoredRemoval() {
  try {
    sessionStorage.removeItem(TELEGRAM_CHECKOUT_DRAFT_KEY);
    pendingStorageRemoval = false;
    return true;
  } catch { return false; }
}

function verifiedCustomerId() {
  try {
    const user = getTelegramSessionUser();
    const customerId = user?.role === 'customer' ? telegramCheckoutAddressId(user.id) : null;
    const token = safeLocalStorageGet('token');
    const launch = window.Telegram?.WebApp?.initData;
    const invalidation = getTelegramSessionInvalidationGeneration();
    // Expiration suspends access, not the customer's choices. The stored and
    // in-memory drafts still require the same newly verified customer below.
    if (observedSession && observedSession.invalidation !== invalidation) observedSession = null;
    if (observedSession && (observedSession.token !== token || observedSession.launch !== launch
      || (customerId !== null && observedSession.customerId !== customerId))) {
      removeStoredDraft();
      observedSession = null;
    }
    if (customerId === null) return null;
    observedSession = { customerId, token, launch, invalidation };
    return customerId;
  } catch { return null; }
}

function sanitizeDraft(value, customerId) {
  return {
    customerId,
    selectedAddressId: telegramCheckoutAddressId(value?.selectedAddressId),
    shippingMethod: shippingMethods.includes(value?.shippingMethod) ? value.shippingMethod : 'VET',
    deliveryLocation: typeof value?.deliveryLocation === 'string' ? value.deliveryLocation : '',
    deliveryNote: typeof value?.deliveryNote === 'string' ? value.deliveryNote : '',
    paymentMethod: paymentMethods.includes(value?.paymentMethod) ? value.paymentMethod : 'KHQR',
  };
}

function storeDraft(draft) {
  rememberedDraft = draft;
  try {
    sessionStorage.setItem(TELEGRAM_CHECKOUT_DRAFT_KEY, JSON.stringify(draft));
    pendingStorageWrite = false;
    pendingStorageRemoval = false;
  } catch {
    // Keep the verified customer's selection usable across SPA navigation even
    // if this webview cannot persist it. Retry storage on the next read.
    pendingStorageWrite = true;
  }
}

export function readTelegramCheckoutDraft() {
  const customerId = verifiedCustomerId();
  if (customerId === null) return null;
  if (pendingStorageWrite && rememberedDraft?.customerId === customerId) {
    storeDraft(rememberedDraft);
    return { ...rememberedDraft };
  }
  if (pendingStorageRemoval && !flushStoredRemoval()) return sanitizeDraft(null, customerId);
  let stored;
  try { stored = sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY); }
  catch {
    return rememberedDraft?.customerId === customerId ? { ...rememberedDraft } : sanitizeDraft(null, customerId);
  }
  let saved;
  try { saved = JSON.parse(stored || 'null'); }
  catch { removeStoredDraft(); }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)
    || telegramCheckoutAddressId(saved.customerId) !== customerId) {
    if (saved !== null && saved !== undefined) removeStoredDraft();
    const draft = sanitizeDraft(null, customerId);
    rememberedDraft = draft;
    return { ...draft };
  }
  const draft = sanitizeDraft(saved, customerId);
  rememberedDraft = draft;
  if (JSON.stringify(saved) !== JSON.stringify(draft)) storeDraft(draft);
  return { ...draft };
}

export function saveTelegramCheckoutDraft(patch) {
  const current = readTelegramCheckoutDraft();
  if (!current) return null;
  const draft = sanitizeDraft({ ...current, ...patch }, current.customerId);
  storeDraft(draft);
  return { ...draft };
}

export function clearTelegramCheckoutDraft() {
  removeStoredDraft();
  observedSession = null;
}

export function isUsableTelegramCheckoutAddress(address) {
  return Boolean(address && typeof address === 'object' && !Array.isArray(address)
    && telegramCheckoutAddressId(address.id) !== null
    && typeof address.recipient_name === 'string' && address.recipient_name.trim()
    && typeof address.phone === 'string' && address.phone.trim()
    && savedAddressCheckoutFields(address));
}

export function resolveTelegramCheckoutAddress(addresses) {
  const draft = readTelegramCheckoutDraft();
  if (!draft) return null;
  const usable = Array.isArray(addresses) ? addresses.filter(isUsableTelegramCheckoutAddress) : [];
  const selected = usable.find(address => telegramCheckoutAddressId(address.id) === draft.selectedAddressId);
  if (selected) return selected;
  if (draft.selectedAddressId !== null) saveTelegramCheckoutDraft({ selectedAddressId: null });
  return usable.find(address => address.is_default) || usable[0] || null;
}
