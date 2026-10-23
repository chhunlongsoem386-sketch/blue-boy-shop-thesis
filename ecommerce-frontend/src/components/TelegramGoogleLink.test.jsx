// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { StrictMode } from "react";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import axios from "axios";
import { renderRegistration } from "../testUtils/telegramRegistration";
import { changeLanguage, render as renderLanguage } from "../testUtils/telegramLanguage";
import TelegramMiniApp from "../pages/TelegramMiniApp";
import { clearTelegramGooglePending, saveTelegramGooglePending, TELEGRAM_GOOGLE_PENDING_KEY } from "../utils/telegramGoogleLink";
import { clearTelegramSessionBinding, getTelegramSessionUser } from "../utils/telegramSession";
import langData from "../lang";

vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn() } }));
const t = langData.EN;
const user = { id: 28, name: "Google Customer", email: "customer@gmail.com", role: "customer", email_verified_at: "2026-01-01" };
const account = { name: user.name, email: user.email };
const initial = { challenge_id: "a".repeat(64), challenge_secret: "b".repeat(64), expires_in: 900, browser_start_url: `https://api-bbs.teamkh.com/auth/google/telegram/${"a".repeat(64)}` };
let post, get, start, status, confirm, login, linked, listeners, webApp;
beforeEach(() => {
  vi.stubEnv("VITE_TELEGRAM_GOOGLE_LINK_ORIGIN", "https://api-bbs.teamkh.com");
  linked = false; listeners = new Map();
  webApp = { initData: "fresh-signed-launch", platform: "tdesktop", colorScheme: "dark", initDataUnsafe: {}, ready: vi.fn(), openLink: vi.fn(),
    onEvent: vi.fn((name, fn) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); }),
    offEvent: vi.fn((name, fn) => listeners.get(name)?.delete(fn)) };
  window.Telegram = { WebApp: webApp };
  start = vi.fn().mockResolvedValue({ status: 201, data: initial });
  status = vi.fn().mockResolvedValue({ data: { status: "pending" } });
  confirm = vi.fn().mockImplementation(() => { linked = true; return Promise.resolve({ data: { linked: true } }); });
  get = vi.fn().mockResolvedValue({ data: user });
  login = vi.fn().mockResolvedValue({ data: { token: "login-only-token", user, expires_at: new Date(Date.now() + 86400000).toISOString() } });
  post = vi.fn((url, payload) => {
    if (url === "/telegram-mini-app/validate") return Promise.resolve({ data: { valid: true } });
    if (url === "/telegram-mini-app/link-status") return Promise.resolve({ data: { valid: true, linked, account: linked ? account : undefined } });
    if (url === "/telegram-mini-app/google-link/start") return start(payload);
    if (url === "/telegram-mini-app/google-link/status") return status(payload);
    if (url === "/telegram-mini-app/google-link/confirm") return confirm(payload);
    if (url === "/telegram-mini-app/login") return login(payload);
    throw new Error("Unexpected endpoint");
  });
  axios.create.mockReturnValue({ post, get });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); clearTelegramGooglePending(); clearTelegramSessionBinding(); localStorage.clear(); sessionStorage.clear(); delete window.Telegram; delete axios.defaults.headers.common.Authorization; vi.clearAllMocks(); });
const credentials = () => ({ init_data: webApp.initData, challenge_id: initial.challenge_id, challenge_secret: initial.challenge_secret });
async function begin(path = "/telegram-app") {
  const view = renderRegistration(path);
  if (path.state?.telegramConnectExisting) fireEvent.click(await screen.findByRole("button", { name: t.back }));
  fireEvent.click(await screen.findByRole("button", { name: t.googleContinue }));
  await waitFor(() => expect(screen.getByRole("button", { name: t.telegramGoogleCheckStatus })).not.toBeDisabled());
  await waitFor(() => expect(status).toHaveBeenCalledTimes(1)); // Restored entry after saving the non-secret return hint.
  await waitFor(() => expect(screen.getByRole("button", { name: t.telegramGoogleCheckStatus })).not.toBeDisabled());
  return view;
}
async function completed() {
  await begin(); status.mockResolvedValue({ data: { status: "google_completed", account } });
  fireEvent.click(screen.getByRole("button", { name: t.telegramGoogleCheckStatus }));
  await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
}
function noLogin() {
  expect(post.mock.calls.some(([url]) => url === "/telegram-mini-app/login")).toBe(false);
  expect(get).not.toHaveBeenCalled(); expect(localStorage.getItem("token")).toBeNull();
}

