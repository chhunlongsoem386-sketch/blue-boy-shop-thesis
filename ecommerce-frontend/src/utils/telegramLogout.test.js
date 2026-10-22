// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import axios from "axios";

vi.mock("axios", () => ({ default: {
  defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn(),
  post: vi.fn(), get: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn(),
} }));

let session, draft, logoutTelegramSession, api, events;
const customer = { id: 28, name: "Customer A", email: "a@example.test", role: "customer" };
const choices = { selectedAddressId: 3, shippingMethod: "J&T Express", deliveryLocation: "Private branch", deliveryNote: "Private note", paymentMethod: "ABA" };
const emptyDraft = { customerId: 28, selectedAddressId: null, shippingMethod: "VET", deliveryLocation: "", deliveryNote: "", paymentMethod: "KHQR" };

function signIn({ token = "customer-a-token", launch = "launch-a", user = customer } = {}) {
  window.Telegram = { WebApp: { platform: "ios", initData: launch, colorScheme: "dark" } };
  localStorage.setItem("token", token);
  localStorage.setItem("user", JSON.stringify(user));
  axios.defaults.headers.common.Authorization = `Bearer ${token}`;
  session.primeTelegramSessionBinding({ initData: launch, token, account: user, user });
}

function deferredLogout() {
  let resolve, reject;
  api.post.mockImplementationOnce(() => new Promise((done, fail) => { resolve = done; reject = fail; }));
  const promise = logoutTelegramSession();
  return { promise, resolve: response => resolve(response), reject: error => reject(error) };
}

