// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import App from "./App";
import { ThemeProvider } from "./context/ThemeContext";
import TelegramStartupErrorBoundary from "./components/TelegramStartupErrorBoundary";
import { safeLocalStorageGet, safeLocalStorageRemove } from "./utils/safeStorage.js";
import { getTelegramSessionUser, clearTelegramSessionBinding } from "./utils/telegramSession";
import { logoutTelegramSession } from "./utils/telegramLogout";
import langData from "./lang";
import axios from "axios";
vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn() } }));
const early = readFileSync("index.html", "utf8").match(/<script id="bbs-startup-diagnostics">([\s\S]*?)<\/script>/)[1];
const user = { id: 27, role: "customer", name: "Customer", email: "customer@example.test" };
let post, get, linked, registrations;
beforeEach(() => {
  vi.clearAllMocks(); linked = false; registrations = [];
  window.history.replaceState({}, "", "/telegram-app");
  const add = window.addEventListener.bind(window);
  vi.spyOn(window, "addEventListener").mockImplementation((...args) => { registrations.push(args); add(...args); });
  window.eval(early);
  window.Telegram = { WebApp: { initData: "signed-launch", initDataUnsafe: {}, platform: "tdesktop", colorScheme: "dark", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  post = vi.fn(async url => {
    if (url.endsWith("/validate")) return { data: { valid: true } };
    if (url.endsWith("/link-status")) return { data: { valid: true, linked, account: user } };
    if (url.endsWith("/login")) return { data: { token: "server-token", user, expires_at: new Date(Date.now() + 3600000).toISOString() } };
    if (url === "/logout") return { status: 200 };
    if (url.endsWith("/restore-session")) return { data: { restored: true, user } };
    throw new Error("Unexpected API");
  });
  get = vi.fn(async url => ({ data: url === "/me" ? user : url === "/me/recoverable-payment" ? { recoverable_payment: null } : [] }));
  axios.create.mockReturnValue({ post, get });
});
afterEach(() => {
  cleanup(); for (const args of registrations) window.removeEventListener(...args);
  vi.restoreAllMocks(); for (const key of ["token", "user", "lang"]) safeLocalStorageRemove(key);
  localStorage.clear(); sessionStorage.clear(); clearTelegramSessionBinding(); delete axios.defaults.headers.common.Authorization;
  delete window.Telegram; delete window.__BBS_STARTUP_STAGE__; delete window.__BBS_STARTUP_DIAGNOSTICS__;
  window.history.replaceState({}, "", "/");
});
function start() {
  return render(<TelegramStartupErrorBoundary><ThemeProvider><App /></ThemeProvider></TelegramStartupErrorBoundary>, { onCaughtError: () => {} });
}
async function unlinked() {
  await screen.findByRole("button", { name: langData.KH.googleContinue });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument(); expect(window.__BBS_STARTUP_STAGE__).toBe("READY");
  expect(getTelegramSessionUser()).toBeNull();
  expect(post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/validate", "/telegram-mini-app/link-status"]);
}
it.each(["lang", "token", "user", "all"])("actual App renders safely when %s storage reads throw", async failedKey => {
  const original = Storage.prototype.getItem;
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (key) {
    if (failedKey === "all" || key === failedKey) throw new DOMException("blocked", "SecurityError");
    return original.call(this, key);
  });
  start(); await unlinked();
  expect(screen.getByRole("combobox")).toHaveTextContent("KH");
});
it("sessionStorage property denial and malformed pending state cannot crash entry", async () => {
  vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
  start(); await unlinked();
});
it.each(["ready missing", "ready throws", "onEvent missing", "onEvent throws", "offEvent missing", "offEvent throws"])("actual App tolerates %s including cleanup", async failure => {
  const [method, type] = failure.split(" ");
  window.Telegram.WebApp[method] = type === "missing" ? undefined : () => { throw new Error("unsupported"); };
  const view = start(); await unlinked();
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  expect(() => view.unmount()).not.toThrow();
});
it("verified login, Shop and logout work in memory when storage writes fail", async () => {
  linked = true;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
  start();
  fireEvent.click(await screen.findByRole("button", { name: langData.KH.telegramContinueToShop }));
  await waitFor(() => expect(window.location.pathname).toBe("/telegram-app/shop"));
  expect(get).toHaveBeenCalledWith("/me", { headers: { Authorization: "Bearer server-token" } });
  expect(getTelegramSessionUser()).toEqual(user);
  expect(localStorage.getItem("token")).toBeNull(); expect(safeLocalStorageGet("token")).toBe("server-token");
  await act(async () => { await logoutTelegramSession(); });
  expect(post).toHaveBeenCalledWith("/logout", {}, { headers: { Authorization: "Bearer server-token" } });
  expect(safeLocalStorageGet("token")).toBeNull(); expect(getTelegramSessionUser()).toBeNull();
});
it("a failed server verification cannot establish a memory-backed session", async () => {
  linked = true;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
  get.mockRejectedValue({ response: { status: 401 } });
  start(); fireEvent.click(await screen.findByRole("button", { name: langData.KH.telegramContinueToShop }));
  await waitFor(() => expect(get).toHaveBeenCalled());
  await waitFor(() => expect(safeLocalStorageGet("token")).toBeNull());
  expect(getTelegramSessionUser()).toBeNull(); expect(window.location.pathname).toBe("/telegram-app");
});
it("a failed user cache write does not invalidate an independently verified restore", async () => {
  localStorage.setItem("token", "stored-token");
  const original = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (key, value) {
    if (key === "user") throw new DOMException("quota", "QuotaExceededError");
    return original.call(this, key, value);
  });
  start(); await waitFor(() => expect(window.location.pathname).toBe("/telegram-app/shop"));
  expect(post).toHaveBeenCalledWith("/telegram-mini-app/restore-session", { init_data: "signed-launch" }, { headers: { Authorization: "Bearer stored-token" } });
  expect(getTelegramSessionUser()).toEqual(user);
  expect(post.mock.calls.some(([url]) => url.endsWith("/login"))).toBe(false);
});

it("opens the Admin Payments route through existing Admin authorization", async () => {
  const admin = { id: 1, name: "Admin", email: "admin@example.test", role: "admin" };
  window.history.replaceState({}, "", "/admin/payments");
  localStorage.setItem("token", "test-admin-token");
  localStorage.setItem("user", JSON.stringify(admin));
  localStorage.setItem("lang", "EN");
  axios.get = vi.fn(async (url) => ({ data: url === "/me" ? admin : {
    data: [], meta: { total: 0, last_page: 1 }, summary: { total_attempts: 0, approved: 0, pending_processing: 0, failed: 0 },
  } }));
  start();
  expect(await screen.findAllByRole("heading", { name: "Payments" })).toHaveLength(2);
  expect(await screen.findByText(langData.EN.adminPayments.empty)).toBeInTheDocument();
  expect(axios.get).toHaveBeenCalledWith("/me");
  expect(axios.get).toHaveBeenCalledWith("/admin/payments", { params: { page: 1 } });
});