it("preserves all unlinked choices and exposes Google only after strict bootstrap", async () => {
  renderRegistration("/telegram-app");
  expect(await screen.findByRole("button", { name: t.googleContinue })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: t.telegramConnectExistingAccount })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: t.createAccountTitle })).toHaveAttribute("href", "/telegram-app/register");
  expect(screen.getByRole("link", { name: t.browseProductsAction })).toBeInTheDocument();
  expect(start).not.toHaveBeenCalled(); noLogin();
});
it("starts once, stores only allowed metadata, opens the allowlisted external URL and never leaks secrets", async () => {
  let resolve; start.mockImplementation(() => new Promise(done => { resolve = done; }));
  renderRegistration("/telegram-app");
  const button = await screen.findByRole("button", { name: t.googleContinue });
  fireEvent.click(button); fireEvent.click(button);
  expect(start).toHaveBeenCalledExactlyOnceWith({ init_data: webApp.initData, locale: "en" });
  expect(screen.getByRole("button", { name: t.telegramGoogleStarting })).toBeDisabled();
  await act(async () => resolve({ status: 201, data: { ...initial, token: "ignore", account } }));
  await screen.findByText(t.telegramGoogleWaiting);
  expect(webApp.openLink).toHaveBeenCalledExactlyOnceWith(initial.browser_start_url);
  const stored = JSON.parse(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY));
  expect(stored).toEqual({ challenge_id: initial.challenge_id, challenge_secret: initial.challenge_secret, expires_at: expect.any(Number) });
  expect(localStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).toBeNull();
  expect(document.body.innerHTML).not.toContain(initial.challenge_secret);
  expect(screen.getByTestId("registration-location")).not.toHaveTextContent(initial.challenge_secret);
  expect(screen.getByTestId("registration-location")).toHaveTextContent('"telegramGooglePending":true');
  expect(axios.create).toHaveBeenCalledWith(expect.objectContaining({ headers: { Authorization: null } }));
  expect(confirm).not.toHaveBeenCalled(); noLogin();
});
it("activation and manual checks use current launch and exact credentials without linking", async () => {
  await begin(); const before = status.mock.calls.length;
  let resolve; status.mockImplementation(() => new Promise(done => { resolve = done; }));
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 3001);
  act(() => { for (const fn of listeners.get("activated")) { fn(); fn(); } });
  expect(status).toHaveBeenCalledTimes(before + 1);
  expect(status).toHaveBeenLastCalledWith(credentials());
  await act(async () => resolve({ data: { status: "pending" } }));
  expect(screen.getByText(t.telegramGoogleWaiting)).toBeInTheDocument();
  status.mockResolvedValue({ data: { status: "pending" } });
  fireEvent.click(screen.getByRole("button", { name: t.telegramGoogleCheckStatus }));
  await waitFor(() => expect(status).toHaveBeenCalledTimes(before + 2));
  expect(confirm).not.toHaveBeenCalled(); noLogin();
});
it("automatically confirms once after activation and refreshes link status before authenticated Shop", async () => {
  await begin(); let resolve;
  confirm.mockImplementation(() => new Promise(done => { resolve = done; }));
  status.mockResolvedValue({ data: { status: "google_completed", account } });
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 3001);
  act(() => { for (const fn of listeners.get("activated")) { fn(); fn(); } });
  await screen.findByText(t.telegramGoogleFinishing);
  await waitFor(() => expect(confirm).toHaveBeenCalledExactlyOnceWith(credentials()));
  expect(document.querySelector(".telegram-mini-app__google-link button")).toBeNull();
  linked = true; await act(async () => resolve({ data: { linked: true } }));
  await screen.findByText("Public catalog destination");
  expect(screen.queryByText(t.telegramAccountConnected)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: t.telegramGoogleConfirm })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: t.backToShop })).not.toBeInTheDocument();
  expect(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).toBeNull();
  expect(post.mock.calls.filter(([url]) => url.endsWith("/link-status"))).toHaveLength(3);
  expect(login).toHaveBeenCalledExactlyOnceWith({ init_data: webApp.initData });
  expect(get).toHaveBeenCalledExactlyOnceWith("/me", { headers: { Authorization: "Bearer login-only-token" } });
  expect(getTelegramSessionUser()).toEqual(user);
  expect(localStorage.getItem("token")).toBe("login-only-token");
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer login-only-token");
  expect(screen.queryByRole("button", { name: t.telegramContinueToShop })).not.toBeInTheDocument();
  expect(screen.queryByText(t.telegramContinueToBbs)).not.toBeInTheDocument();
});
it("keeps the intended product destination through automatic Google connection", async () => {
  webApp.initDataUnsafe.start_param = "product_49";
  await begin({ pathname: "/telegram-app", state: { telegramConnectExisting: true } });
  status.mockResolvedValue({ data: { status: "google_completed", account } });
  fireEvent.click(screen.getByRole("button", { name: t.telegramGoogleCheckStatus }));
  await screen.findByText("Product destination");
  expect(screen.getByTestId("registration-location")).toHaveTextContent("/telegram-app/product/49");
  expect(getTelegramSessionUser()).toEqual(user); expect(login).toHaveBeenCalledTimes(1);
});
it("restarts an expired intent using completely new credentials", async () => {
  await begin(); status.mockResolvedValue({ data: { status: "expired" } });
  fireEvent.click(screen.getByRole("button", { name: t.telegramGoogleCheckStatus }));
  await screen.findByText(t.telegramGoogleExpired);
  expect(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).toBeNull();
  const next = { ...initial, challenge_id: "c".repeat(64), challenge_secret: "d".repeat(64), browser_start_url: `https://api-bbs.teamkh.com/auth/google/telegram/${"c".repeat(64)}` };
  start.mockResolvedValue({ status: 201, data: next });
  fireEvent.click(screen.getByRole("button", { name: t.telegramGoogleTryAgain }));
  await screen.findByText(t.telegramGoogleWaiting);
  expect(start).toHaveBeenCalledTimes(2);
  expect(JSON.parse(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).challenge_secret).toBe(next.challenge_secret);
  expect(confirm).not.toHaveBeenCalled(); noLogin();
});
it("unmount ignores an old in-flight status without confirming", async () => {
  const view = await begin(); let resolve; status.mockImplementation(() => new Promise(done => { resolve = done; }));
  fireEvent.click(screen.getByRole("button", { name: t.telegramGoogleCheckStatus }));
  view.unmount();
  await act(async () => resolve({ data: { status: "google_completed", account } }));
  expect(screen.queryByRole("button", { name: t.telegramGoogleConfirm })).not.toBeInTheDocument();
  expect(confirm).not.toHaveBeenCalled(); noLogin();
});
it("reports conflicts without transfer controls or leaking backend messages", async () => {
  confirm.mockRejectedValue({ response: { status: 409, data: { code: "telegramGoogleConflict", message: "private role details" } } });
  await completed();
  await screen.findByText(t.telegramGoogleConflict);
  expect(screen.queryByText("private role details")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /transfer|replace/i })).not.toBeInTheDocument();
  expect(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).toBeNull(); noLogin();
});
it("lost context reports restart guidance even after a full entry remount", async () => {
  const view = await begin(); view.unmount(); clearTelegramGooglePending();
  renderRegistration({ pathname: "/telegram-app", state: { telegramGooglePending: true } });
  await screen.findByText(t.telegramGoogleLost);
  expect(screen.getByRole("button", { name: t.telegramGoogleTryAgain })).toBeInTheDocument();
  expect(confirm).not.toHaveBeenCalled(); noLogin();
});
it("network failure preserves credentials and Retry repeats only status", async () => {
  await begin(); const raw = sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY);
  status.mockRejectedValueOnce(new Error("offline"));
  fireEvent.click(screen.getByRole("button", { name: t.telegramGoogleCheckStatus }));
  await screen.findByText(t.telegramGoogleNetwork);
  expect(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).toBe(raw);
  const before = status.mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: t.retry }));
  await waitFor(() => expect(status).toHaveBeenCalledTimes(before + 1));
  expect(start).toHaveBeenCalledTimes(1); expect(confirm).not.toHaveBeenCalled(); noLogin();
});
it("an uncertain committed confirm stops at consumed status without logging in or resubmitting", async () => {
  confirm.mockImplementation(() => { linked = true; status.mockResolvedValue({ data: { status: "consumed" } }); return Promise.reject(new Error("response lost")); });
  await completed();
  await screen.findByText(t.telegramGoogleLost);
  expect(confirm).toHaveBeenCalledTimes(1); expect(status).toHaveBeenCalledTimes(3); noLogin();
});
it("an uncertain uncommitted confirm never automatically resubmits on status or activation", async () => {
  confirm.mockRejectedValueOnce({ response: { status: 503 } });
  await completed();
  await waitFor(() => expect(status).toHaveBeenCalledTimes(3));
  fireEvent.click(await screen.findByRole("button", { name: t.retry }));
  await waitFor(() => expect(status).toHaveBeenCalledTimes(4));
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: t.telegramGoogleConfirm })).not.toBeInTheDocument();
  noLogin();
});
it("consumed without a verifiable current link shows restart guidance", async () => {
  await begin(); status.mockResolvedValue({ data: { status: "consumed" } });
  fireEvent.click(screen.getByRole("button", { name: t.telegramGoogleCheckStatus }));
  await screen.findByText(t.telegramGoogleLost);
  expect(screen.queryByRole("button", { name: t.telegramContinueToShop })).not.toBeInTheDocument(); noLogin();
});
it("stale launch at confirm shows reopen guidance without retrying linking", async () => {
  confirm.mockRejectedValue({ response: { status: 401, data: { code: "telegramGoogleLaunchInvalid" } } });
  await completed();
  await screen.findByText(t.telegramGoogleReopenCompleted);
  expect(confirm).toHaveBeenCalledTimes(1); expect(status).toHaveBeenCalledTimes(2); noLogin();
});
it("language and theme updates preserve intent and resolved account without requests", async () => {
  confirm.mockImplementation(() => new Promise(() => {}));
  await completed(); const before = post.mock.calls.length; const stored = sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY);
  for (const code of ["KH", "CN", "EN"]) {
    changeLanguage(code);
    expect(screen.getByText(langData[code].telegramGoogleFinishing)).toBeInTheDocument();
    expect(document.querySelector(".telegram-mini-app__google-link button")).toBeNull();
  }
  act(() => { webApp.colorScheme = "light"; for (const fn of listeners.get("themeChanged")) fn(); });
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "light");
  expect(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).toBe(stored); expect(post).toHaveBeenCalledTimes(before); noLogin();
});
it("public browsing unmounts the activation listener without linking", async () => {
  await begin(); fireEvent.click(screen.getByRole("link", { name: t.browseProductsAction }));
  await screen.findByText("Public catalog destination");
  expect(listeners.get("activated").size).toBe(0); expect(confirm).not.toHaveBeenCalled();
  expect(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).toBeNull(); noLogin();
});
it("restores stored intent after reload and avoids duplicate listeners/requests under StrictMode", async () => {
  saveTelegramGooglePending(initial);
  const view = renderLanguage(<StrictMode><MemoryRouter initialEntries={["/telegram-app"]}><Routes><Route path="/telegram-app" element={<TelegramMiniApp />} /></Routes></MemoryRouter></StrictMode>);
  await waitFor(() => expect(screen.getByRole("button", { name: t.telegramGoogleCheckStatus })).not.toBeDisabled());
  expect(status).toHaveBeenCalledTimes(1); expect(listeners.get("activated").size).toBe(1);
  view.unmount(); expect(listeners.get("activated").size).toBe(0); noLogin();
});
it("rejects an unsafe browser URL without opening it or storing secrets", async () => {
  start.mockResolvedValue({ status: 201, data: { ...initial, browser_start_url: "https://attacker.test/?secret=" + initial.challenge_secret } });
  renderRegistration("/telegram-app"); fireEvent.click(await screen.findByRole("button", { name: t.googleContinue }));
  await screen.findByText(t.telegramGoogleUnavailable);
  expect(screen.queryByText(t.telegramGoogleNetwork)).not.toBeInTheDocument();
  expect(webApp.openLink).not.toHaveBeenCalled(); expect(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).toBeNull(); noLogin();
});

