export const THEME_STORAGE_KEY = "bbs.theme";

// Self-contained so Vite can inline this exact function before first paint.
// React and the HTML bootstrap therefore cannot drift in their resolution rules.
export function initializeTheme(browser = window) {
  let themePreference = "light";
  try {
    const saved = browser.localStorage.getItem("bbs.theme");
    if (["light", "dark", "system"].includes(saved)) themePreference = saved;
  } catch { /* Storage is optional. */ }
  let systemDark = false;
  try { systemDark = browser.matchMedia("(prefers-color-scheme: dark)").matches; }
  catch { /* Older/limited browsers safely resolve System to light. */ }
  const resolvedTheme = themePreference === "system"
    ? (systemDark ? "dark" : "light") : themePreference;
  const root = browser.document.documentElement;
  root.dataset.theme = resolvedTheme;
  root.style.colorScheme = resolvedTheme;
  // Only dark changes the initial canvas; retain the existing light baseline.
  root.style.backgroundColor = resolvedTheme === "dark" ? "#0b1220" : "";
  return { themePreference, resolvedTheme };
}

export function createThemeStore(browser = window) {
  let snapshot = initializeTheme(browser);
  const listeners = new Set();
  let stopSystem = () => {};
  const media = (() => {
    try { return browser.matchMedia("(prefers-color-scheme: dark)"); }
    catch { return null; }
  })();

  function apply(preference) {
    const themePreference = ["light", "dark", "system"].includes(preference) ? preference : "light";
    const resolvedTheme = themePreference === "system" ? (media?.matches ? "dark" : "light") : themePreference;
    const root = browser.document.documentElement;
    root.dataset.theme = resolvedTheme;
    root.style.colorScheme = resolvedTheme;
    root.style.backgroundColor = resolvedTheme === "dark" ? "#0b1220" : "";
    if (snapshot.themePreference !== themePreference || snapshot.resolvedTheme !== resolvedTheme) {
      snapshot = { themePreference, resolvedTheme };
      listeners.forEach(listener => listener());
    }
  }
  function watchSystem() {
    stopSystem();
    stopSystem = () => {};
    if (snapshot.themePreference !== "system" || !media || !listeners.size) return;
    const changed = () => apply("system");
    if (media.addEventListener) {
      media.addEventListener("change", changed);
      stopSystem = () => media.removeEventListener("change", changed);
    } else if (media.addListener) {
      media.addListener(changed);
      stopSystem = () => media.removeListener(changed);
    }
  }
  function storageChanged(event) {
    if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
    // Ignore sessionStorage events; handle localStorage.clear() as light default.
    try { if (event.storageArea && event.storageArea !== browser.localStorage) return; }
    catch { return; }
    apply(event.key === null ? "light" : event.newValue);
    watchSystem();
  }
  return {
    getSnapshot: () => snapshot,
    setThemePreference(preference) {
      apply(preference);
      try { browser.localStorage.setItem(THEME_STORAGE_KEY, snapshot.themePreference); }
      catch { /* Continue with an in-memory preference when persistence is blocked. */ }
      watchSystem();
    },
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) {
        browser.addEventListener("storage", storageChanged);
        apply(snapshot.themePreference);
        watchSystem();
      }
      return () => {
        listeners.delete(listener);
        if (!listeners.size) {
          stopSystem();
          browser.removeEventListener("storage", storageChanged);
        }
      };
    },
  };
}
