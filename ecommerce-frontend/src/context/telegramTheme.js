import { useSyncExternalStore } from "react";
import { safeTelegramRead, subscribeTelegramEvent } from "../utils/telegramBridge";

export const TELEGRAM_THEME_STORAGE_KEY = "bbs.telegram.theme";
const validPreferences = new Set(["telegram", "light", "dark"]);
const listeners = new Set();
let stopThemeEvent;

const getPreference = () => {
  try {
    const value = window.localStorage.getItem(TELEGRAM_THEME_STORAGE_KEY);
    return validPreferences.has(value) ? value : "telegram";
  } catch { return "telegram"; }
};

const getTelegramScheme = () => safeTelegramRead(() => window.Telegram?.WebApp?.colorScheme, "light") === "dark" ? "dark" : "light";
const makeSnapshot = () => {
  const preference = getPreference();
  const telegramScheme = getTelegramScheme();
  return `${preference}|${telegramScheme}|${preference === "telegram" ? telegramScheme : preference}`;
};
const getSnapshot = makeSnapshot;
const getServerSnapshot = () => "telegram|light|light";

const emitChange = () => listeners.forEach(listener => listener());
const ensureThemeListener = () => {
  if (stopThemeEvent || typeof window === "undefined") return;
  const app = safeTelegramRead(() => window.Telegram?.WebApp);
  if (app) stopThemeEvent = subscribeTelegramEvent(app, "themeChanged", emitChange);
  window.addEventListener("bbsTelegramThemePreferenceChanged", emitChange);
};

const subscribe = listener => {
  ensureThemeListener();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size && typeof window !== "undefined") {
      stopThemeEvent?.();
      stopThemeEvent = undefined;
      window.removeEventListener("bbsTelegramThemePreferenceChanged", emitChange);
    }
  };
};

export function setTelegramThemePreference(value) {
  if (!validPreferences.has(value)) return;
  try { window.localStorage.setItem(TELEGRAM_THEME_STORAGE_KEY, value); }
  catch { /* The current Mini App session still receives the in-memory update. */ }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("bbsTelegramThemePreferenceChanged"));
}

export function useTelegramTheme() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [preference, telegramScheme, theme] = snapshot.split("|");
  return { preference, telegramScheme, theme, setPreference: setTelegramThemePreference };
}

const supports = (app, method, version) => typeof app?.[method] === "function"
  && (typeof app.isVersionAtLeast !== "function" || app.isVersionAtLeast(version));

export function syncTelegramNativeTheme(app, theme, preference) {
  if (!app) return;
  const params = safeTelegramRead(() => app.themeParams, {}) || {};
  const follow = preference === "telegram";
  const background = follow ? (params.bg_color || (theme === "dark" ? "#0b1220" : "#f4f7fb"))
    : theme === "dark" ? "#0b1220" : "#f4f7fb";
  const headerRgbSupported = typeof app.isVersionAtLeast === "function" && safeTelegramRead(() => app.isVersionAtLeast("6.9"), false);
  const header = follow || !headerRgbSupported ? "bg_color" : theme === "dark" ? "#0b1220" : "#f4f7fb";
  const bottom = follow ? (params.bottom_bar_bg_color || params.bg_color || "#f4f7fb")
    : theme === "dark" ? "#0b1220" : "#f4f7fb";
  try { if (supports(app, "setHeaderColor", "6.1")) app.setHeaderColor(header); } catch { /* Unsupported Telegram clients keep their native colors. */ }
  try { if (supports(app, "setBackgroundColor", "6.1")) app.setBackgroundColor(background); } catch { /* Unsupported Telegram clients keep their native colors. */ }
  try { if (supports(app, "setBottomBarColor", "7.10")) app.setBottomBarColor(bottom); } catch { /* Unsupported Telegram clients keep their native colors. */ }
}