it.each([undefined, "http://api-bbs.teamkh.com", "https://api-bbs.teamkh.com/unexpected"])("fails closed with safe translated configuration guidance for %s", async configured => {
  vi.stubEnv("VITE_TELEGRAM_GOOGLE_LINK_ORIGIN", configured);
  renderRegistration("/telegram-app");
  fireEvent.click(await screen.findByRole("button", { name: t.googleContinue }));
  await screen.findByText(t.telegramGoogleUnavailable);
  for (const code of ["KH", "CN", "EN"]) {
    changeLanguage(code);
    expect(screen.getByText(langData[code].telegramGoogleUnavailable)).toBeInTheDocument();
    expect(screen.queryByText(langData[code].telegramGoogleNetwork)).not.toBeInTheDocument();
  }
  expect(webApp.openLink).not.toHaveBeenCalled();
  expect(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).toBeNull();
  expect(document.body.innerHTML).not.toContain(initial.challenge_secret);
  expect(document.body.innerHTML).not.toContain(initial.challenge_id);
  expect(status).not.toHaveBeenCalled(); expect(confirm).not.toHaveBeenCalled(); noLogin();
});

it("restored pending intent cannot reopen a browser when trusted configuration is missing", async () => {
  saveTelegramGooglePending(initial);
  vi.stubEnv("VITE_TELEGRAM_GOOGLE_LINK_ORIGIN", undefined);
  renderRegistration("/telegram-app");
  await waitFor(() => expect(status).toHaveBeenCalledTimes(1));
  await screen.findByText(t.telegramGoogleUnavailable);
  expect(screen.queryByRole("button", { name: t.telegramGoogleOpenBrowser })).not.toBeInTheDocument();
  expect(webApp.openLink).not.toHaveBeenCalled(); noLogin();
});
it("uses a separate browser window when Telegram openLink is unavailable", async () => {
  delete webApp.openLink; const open = vi.spyOn(window, "open").mockReturnValue(null);
  await begin(); expect(open).toHaveBeenCalledExactlyOnceWith(initial.browser_start_url, "_blank", "noopener,noreferrer");
  expect(screen.getByTestId("registration-location")).toHaveTextContent('"path":"/telegram-app"'); noLogin();
});

