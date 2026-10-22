import { safeLocalStorageGet, safeLocalStorageRemove } from "./safeStorage.js";
import axios from "axios";
import { trackTelegramMutation, clearTelegramSessionBinding, getTelegramSessionGeneration } from "./telegramSession";
import { clearTelegramCheckoutDraft } from "./telegramCheckoutDraft";

const pendingLogouts = new Map();

export function logoutTelegramSession() {
  const token = safeLocalStorageGet("token");
  if (pendingLogouts.has(token)) return pendingLogouts.get(token);
  const generation = getTelegramSessionGeneration();
  const launch = window.Telegram?.WebApp?.initData;
  const operation = (async () => {
    let revocation = "unusable";
    if (token) {
      // Own interceptors: a revoked token must never redirect to website /login.
      const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 8000 });
      try {
        const response = await trackTelegramMutation(() => api.post("/logout", {}, { headers: { Authorization: `Bearer ${token}` } }), false);
        revocation = response.status === 200 ? "confirmed" : "unconfirmed";
      } catch (error) {
        // Never log request errors, which can contain the bearer credential.
        revocation = error.response?.status === 401 ? "unusable" : "unconfirmed";
      }
    }
    if (safeLocalStorageGet("token") !== token || getTelegramSessionGeneration() !== generation
      || window.Telegram?.WebApp?.initData !== launch) return { cleared: false, revocation };

    clearTelegramSessionBinding();
    clearTelegramCheckoutDraft();
    safeLocalStorageRemove("token");
    safeLocalStorageRemove("user");
    if (token && axios.defaults.headers?.common?.Authorization === `Bearer ${token}`) {
      delete axios.defaults.headers.common.Authorization;
    }
    const clearedGeneration = getTelegramSessionGeneration();
    window.dispatchEvent(new Event("userChanged"));
    window.dispatchEvent(new Event("cartUpdated"));
    return { cleared: true, revocation, generation: clearedGeneration };
  })().finally(() => { pendingLogouts.delete(token); });
  pendingLogouts.set(token, operation);
  return operation;
}
