import { safeLocalStorageGet, safeLocalStorageSet, safeLocalStorageRemove } from "./safeStorage.js";
import axios from "axios";

const signInMessage = "Please sign in to BBS again.";
let binding = null;
let bootstrap = null;
let generation = 0;
let invalidationGeneration = 0;

// Drafts can suspend their observed session across expiration without treating
// a later verified login as an unannounced account switch.
export function getTelegramSessionInvalidationGeneration() {
  return invalidationGeneration;
}

// Allow session-scoped cleanup to ignore an outcome from an earlier bootstrap.
export function getTelegramSessionGeneration() {
  return generation;
}

export function clearTelegramSessionBinding() {
  binding = null;
  bootstrap = null;
  generation += 1;
}

const matches = (account, user) => user?.role === "customer" && typeof user.email === "string"
  && Boolean(user.email) && user.email === account?.email;

export function primeTelegramSessionBinding({ initData, token, account, user }) {
  if (!initData || !token || window.Telegram?.WebApp?.initData !== initData
    || safeLocalStorageGet("token") !== token || !matches(account, user)) {
    clearTelegramSessionBinding();
    throw new Error(signInMessage);
  }
  binding = { initData, token, account: { email: account.email }, user: { ...user } };
}

export function invalidateTelegramSessionIfCurrent(token) {
  if (!token || safeLocalStorageGet("token") !== token) return false;
  clearTelegramSessionBinding();
  invalidationGeneration += 1;
  safeLocalStorageRemove("token");
  safeLocalStorageRemove("user");
  if (axios.defaults.headers?.common?.Authorization === `Bearer ${token}`) {
    delete axios.defaults.headers.common.Authorization;
  }
  window.dispatchEvent(new Event("userChanged"));
  window.dispatchEvent(new Event("cartUpdated"));
  return true;
}

export async function verifyTelegramSession(api) {
  if (isTelegramSessionChanging()) throw new Error(signInMessage);
  const webApp = window.Telegram?.WebApp;
  const token = safeLocalStorageGet("token");
  const initData = webApp?.initData;
  if (!token || !initData || !webApp.platform || webApp.platform === "unknown") {
    clearTelegramSessionBinding();
    throw new Error(signInMessage);
  }
  if (binding?.token === token && binding.initData === initData) return token;
  if (bootstrap?.token === token && bootstrap.initData === initData) return bootstrap.promise;
  clearTelegramSessionBinding();
  const revision = generation;
  const current = () => generation === revision && safeLocalStorageGet("token") === token
    && window.Telegram?.WebApp?.initData === initData;
  const promise = (async () => {
    let data;
    try {
      ({ data } = await api.post("/telegram-mini-app/restore-session", { init_data: initData }, { headers: { Authorization: `Bearer ${token}` } }));
    } catch (error) {
      if (error.response?.status === 401) invalidateTelegramSessionIfCurrent(token);
      if (!current()) throw new Error(signInMessage);
      // These are bootstrap identity rejections, not resource-level 403/404s.
      if ([403, 422].includes(error.response?.status)) invalidateTelegramSessionIfCurrent(token);
      throw error;
    }
    if (!current()) throw new Error(signInMessage);
    const user = data?.user;
    if (data?.restored !== true || !matches(user, user)) {
      invalidateTelegramSessionIfCurrent(token);
      throw new Error(signInMessage);
    }
    primeTelegramSessionBinding({ initData, token, account: user, user });
    safeLocalStorageSet("user", JSON.stringify(user));
    if (axios.defaults.headers?.common) axios.defaults.headers.common.Authorization = `Bearer ${token}`;
    return token;
  })();
  bootstrap = { initData, token, promise };
  try { return await promise; }
  finally { if (bootstrap?.promise === promise) bootstrap = null; }
}

export function getTelegramSessionUser() {
  if (isTelegramSessionChanging()) return null;
  return binding?.token === safeLocalStorageGet("token") && binding?.initData === window.Telegram?.WebApp?.initData ? { ...binding.user } : null;
}

// Keep the display snapshot current after profile edits without changing which
// customer the already-verified Telegram session is bound to.
export function updateTelegramSessionUser(user) {
  if (!user || user.role !== "customer" || isTelegramSessionChanging()
    || binding?.token !== safeLocalStorageGet("token")
    || binding?.initData !== window.Telegram?.WebApp?.initData
    || String(binding?.user?.id) !== String(user.id)) return false;
  binding.user = { ...user };
  return true;
}

// A temporary transition mutex, never an active-account preference.
let accountTransition = null;
const pendingMutations = new Map();
export const isTelegramSessionChanging = () => accountTransition !== null;
export const hasPendingTelegramMutation = () => Boolean(pendingMutations.get(safeLocalStorageGet("token")));
export function beginTelegramAccountTransition() {
  if (accountTransition || hasPendingTelegramMutation()) throw new Error("telegramSwitchBusy");
  const id = Symbol();
  accountTransition = id;
  window.dispatchEvent(new Event("userChanged"));
  return () => {
    if (accountTransition !== id) return;
    accountTransition = null;
    window.dispatchEvent(new Event("userChanged"));
  };
}

export async function trackTelegramMutation(request, notify = true) {
  if (accountTransition) throw new Error(signInMessage);
  const token = safeLocalStorageGet("token");
  pendingMutations.set(token, (pendingMutations.get(token) || 0) + 1);
  let unauthorized = false;
  try { return await request(); }
  catch (error) { unauthorized = error.response?.status === 401; throw error; }
  finally {
    const remaining = pendingMutations.get(token) - 1;
    if (remaining) pendingMutations.set(token, remaining); else pendingMutations.delete(token);
    if (notify && !unauthorized) window.dispatchEvent(new Event("userChanged"));
  }
}

// Shared by explicit login and account switching. The caller owns rollback and
// its request-generation guard; userChanged is emitted only after /me succeeds.
export async function installVerifiedTelegramSession(api, data, account, launch, current) {
  const token = data?.token;
  if (typeof token !== "string" || !token || data.user?.role !== "customer" || !data.user.id
    || !Number.isFinite(Date.parse(data.expires_at)) || Date.parse(data.expires_at) <= Date.now()) {
    throw new Error("Invalid login response");
  }
  safeLocalStorageSet("token", token);
  safeLocalStorageSet("user", JSON.stringify(data.user));
  axios.defaults.headers.common.Authorization = `Bearer ${token}`;
  const { data: user } = await api.get("/me", { headers: { Authorization: `Bearer ${token}` } }).catch(failure => {
    if (failure.response?.status === 401) invalidateTelegramSessionIfCurrent(token);
    throw failure;
  });
  if (user?.role !== "customer" || String(user.id) !== String(data.user.id)
    || typeof user.email !== "string" || !user.email || user.email !== account?.email || !current(token)) {
    throw new Error("Account verification failed");
  }
  primeTelegramSessionBinding({ initData: launch, token, account, user });
  safeLocalStorageSet("user", JSON.stringify(user));
  window.dispatchEvent(new Event("userChanged"));
  return user;
}