function expectCleared(result, revocation, initialGeneration) {
  expect(result).toEqual({ cleared: true, revocation, generation: session.getTelegramSessionGeneration() });
  expect(session.getTelegramSessionGeneration()).toBeGreaterThan(initialGeneration);
  expect(localStorage.getItem("token")).toBeNull();
  expect(localStorage.getItem("user")).toBeNull();
  expect(session.getTelegramSessionUser()).toBeNull();
  expect(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
  expect(draft.readTelegramCheckoutDraft()).toBeNull();
  expect(axios.defaults.headers.common.Authorization).toBeUndefined();
  expect(events.mock.calls.map(([event]) => event.type)).toEqual(["userChanged", "cartUpdated"]);
}

beforeEach(async () => {
  vi.resetModules(); vi.clearAllMocks();
  session = await import("./telegramSession");
  draft = await import("./telegramCheckoutDraft");
  ({ logoutTelegramSession } = await import("./telegramLogout"));
  api = { post: vi.fn().mockResolvedValue({ status: 200, data: { message: "Logged out" } }), get: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() };
  axios.create.mockReturnValue(api);
  signIn();
  draft.saveTelegramCheckoutDraft(choices);
  localStorage.setItem("lang", "KH");
  localStorage.setItem("bbs.theme", "dark");
  localStorage.setItem("cart", '[{"id":4,"quantity":2}]');
  localStorage.setItem("checkoutDraft", "website draft");
  sessionStorage.setItem("unrelated", "keep session preference");
  events = vi.spyOn(window, "dispatchEvent");
});

afterEach(() => {
  // Every request in this suite is mocked. Logout must never use website Axios
  // or mutate cart/address/order/link endpoints through its isolated client.
  for (const method of ["post", "get", "put", "patch", "delete"]) expect(axios[method]).not.toHaveBeenCalled();
  expect(api.put).not.toHaveBeenCalled(); expect(api.patch).not.toHaveBeenCalled(); expect(api.delete).not.toHaveBeenCalled();
  expect(api.post.mock.calls.every(([path]) => path === "/logout")).toBe(true);
  vi.restoreAllMocks();
  draft.clearTelegramCheckoutDraft(); session.clearTelegramSessionBinding();
  localStorage.clear(); sessionStorage.clear(); delete window.Telegram;
  delete axios.defaults.headers.common.Authorization;
});

it.each(["EN", "KH", "CN"])("revokes the captured token in isolation and preserves %s, theme and guest state", async lang => {
  localStorage.setItem("lang", lang);
  const initialGeneration = session.getTelegramSessionGeneration();
  const result = await logoutTelegramSession();
  expect(axios.create).toHaveBeenCalledExactlyOnceWith({ baseURL: "/api", headers: { Authorization: null }, timeout: 8000 });
  expect(api.post).toHaveBeenCalledExactlyOnceWith("/logout", {}, { headers: { Authorization: "Bearer customer-a-token" } });
  expect(api.get).not.toHaveBeenCalled();
  expectCleared(result, "confirmed", initialGeneration);
  expect(localStorage.getItem("lang")).toBe(lang);
  expect(localStorage.getItem("bbs.theme")).toBe("dark");
  expect(window.Telegram.WebApp.colorScheme).toBe("dark");
  expect(window.Telegram.WebApp.initData).toBe("launch-a");
  expect(localStorage.getItem("cart")).toBe('[{"id":4,"quantity":2}]');
  expect(localStorage.getItem("checkoutDraft")).toBe("website draft");
  expect(sessionStorage.getItem("unrelated")).toBe("keep session preference");
});

it.each([
  ["401", { response: { status: 401 } }, "unusable"],
  ["network", new Error("Private request details"), "unconfirmed"],
  ["500", { response: { status: 500, data: { message: "Private server details" } } }, "unconfirmed"],
  ["timeout", { code: "ECONNABORTED", message: "Private timeout details" }, "unconfirmed"],
])("%s completes local sign-out with an accurate revocation outcome", async (_name, failure, revocation) => {
  api.post.mockRejectedValueOnce(failure);
  const path = window.location.pathname;
  const initialGeneration = session.getTelegramSessionGeneration();
  const result = await logoutTelegramSession();
  expectCleared(result, revocation, initialGeneration);
  expect(window.location.pathname).toBe(path);
  expect(api.post).toHaveBeenCalledOnce();
  expect(JSON.stringify(result)).not.toMatch(/Private|customer-a-token/);
  expect(localStorage.getItem("lang")).toBe("KH");
  expect(localStorage.getItem("bbs.theme")).toBe("dark");
});

it("shares the pending request across duplicate logout actions and permits a later session to log out", async () => {
  const pending = deferredLogout();
  const duplicate = logoutTelegramSession();
  expect(api.post).toHaveBeenCalledOnce();
  expect(localStorage.getItem("token")).toBe("customer-a-token");
  expect(session.getTelegramSessionUser()).toEqual(customer);
  expect(events).not.toHaveBeenCalled();
  pending.resolve({ status: 200 });
  const [first, second] = await Promise.all([pending.promise, duplicate]);
  expect(first).toEqual(second);
  expect(first.cleared).toBe(true);
  expect(events).toHaveBeenCalledTimes(2);
  signIn({ token: "next-session-token" });
  expect((await logoutTelegramSession()).cleared).toBe(true);
  expect(api.post).toHaveBeenCalledTimes(2);
  expect(api.post.mock.calls[1][2]).toEqual({ headers: { Authorization: "Bearer next-session-token" } });
});

it("clears a stale local user and draft without requesting revocation when no token remains", async () => {
  localStorage.removeItem("token");
  delete axios.defaults.headers.common.Authorization;
  const initialGeneration = session.getTelegramSessionGeneration();
  expectCleared(await logoutTelegramSession(), "unusable", initialGeneration);
  expect(axios.create).not.toHaveBeenCalled();
  expect(api.post).not.toHaveBeenCalled();
});

it("does not claim confirmed revocation for an unexpected successful response status", async () => {
  api.post.mockResolvedValueOnce({ status: 202 });
  const initialGeneration = session.getTelegramSessionGeneration();
  expectCleared(await logoutTelegramSession(), "unconfirmed", initialGeneration);
});

it.each(["success", "401", "network"])("late old-session %s cannot erase the newer token, binding, draft or global header", async outcome => {
  const pending = deferredLogout();
  session.clearTelegramSessionBinding();
  const nextUser = { ...customer, id: 29, name: "Customer B", email: "b@example.test" };
  signIn({ token: "customer-b-token", launch: "launch-b", user: nextUser });
  const nextDraft = draft.saveTelegramCheckoutDraft({ selectedAddressId: 9, shippingMethod: "VET", deliveryLocation: "B branch", deliveryNote: "B note", paymentMethod: "KHQR" });
  const nextGeneration = session.getTelegramSessionGeneration();
  const storedDraft = sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY);
  if (outcome === "success") pending.resolve({ status: 200 });
  else pending.reject(outcome === "401" ? { response: { status: 401 } } : new Error("offline"));
  const result = await pending.promise;
  expect(result.cleared).toBe(false);
  expect(result.revocation).toBe(outcome === "success" ? "confirmed" : outcome === "401" ? "unusable" : "unconfirmed");
  expect(localStorage.getItem("token")).toBe("customer-b-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(nextUser);
  expect(session.getTelegramSessionUser()).toEqual(nextUser);
  expect(session.getTelegramSessionGeneration()).toBe(nextGeneration);
  expect(draft.readTelegramCheckoutDraft()).toEqual(nextDraft);
  expect(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY)).toBe(storedDraft);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer customer-b-token");
  expect(events).not.toHaveBeenCalled();
});