it("start network errors retry only start and never confirm", async () => {
  start.mockRejectedValueOnce({ response: { status: 503, data: { message: "private exception" } } });
  renderRegistration("/telegram-app"); fireEvent.click(await screen.findByRole("button", { name: t.googleContinue }));
  await screen.findByText(t.telegramGoogleNetwork);
  expect(screen.queryByText("private exception")).not.toBeInTheDocument();
  expect(status).not.toHaveBeenCalled(); expect(confirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: t.retry }));
  await waitFor(() => expect(status).toHaveBeenCalledTimes(1));
  expect(start).toHaveBeenCalledTimes(2); noLogin();
});
it("stale status requires reopening and leaves Google account/link untouched", async () => {
  await begin(); status.mockRejectedValue({ response: { status: 401, data: { code: "telegramGoogleLaunchInvalid" } } });
  fireEvent.click(screen.getByRole("button", { name: t.telegramGoogleCheckStatus }));
  await screen.findByText(t.telegramGoogleReopen);
  expect(confirm).not.toHaveBeenCalled(); expect(start).toHaveBeenCalledTimes(1); noLogin();
});
it("changed Telegram launch blocks status and ignores stale in-flight results", async () => {
  await begin(); let resolve; status.mockImplementation(() => new Promise(done => { resolve = done; }));
  fireEvent.click(screen.getByRole("button", { name: t.telegramGoogleCheckStatus }));
  webApp.initData = "different-launch";
  await act(async () => resolve({ data: { status: "google_completed", account } }));
  await screen.findByText(t.telegramGoogleReopen);
  expect(screen.queryByRole("button", { name: t.telegramGoogleConfirm })).not.toBeInTheDocument();
  expect(confirm).not.toHaveBeenCalled(); noLogin();
});
it("an uncertain confirm followed by unavailable status offers status-only Retry", async () => {
  confirm.mockImplementationOnce(() => { status.mockRejectedValueOnce(new Error("offline")); return Promise.reject(new Error("lost response")); });
  await completed();
  await waitFor(() => expect(status).toHaveBeenCalledTimes(3));
  await screen.findByRole("button", { name: t.retry });
  const stored = sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY);
  fireEvent.click(screen.getByRole("button", { name: t.retry }));
  await waitFor(() => expect(status).toHaveBeenCalledTimes(4));
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).toBe(stored); noLogin();
});
it("a blocked external open has a manual browser action after remount", async () => {
  webApp.openLink.mockImplementationOnce(() => { throw new Error("gesture required"); });
  await begin();
  fireEvent.click(screen.getByRole("button", { name: t.telegramGoogleOpenBrowser }));
  expect(webApp.openLink).toHaveBeenLastCalledWith(initial.browser_start_url);
  expect(webApp.openLink).toHaveBeenCalledTimes(2); expect(start).toHaveBeenCalledTimes(1); noLogin();
});
it("restores the bounded product destination even if the return launch omits start_param", async () => {
  webApp.initDataUnsafe.start_param = "product_49";
  const view = await begin({ pathname: "/telegram-app", state: { telegramConnectExisting: true } });
  const state = JSON.parse(screen.getByTestId("registration-location").textContent).state;
  expect(state.telegramGoogleProductId).toBe("49");
  view.unmount(); delete webApp.initDataUnsafe.start_param; webApp.initData = "fresh-return-launch";
  status.mockResolvedValue({ data: { status: "google_completed", account } });
  renderRegistration({ pathname: "/telegram-app", state });

  await screen.findByText("Product destination");
  expect(screen.getByTestId("registration-location")).toHaveTextContent("/telegram-app/product/49");
});
it("local deadline stops pending checks and offers a new attempt", async () => {
  vi.useFakeTimers();
  saveTelegramGooglePending({ ...initial, expires_in: 1 });
  await act(async () => { renderRegistration("/telegram-app"); });
  expect(screen.getByText(t.telegramGoogleWaiting)).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(1001); });
  expect(screen.getByText(t.telegramGoogleExpired)).toBeInTheDocument();
  expect(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).toBeNull();
  expect(status).toHaveBeenCalledTimes(1); expect(confirm).not.toHaveBeenCalled(); noLogin();
});
it("a pending return keeps strict stale-launch bootstrap and displays Google reopen guidance", async () => {
  saveTelegramGooglePending(initial);
  post.mockRejectedValue({ response: { status: 401 } });
  renderRegistration({ pathname: "/telegram-app", state: { telegramGooglePending: true } });
  await screen.findByText(t.telegramGoogleReopen);
  expect(start).not.toHaveBeenCalled(); expect(status).not.toHaveBeenCalled(); expect(confirm).not.toHaveBeenCalled(); noLogin();
});

