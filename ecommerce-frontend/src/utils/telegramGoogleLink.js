import axios from "axios";

export const TELEGRAM_GOOGLE_PENDING_KEY = "bbs.telegramGoogleLinkPending";
export const TELEGRAM_GOOGLE_DESTINATION_ERROR = "telegramGoogleUnavailable";
export const TELEGRAM_GOOGLE_MAX_TTL_SECONDS = 900;
const destinationError = () => Object.assign(new Error("Google sign-in is temporarily unavailable."), { code: TELEGRAM_GOOGLE_DESTINATION_ERROR });

function trustedBrowserOrigin() {
  const configured = import.meta.env.VITE_TELEGRAM_GOOGLE_LINK_ORIGIN;
  try {
    const url = new URL(configured);
    // Accept only a canonical HTTPS origin (optionally followed by a slash).
    // Never infer the external auth host from the frontend's relative API proxy.
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash
      || ![url.origin, `${url.origin}/`].includes(configured)) throw destinationError();
    return url.origin;
  } catch { throw destinationError(); }
}
const hex = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
let memory = null;
let memoryOnly = false;
let attempted = false;
// Survives component remounts, but never persists credentials or auto-retries a
// confirmation whose result may have been lost. Reconciliation is status-only.
const confirmationAttempts = new Set();
export function claimTelegramGoogleConfirmation(id) {
  if (confirmationAttempts.has(id)) return false;
  confirmationAttempts.add(id);
  return true;
}

export function readTelegramGooglePending() {
  let raw;
  try { raw = memoryOnly ? memory : sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY); }
  catch { raw = memory; }
  if (!raw) return { kind: attempted ? "lost" : "none" };
  try {
    const data = JSON.parse(raw);
    if (!hex(data.challenge_id) || !hex(data.challenge_secret) || !Number.isFinite(data.expires_at)
      || Object.keys(data).sort().join(",") !== "challenge_id,challenge_secret,expires_at") throw new Error("Invalid context");
    return { kind: data.expires_at <= Date.now() ? "expired" : "pending", intent: data };
  } catch { return { kind: "lost" }; }
}

export function saveTelegramGooglePending(data) {
  if (!hex(data?.challenge_id) || !hex(data?.challenge_secret) || !Number.isFinite(data?.expires_in)
    || data.expires_in <= 0 || data.expires_in > TELEGRAM_GOOGLE_MAX_TTL_SECONDS) throw new Error("Invalid Google connection response");
  const origin = trustedBrowserOrigin();
  let url;
  try { url = new URL(data.browser_start_url); } catch { throw destinationError(); }
  if (url.protocol !== "https:" || url.origin !== origin
    || url.username || url.password || url.search || url.hash
    || url.pathname !== `/auth/google/telegram/${data.challenge_id}`
    || data.browser_start_url !== `${origin}/auth/google/telegram/${data.challenge_id}`) throw destinationError();
  const intent = { challenge_id: data.challenge_id, challenge_secret: data.challenge_secret, expires_at: Date.now() + data.expires_in * 1000 };
  memory = JSON.stringify(intent); attempted = true;
  try { sessionStorage.setItem(TELEGRAM_GOOGLE_PENDING_KEY, memory); memoryOnly = false; }
  catch { memoryOnly = true; /* Memory survives activation, but not a full reload when storage is blocked. */ }
  return { intent, url: url.href };
}

export function clearTelegramGooglePending(expectedId) {
  if (expectedId && readTelegramGooglePending().intent?.challenge_id !== expectedId) return;
  confirmationAttempts.clear();
  memory = null; attempted = false; memoryOnly = false;
  try { sessionStorage.removeItem(TELEGRAM_GOOGLE_PENDING_KEY); } catch { memoryOnly = true; /* Memory fallback already cleared. */ }
}

export const telegramGoogleApi = () => axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });

// This is the fixed backend start route, not an arbitrary restored URL.
export function telegramGoogleBrowserUrl(intent) {
  if (!hex(intent?.challenge_id)) return null;
  try {
    return `${trustedBrowserOrigin()}/auth/google/telegram/${intent.challenge_id}`;
  } catch { return null; }
}
