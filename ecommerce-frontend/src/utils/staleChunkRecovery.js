export const STALE_CHUNK_RECOVERY_KEY = "bbs.vite-preload-recovery";
export const STALE_CHUNK_RECOVERY_TTL_MS = 30_000;

function safeStorage(target, injectedStorage) {
  if (injectedStorage) return injectedStorage;
  try { return target.sessionStorage; } catch { return null; }
}

function recoveryTimestamp(storage, now) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STALE_CHUNK_RECOVERY_KEY);
    if (raw === null) return null;
    const timestamp = Number(raw);
    const age = now - timestamp;
    if (!Number.isFinite(timestamp) || age < 0 || age >= STALE_CHUNK_RECOVERY_TTL_MS) {
      storage.removeItem(STALE_CHUNK_RECOVERY_KEY);
      return null;
    }
    return timestamp;
  } catch {
    return null;
  }
}

export function clearStaleChunkRecovery(storage = safeStorage(window)) {
  try { storage?.removeItem(STALE_CHUNK_RECOVERY_KEY); } catch { /* Storage may be disabled. */ }
}

export function installStaleChunkRecovery({
  target = window,
  storage: injectedStorage,
  now = () => Date.now(),
  reload = () => target.location.reload(),
} = {}) {
  const storage = safeStorage(target, injectedStorage);
  if (!storage) return () => {};

  const previousTimestamp = recoveryTimestamp(storage, now());
  let timeoutId;
  if (previousTimestamp !== null) {
    const remaining = Math.max(1, STALE_CHUNK_RECOVERY_TTL_MS - (now() - previousTimestamp));
    timeoutId = target.setTimeout(() => clearStaleChunkRecovery(storage), remaining);
  }

  const onPreloadError = (event) => {
    // Let a second failure bubble into the application error boundary. The
    // guarded reload is intentionally one-shot, so swallowing this error would
    // leave the affected lazy route suspended forever.
    if (recoveryTimestamp(storage, now()) !== null) return;

    try {
      storage.setItem(STALE_CHUNK_RECOVERY_KEY, String(now()));
    } catch {
      // Without a persistent guard, leave the error to the React recovery screen.
      return;
    }

    event.preventDefault?.();
    reload();
  };

  target.addEventListener("vite:preloadError", onPreloadError);
  return () => {
    target.removeEventListener("vite:preloadError", onPreloadError);
    if (timeoutId !== undefined) target.clearTimeout(timeoutId);
  };
}
