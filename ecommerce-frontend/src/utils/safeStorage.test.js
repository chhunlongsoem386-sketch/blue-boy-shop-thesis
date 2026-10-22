// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { safeLocalStorageGet, safeLocalStorageSet, safeLocalStorageRemove } from "./safeStorage.js";

afterEach(() => { vi.restoreAllMocks(); for (const key of ["token", "user", "lang"]) safeLocalStorageRemove(key); localStorage.clear(); });
it.each(["token", "user", "lang"])("a failed %s read returns no cached value", key => {
  localStorage.setItem(key, "old-value");
  expect(safeLocalStorageGet(key)).toBe("old-value");
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
  expect(safeLocalStorageGet(key)).toBeNull();
});
it("handles an unavailable storage property without throwing", () => {
  vi.spyOn(window, "localStorage", "get").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
  expect(safeLocalStorageGet("token")).toBeNull();
  expect(() => safeLocalStorageRemove("token")).not.toThrow();
});
it("normal storage operations retain native behavior", () => {
  safeLocalStorageSet("lang", "CN"); expect(localStorage.getItem("lang")).toBe("CN");
  safeLocalStorageRemove("lang"); expect(safeLocalStorageGet("lang")).toBeNull();
});
it("only an explicit failed write creates a temporary fallback, not an old read", () => {
  localStorage.setItem("token", "old");
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("quota", "QuotaExceededError"); });
  safeLocalStorageSet("token", "new-server-token");
  expect(safeLocalStorageGet("token")).toBe("new-server-token");
  expect(localStorage.getItem("token")).toBe("old");
  safeLocalStorageRemove("token"); expect(safeLocalStorageGet("token")).toBeNull();
});
it("a failed removal hides both memory and stale persisted credentials", () => {
  localStorage.setItem("token", "old");
  vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
  safeLocalStorageRemove("token");
  expect(safeLocalStorageGet("token")).toBeNull();
  expect(localStorage.getItem("token")).toBe("old");
});
it("a later successful write replaces the temporary value", () => {
  const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
  safeLocalStorageSet("user", "temporary"); write.mockRestore();
  safeLocalStorageSet("user", "new");
  expect(localStorage.getItem("user")).toBe("new"); expect(safeLocalStorageGet("user")).toBe("new");
});