it.each([["EN", "en"], ["KH", "km"], ["CN", "zh"]])("entry starts Google with shared %s language", async (code, locale) => {
  renderRegistration("/telegram-app");
  await screen.findByRole("button", { name: t.googleContinue });
  changeLanguage(code);
  fireEvent.click(screen.getByRole("button", { name: langData[code].googleContinue }));
  await waitFor(() => expect(start).toHaveBeenCalledExactlyOnceWith({ init_data: webApp.initData, locale }));
  await screen.findByText(langData[code].telegramGoogleWaiting);
  const saved = sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY);
  changeLanguage(code === "CN" ? "KH" : "CN");
  expect(start).toHaveBeenCalledTimes(1);
  expect(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).toBe(saved);
  noLogin();
});

it("a newly started flow uses the new language while a running intent stays unchanged", async () => {
  await begin();
  expect(start).toHaveBeenLastCalledWith({ init_data: webApp.initData, locale: "en" });
  changeLanguage("KH");
  expect(start).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: langData.KH.cancel }));
  changeLanguage("CN");
  fireEvent.click(await screen.findByRole("button", { name: langData.CN.googleContinue }));
  await waitFor(() => expect(start).toHaveBeenCalledTimes(2));
  expect(start).toHaveBeenLastCalledWith({ init_data: webApp.initData, locale: "zh" });
  await screen.findByText(langData.CN.telegramGoogleWaiting);
  noLogin();
});

