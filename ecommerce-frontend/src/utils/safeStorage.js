// Never cache reads: unavailable persisted credentials must be treated as absent.
// Only explicit writes can establish a page-local fallback, lost on reload.
const localFallback = new Map();

export function safeLocalStorageGet(key) {
  if (localFallback.has(key)) return localFallback.get(key);
  try { return localStorage.getItem(key); }
  catch { return null; }
}

export function safeLocalStorageSet(key, value) {
  const text = String(value);
  try {
    localStorage.setItem(key, text);
    localFallback.delete(key);
  } catch { localFallback.set(key, text); }
}

export function safeLocalStorageRemove(key) {
  try {
    localStorage.removeItem(key);
    localFallback.delete(key);
  } catch {
    // A failed removal must not expose an older persisted token in this page.
    localFallback.set(key, null);
  }
}