it("a new binding generation with the same token prevents old logout cleanup", async () => {
  const pending = deferredLogout();
  session.clearTelegramSessionBinding();
  signIn();
  const nextDraft = draft.saveTelegramCheckoutDraft({ ...choices, selectedAddressId: 8, deliveryNote: "New session note" });
  const nextGeneration = session.getTelegramSessionGeneration();
  pending.resolve({ status: 200 });
  expect((await pending.promise).cleared).toBe(false);
  expect(localStorage.getItem("token")).toBe("customer-a-token");
  expect(session.getTelegramSessionUser()).toEqual(customer);
  expect(session.getTelegramSessionGeneration()).toBe(nextGeneration);
  expect(draft.readTelegramCheckoutDraft()).toEqual(nextDraft);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer customer-a-token");
  expect(events).not.toHaveBeenCalled();
});

it("a changed stored token alone prevents old logout cleanup", async () => {
  const initialGeneration = session.getTelegramSessionGeneration();
  const pending = deferredLogout();
  // Keep the launch and binding generation unchanged to isolate the token guard.
  localStorage.setItem("token", "replacement-token");
  localStorage.setItem("user", JSON.stringify({ ...customer, name: "New login" }));
  axios.defaults.headers.common.Authorization = "Bearer replacement-token";
  const storedDraft = sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY);
  pending.resolve({ status: 200 });
  expect((await pending.promise).cleared).toBe(false);
  expect(localStorage.getItem("token")).toBe("replacement-token");
  expect(JSON.parse(localStorage.getItem("user")).name).toBe("New login");
  expect(session.getTelegramSessionGeneration()).toBe(initialGeneration);
  expect(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY)).toBe(storedDraft);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer replacement-token");
  expect(events).not.toHaveBeenCalled();
});

it("a changed Telegram launch prevents old logout from clearing its replacement session", async () => {
  const pending = deferredLogout();
  signIn({ launch: "new-launch" });
  const nextDraft = draft.saveTelegramCheckoutDraft({ ...choices, deliveryLocation: "New launch branch" });
  const nextGeneration = session.getTelegramSessionGeneration();
  pending.resolve({ status: 200 });
  expect((await pending.promise).cleared).toBe(false);
  expect(localStorage.getItem("token")).toBe("customer-a-token");
  expect(session.getTelegramSessionUser()).toEqual(customer);
  expect(session.getTelegramSessionGeneration()).toBe(nextGeneration);
  expect(draft.readTelegramCheckoutDraft()).toEqual(nextDraft);
  expect(events).not.toHaveBeenCalled();
});

it("removes a matching local session without deleting an unrelated global Authorization header", async () => {
  axios.defaults.headers.common.Authorization = "Bearer unrelated-header-token";
  expect((await logoutTelegramSession()).cleared).toBe(true);
  expect(localStorage.getItem("token")).toBeNull();
  expect(localStorage.getItem("user")).toBeNull();
  expect(session.getTelegramSessionUser()).toBeNull();
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer unrelated-header-token");
  expect(api.post.mock.calls[0][2]).toEqual({ headers: { Authorization: "Bearer customer-a-token" } });
});