it("StrictMode resume confirms and navigates once despite repeated activation", async () => {
  saveTelegramGooglePending(initial);
  let resolve;
  status.mockImplementation(() => new Promise(done => { resolve = done; }));
  renderLanguage(<StrictMode><MemoryRouter initialEntries={["/telegram-app"]}><Routes>
    <Route path="/telegram-app" element={<TelegramMiniApp />} />
    <Route path="/telegram-app/shop" element={<p>Finished at Shop</p>} />
  </Routes></MemoryRouter></StrictMode>);
  await waitFor(() => expect(status).toHaveBeenCalledTimes(1));
  act(() => { for (const fn of listeners.get("activated")) { fn(); fn(); } });
  await act(async () => resolve({ data: { status: "google_completed", account } }));
  await screen.findByText("Finished at Shop");
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(status).toHaveBeenCalledTimes(1);
  expect(listeners.get("activated").size).toBe(0);
  expect(login).toHaveBeenCalledTimes(1); expect(get).toHaveBeenCalledTimes(1);
  expect(getTelegramSessionUser()).toEqual(user);
});

it.each([
  [403, "telegramGoogleInvalidIntent", "telegramGoogleLost"],
  [401, "telegramGoogleLaunchInvalid", "telegramGoogleReopenCompleted"],
  [410, "telegramGoogleExpired", "telegramGoogleExpired"],
  [409, "telegramGoogleConflict", "telegramGoogleConflict"],
])("automatic confirmation stops safely on %s / %s", async (httpStatus, code, message) => {
  confirm.mockRejectedValue({ response: { status: httpStatus, data: { code, message: "private details" } } });
  await completed();
  await screen.findByText(t[message]);
  expect(screen.queryByText("Public catalog destination")).not.toBeInTheDocument();
  expect(document.body.textContent).not.toContain("private details");
  expect(confirm).toHaveBeenCalledTimes(1); noLogin();
});

