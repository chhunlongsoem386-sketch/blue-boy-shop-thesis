// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearStaleChunkRecovery,
  installStaleChunkRecovery,
  STALE_CHUNK_RECOVERY_KEY,
  STALE_CHUNK_RECOVERY_TTL_MS,
} from "./staleChunkRecovery";

let storage;
let reload;
let cleanup;
let now;

function dispatchPreloadError() {
  const event = new Event("vite:preloadError", { cancelable: true });
  window.dispatchEvent(event);
  return event;
}

beforeEach(() => {
  vi.useFakeTimers();
  storage = new Map();
  const mockStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  };
  reload = vi.fn();
  now = vi.fn(() => 1_000_000);
  cleanup = installStaleChunkRecovery({ target: window, storage: mockStorage, now, reload });
});

afterEach(() => {
  cleanup?.();
  vi.useRealTimers();
  window.sessionStorage.clear();
});

describe("Vite stale-chunk recovery", () => {
  it("prevents the preload error and reloads once", () => {
    const event = dispatchPreloadError();
    expect(event.defaultPrevented).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
    expect(storage.get(STALE_CHUNK_RECOVERY_KEY)).toBe(String(now()));
  });

  it("does not reload repeatedly during the same recovery cycle", () => {
    dispatchPreloadError();
    const repeatedEvent = dispatchPreloadError();
    expect(reload).toHaveBeenCalledOnce();
    expect(repeatedEvent.defaultPrevented).toBe(false);
  });

  it("lets the recovery boundary handle the error if session storage is unavailable", () => {
    cleanup();
    const unavailableStorage = {
      getItem: () => null,
      setItem: () => { throw new DOMException("blocked", "SecurityError"); },
      removeItem: vi.fn(),
    };
    cleanup = installStaleChunkRecovery({ target: window, storage: unavailableStorage, now, reload });

    const event = dispatchPreloadError();

    expect(event.defaultPrevented).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("does not reload for ordinary runtime or API error events", () => {
    window.dispatchEvent(new ErrorEvent("error", { message: "ordinary error" }));
    window.dispatchEvent(new Event("unhandledrejection"));
    expect(reload).not.toHaveBeenCalled();
    expect(storage.has(STALE_CHUNK_RECOVERY_KEY)).toBe(false);
  });

  it("clears the recovery guard after the safe bootstrap timeout", () => {
    storage.set(STALE_CHUNK_RECOVERY_KEY, String(now() - 100));
    cleanup();
    cleanup = installStaleChunkRecovery({ target: window, storage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: key => storage.delete(key),
    }, now, reload });
    expect(storage.has(STALE_CHUNK_RECOVERY_KEY)).toBe(true);
    vi.advanceTimersByTime(STALE_CHUNK_RECOVERY_TTL_MS);
    expect(storage.has(STALE_CHUNK_RECOVERY_KEY)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("supports explicit guard cleanup", () => {
    dispatchPreloadError();
    clearStaleChunkRecovery({ removeItem: key => storage.delete(key) });
    expect(storage.has(STALE_CHUNK_RECOVERY_KEY)).toBe(false);
  });
});