it("allows a different token to log out while the previous token's revocation is still pending", async () => {
  const old = deferredLogout();
  session.clearTelegramSessionBinding();
  signIn({ token: "customer-b-token", user: { ...customer, id: 29, email: "b@example.test" } });
  const next = deferredLogout();
  const duplicate = logoutTelegramSession();
  expect(api.post).toHaveBeenCalledTimes(2);
  expect(api.post.mock.calls.map(([, , config]) => config.headers.Authorization)).toEqual(["Bearer customer-a-token", "Bearer customer-b-token"]);
  old.resolve({ status: 200 });
  expect((await old.promise).cleared).toBe(false);
  expect(localStorage.getItem("token")).toBe("customer-b-token");
  next.resolve({ status: 200 });
  expect((await next.promise).cleared).toBe(true);
  expect(await duplicate).toEqual(await next.promise);
  expect(localStorage.getItem("token")).toBeNull();
  expect(events).toHaveBeenCalledTimes(2);
});

it.each([false, true])("clears in-memory checkout fallback even if sessionStorage removal is blocked: %s", async blockedRemoval => {
  const originalSet = Storage.prototype.setItem;
  const originalRemove = Storage.prototype.removeItem;
  const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (key, value) {
    if (this === sessionStorage && key === draft.TELEGRAM_CHECKOUT_DRAFT_KEY) throw new Error("full storage");
    return originalSet.call(this, key, value);
  });
  draft.saveTelegramCheckoutDraft({ ...choices, selectedAddressId: 99, deliveryNote: "Fallback-only private note" });
  expect(draft.readTelegramCheckoutDraft().selectedAddressId).toBe(99);
  const remove = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(function (key) {
    if (blockedRemoval && this === sessionStorage && key === draft.TELEGRAM_CHECKOUT_DRAFT_KEY) throw new Error("blocked removal");
    return originalRemove.call(this, key);
  });
  expect((await logoutTelegramSession()).cleared).toBe(true);
  expect(draft.readTelegramCheckoutDraft()).toBeNull();
  signIn({ token: "new-login-token" });
  // Even while persisted removal is blocked, no old selection or note resurfaces.
  expect(draft.readTelegramCheckoutDraft()).toEqual(emptyDraft);
  set.mockRestore(); remove.mockRestore();
  expect(draft.readTelegramCheckoutDraft()).toEqual(emptyDraft);
  expect(sessionStorage.getItem(draft.TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
});

it("same-customer login can retrieve the intact mocked server cart after logout without relinking", async () => {
  const serverCart = [{ id: 4, quantity: 2, product: { id: 12, name: "Saved shirt" } }];
  const originalCart = JSON.stringify(serverCart);
  const validTokens = new Set(["customer-a-token"]);
  api.post.mockImplementation(async (path, _body, config) => {
    expect(path).toBe("/logout");
    validTokens.delete(config.headers.Authorization.replace("Bearer ", ""));
    return { status: 200 };
  });
  api.get.mockImplementation(async (path, config) => {
    expect(path).toBe("/cart");
    expect(validTokens.has(config.headers.Authorization.replace("Bearer ", ""))).toBe(true);
    return { data: serverCart };
  });
  const before = await api.get("/cart", { headers: { Authorization: "Bearer customer-a-token" } });
  expect((await logoutTelegramSession()).cleared).toBe(true);
  expect(validTokens.has("customer-a-token")).toBe(false);
  validTokens.add("new-login-token");
  signIn({ token: "new-login-token" });
  const token = await session.verifyTelegramSession(api);
  const after = await api.get("/cart", { headers: { Authorization: `Bearer ${token}` } });
  expect(after.data).toEqual(before.data);
  expect(JSON.stringify(serverCart)).toBe(originalCart);
  expect(draft.readTelegramCheckoutDraft()).toEqual(emptyDraft);
  expect(api.post).toHaveBeenCalledOnce();
});