it.each(["replacement", "session change", "abandonment"])("does not confirm an old response after %s", async reason => {
  await begin(); let resolve;
  status.mockImplementation(() => new Promise(done => { resolve = done; }));
  fireEvent.click(screen.getByRole("button", { name: t.telegramGoogleCheckStatus }));
  if (reason === "replacement") saveTelegramGooglePending({ ...initial, challenge_id: "c".repeat(64), browser_start_url: `https://api-bbs.teamkh.com/auth/google/telegram/${"c".repeat(64)}` });
  if (reason === "session change") localStorage.setItem("token", "different-session");
  if (reason === "abandonment") clearTelegramGooglePending();
  await act(async () => resolve({ data: { status: "google_completed", account } }));
  expect(confirm).not.toHaveBeenCalled();
  expect(post.mock.calls.some(([url]) => url.endsWith("/login"))).toBe(false);
  if (reason === "abandonment") expect(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).toBeNull();
});

it("Cancel abandons the active pending intent so it cannot later auto-confirm", async () => {
  await begin();
  fireEvent.click(screen.getByRole("button", { name: t.cancel }));
  await screen.findByRole("button", { name: t.googleContinue });
  status.mockResolvedValue({ data: { status: "google_completed", account } });
  act(() => { for (const fn of listeners.get("activated") || []) fn(); });
  expect(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).toBeNull();
  expect(confirm).not.toHaveBeenCalled(); noLogin();
});

it("remount after an uncertain confirm reconciles status without another confirm", async () => {
  confirm.mockRejectedValueOnce(new Error("lost response"));
  await completed();
  await screen.findByRole("button", { name: t.retry });
  cleanup();
  renderRegistration({ pathname: "/telegram-app", state: { telegramGooglePending: true } });
  await screen.findByRole("button", { name: t.retry });
  expect(confirm).toHaveBeenCalledTimes(1); noLogin();
});

it("a completed status arriving after the local challenge deadline cannot confirm", async () => {
  await begin(); let resolve;
  status.mockImplementation(() => new Promise(done => { resolve = done; }));
  fireEvent.click(screen.getByRole("button", { name: t.telegramGoogleCheckStatus }));
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 900001);
  await act(async () => resolve({ data: { status: "google_completed", account } }));
  await screen.findByText(t.telegramGoogleExpired);
  expect(confirm).not.toHaveBeenCalled(); noLogin();
});

it("a session change while confirming cannot refresh or navigate the old entry", async () => {
  let resolve;
  confirm.mockImplementation(() => new Promise(done => { resolve = done; }));
  await completed();
  const before = post.mock.calls.filter(([url]) => url.endsWith("/link-status")).length;
  localStorage.setItem("token", "different-session");
  await act(async () => resolve({ data: { linked: true } }));
  await screen.findByText(t.telegramGoogleLost);
  expect(localStorage.getItem("token")).toBe("different-session");
  expect(post.mock.calls.filter(([url]) => url.endsWith("/link-status"))).toHaveLength(before);
  expect(screen.getByTestId("registration-location")).toHaveTextContent('"path":"/telegram-app"');
});

it("keeps one localized progress state until /me verifies the automatic session", async () => {
  let resolve;
  get.mockImplementation(() => new Promise(done => { resolve = done; }));
  await completed();
  await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
  for (const code of ["KH", "CN", "EN"]) {
    changeLanguage(code);
    expect(screen.getByText(langData[code].telegramGoogleFinishing)).toBeInTheDocument();
    expect(screen.queryByText(langData[code].telegramContinueToShop)).not.toBeInTheDocument();
    expect(screen.queryByText(langData[code].telegramAccountConnected)).not.toBeInTheDocument();
  }
  expect(screen.getByTestId("registration-location")).toHaveTextContent('"path":"/telegram-app"');
  expect(getTelegramSessionUser()).toBeNull();
  expect(login).toHaveBeenCalledTimes(1);
  await act(async () => resolve({ data: user }));
  await screen.findByText("Public catalog destination");
  expect(getTelegramSessionUser()).toEqual(user);
  expect(login).toHaveBeenCalledTimes(1); expect(confirm).toHaveBeenCalledTimes(1);
});

it.each([401, 403, 429, 503])("stops automatic sign-in on login HTTP %s without another automatic attempt", async statusCode => {
  login.mockRejectedValue({ response: { status: statusCode, data: { message: "private server detail" } } });
  await completed();
  await screen.findByText(t.telegramLoginFailed);
  expect(screen.getByRole("button", { name: t.retry })).toBeInTheDocument();
  expect(screen.queryByText("private server detail")).not.toBeInTheDocument();
  expect(login).toHaveBeenCalledTimes(1); expect(get).not.toHaveBeenCalled();
  expect(localStorage.getItem("token")).toBeNull();
  expect(screen.queryByText("Public catalog destination")).not.toBeInTheDocument();
  act(() => { for (const fn of listeners.get("activated") || []) fn(); });
  expect(login).toHaveBeenCalledTimes(1);
});

it.each(["offline", "wrong-account", "staff", "unauthorized"])("does not enter Shop when /me verification returns %s", async result => {
  if (result === "offline") get.mockRejectedValue(new Error("offline"));
  else if (result === "unauthorized") get.mockRejectedValue({ response: { status: 401 } });
  else get.mockResolvedValue({ data: { ...user, ...(result === "staff" ? { role: "staff" } : { email: "another@example.test" }) } });
  await completed(); await screen.findByText(t.telegramLoginFailed);
  expect(login).toHaveBeenCalledTimes(1); expect(get).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem("token")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(screen.queryByText("Public catalog destination")).not.toBeInTheDocument();
});

it("pauses for a real account choice instead of automatically selecting a different linked account", async () => {
  const accounts = [{ ...account, link_id: "c".repeat(64) }, { name: "Other", email: "other@example.test", link_id: "d".repeat(64) }];
  const original = post.getMockImplementation();
  post.mockImplementation((url, payload) => url.endsWith("/link-status") && linked
    ? Promise.resolve({ data: { valid: true, linked: true, requires_account_selection: true, accounts } })
    : original(url, payload));
  await completed();
  await screen.findByText(t.telegramChooseAccount);
  expect(login).not.toHaveBeenCalled(); expect(get).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: `${account.name} ${account.email}` }));
  await screen.findByText("Public catalog destination");
  expect(login).toHaveBeenCalledExactlyOnceWith({ init_data: webApp.initData, link_id: accounts[0].link_id });
});

it.each(["logout", "new-intent"])("cannot automatically sign in after %s during the post-confirm link refresh", async reason => {
  let resolve;
  const original = post.getMockImplementation();
  post.mockImplementation((url, payload) => url.endsWith("/link-status") && linked
    ? new Promise(done => { resolve = done; }) : original(url, payload));
  await completed(); await waitFor(() => expect(resolve).toBeTypeOf("function"));
  if (reason === "logout") clearTelegramSessionBinding();
  else saveTelegramGooglePending({ ...initial, challenge_id: "c".repeat(64), browser_start_url: `https://api-bbs.teamkh.com/auth/google/telegram/${"c".repeat(64)}` });
  await act(async () => resolve({ data: { valid: true, linked: true, account } }));
  await screen.findByText(t.telegramOpenShopFailed);
  expect(login).not.toHaveBeenCalled(); expect(get).not.toHaveBeenCalled();
  if (reason === "new-intent") expect(JSON.parse(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).challenge_id).toBe("c".repeat(64));
});

it("cannot overwrite a changed session with a delayed automatic login result", async () => {
  let resolve;
  login.mockImplementation(() => new Promise(done => { resolve = done; }));
  await completed(); await waitFor(() => expect(login).toHaveBeenCalledTimes(1));
  localStorage.setItem("token", "replacement-session"); clearTelegramSessionBinding();
  await act(async () => resolve({ data: { token: "obsolete-token", user, expires_at: new Date(Date.now() + 86400000).toISOString() } }));
  await screen.findByText(t.telegramLoginFailed);
  expect(localStorage.getItem("token")).toBe("replacement-session");
  expect(get).not.toHaveBeenCalled(); expect(screen.queryByText("Public catalog destination")).not.toBeInTheDocument();
});

it("does not install an old login response after a newer Google intent starts", async () => {
  let resolve;
  login.mockImplementation(() => new Promise(done => { resolve = done; }));
  await completed(); await waitFor(() => expect(login).toHaveBeenCalledTimes(1));
  const next = { ...initial, challenge_id: "c".repeat(64), browser_start_url: `https://api-bbs.teamkh.com/auth/google/telegram/${"c".repeat(64)}` };
  saveTelegramGooglePending(next);
  await act(async () => resolve({ data: { token: "obsolete-token", user, expires_at: new Date(Date.now() + 86400000).toISOString() } }));
  await screen.findByText(t.telegramLoginFailed);
  expect(localStorage.getItem("token")).toBeNull(); expect(get).not.toHaveBeenCalled();
  expect(JSON.parse(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).challenge_id).toBe(next.challenge_id);
});

it("does not automatically log into a different account returned by refreshed link-status", async () => {
  const original = post.getMockImplementation();
  post.mockImplementation((url, payload) => url.endsWith("/link-status") && linked
    ? Promise.resolve({ data: { valid: true, linked: true, account: { name: "Other", email: "other@example.test" } } })
    : original(url, payload));
  await completed(); await screen.findByText(t.telegramGoogleConflict);
  expect(login).not.toHaveBeenCalled(); expect(get).not.toHaveBeenCalled();
  expect(localStorage.getItem("token")).toBeNull();
});
