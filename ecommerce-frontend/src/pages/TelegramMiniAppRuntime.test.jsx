// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import TelegramMiniApp from "./TelegramMiniApp";
import { TelegramLanguageProvider } from "../context/TelegramLanguageContext";
import { clearTelegramSessionBinding, getTelegramSessionUser } from "../utils/telegramSession";
import { markTelegramEntryRuntime } from "../utils/telegramStartup";

const fixture = vi.hoisted(() => ({ location: null, failStage: null, secret: "private-token private-initData private-challenge" }));
vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn() } }));
vi.mock("react-router-dom", async importOriginal => {
  const actual = await importOriginal();
  return { ...actual, useLocation: () => fixture.location || actual.useLocation() };
});
vi.mock("../utils/telegramStartup", async importOriginal => {
  const actual = await importOriginal();
  return { ...actual, markTelegramEntryRuntime: vi.fn(stage => {
    actual.markTelegramEntryRuntime(stage);
    if (fixture.failStage === stage) throw new Error(fixture.secret);
  }) };
});
let post;
let webApp;
const broken = () => { throw new Error(fixture.secret); };
function throwing(target, key) { Object.defineProperty(target, key, { configurable: true, get: broken }); }
function entry() {
  return render(<MemoryRouter initialEntries={["/telegram-app"]}>
    <TelegramLanguageProvider lang="EN" setLang={vi.fn()}><TelegramMiniApp /></TelegramLanguageProvider>
  </MemoryRouter>, { onCaughtError: () => {} });
}
async function expectEntry() {
  expect(await screen.findByRole("link", { name: "Browse Products" })).toHaveAttribute("href", "/telegram-app/shop");
  expect(screen.getByRole("heading", { name: "Blue Boy Shop" })).toBeInTheDocument();
  expect(document.body.textContent).not.toContain("Error code:");
  expect(document.body.textContent).not.toContain(fixture.secret);
}
beforeEach(() => {
  fixture.location = null; fixture.failStage = null;
  vi.stubEnv("VITE_TELEGRAM_TECHNICAL_DETAILS", undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
  post = vi.fn(async url => {
    if (url === "/telegram-mini-app/validate") return { data: { valid: true } };
    if (url === "/telegram-mini-app/link-status") return { data: { valid: true, linked: false } };
    throw new Error("Unexpected request");
  });
  axios.create.mockReturnValue({ post });
  webApp = { platform: "tdesktop", version: "9.0", colorScheme: "dark", initData: "signed-launch", initDataUnsafe: {}, ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() };
  window.Telegram = { WebApp: webApp };
});
afterEach(() => {
  cleanup(); delete window.Telegram; delete window.__BBS_STARTUP_DIAGNOSTICS__; clearTelegramSessionBinding();
  localStorage.clear(); sessionStorage.clear(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.clearAllMocks();
});
it.each(["colorScheme", "themeParams", "platform", "version", "initData", "initDataUnsafe"])("renders safely when WebApp.%s throws", async property => {
  throwing(webApp, property);
  vi.stubEnv("VITE_TELEGRAM_TECHNICAL_DETAILS", "true");
  entry(); await expectEntry();
  if (property === "colorScheme") expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "light");
  if (["platform", "initData"].includes(property)) expect(post).not.toHaveBeenCalled();
  else expect(post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/validate", "/telegram-mini-app/link-status"]);
  expect(getTelegramSessionUser()).toBeNull();
  expect(localStorage.getItem("token")).toBeNull();
});
it.each(["Telegram", "WebApp"])("handles an unreadable %s bridge root", async property => {
  throwing(property === "Telegram" ? window : window.Telegram, property);
  entry(); await expectEntry(); expect(post).not.toHaveBeenCalled();
});
it("does not restore or authenticate a stored token when initData cannot be read", async () => {
  localStorage.setItem("token", "stored-token");
  throwing(webApp, "initData");
  entry(); await expectEntry();
  expect(post).not.toHaveBeenCalled(); expect(getTelegramSessionUser()).toBeNull();
  expect(screen.queryByRole("button", { name: "Continue to Shop" })).not.toBeInTheDocument();
});
it("uses a light fallback on a throwing live theme read and resumes normal theme updates", async () => {
  const { unmount } = entry(); await expectEntry();
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  const listener = webApp.onEvent.mock.calls.find(([event]) => event === "themeChanged")[1];
  throwing(webApp, "colorScheme");
  act(() => listener());
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "light");
  Object.defineProperty(webApp, "colorScheme", { configurable: true, value: "dark" });
  act(() => listener());
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  unmount(); expect(webApp.offEvent).toHaveBeenCalledWith("themeChanged", listener);
});
it.each([null, false, "unexpected", 42, [], { telegramGooglePending: true, telegramGoogleProductId: { toString: broken } }])("handles unexpected router state %j without coercing product hints", async state => {
  delete window.Telegram;
  fixture.location = { key: "test", state };
  entry(); await expectEntry(); expect(post).not.toHaveBeenCalled();
});
it("keeps listener cleanup even if optional setup diagnostics fail after subscribing", async () => {
  window.__BBS_STARTUP_DIAGNOSTICS__ = { mark: stage => { if (stage === "REACT_MOUNTED") broken(); }, telegramFailure: vi.fn() };
  const { unmount } = entry(); await expectEntry();
  const listener = webApp.onEvent.mock.calls.find(([event]) => event === "themeChanged")[1];
  unmount(); expect(webApp.offEvent).toHaveBeenCalledWith("themeChanged", listener);
});
it("ignores throwing route-state/key properties", async () => {
  delete window.Telegram;
  fixture.location = {};
  throwing(fixture.location, "state"); throwing(fixture.location, "key");
  entry(); await expectEntry();
});
it.each(["userAgent", "platform"])("does not depend on navigator.%s", async property => {
  const getter = vi.spyOn(navigator, property, "get").mockImplementation(broken);
  entry(); await expectEntry(); expect(getter).not.toHaveBeenCalled();
});
it("unreadable launch after validation cannot initiate login", async () => {
  post.mockImplementation(async url => ({ data: url.endsWith("validate") ? { valid: true } : { valid: true, linked: true, account: { name: "Customer", email: "customer@example.test" } } }));
  entry();
  const button = await screen.findByRole("button", { name: "Continue to Shop" });
  throwing(webApp, "initData");
  fireEvent.click(button);
  await expectEntry();
  expect(post).toHaveBeenCalledTimes(2); expect(getTelegramSessionUser()).toBeNull();
});
it.each(["INIT", "THEME", "ROUTER", "ENTRY"])("maps an escaping %s fault to its fixed runtime substage", async stage => {
  fixture.failStage = `RUNTIME_${stage}`;
  entry();
  expect(await screen.findByRole("alert")).toHaveTextContent(`Error code: BBS-RUNTIME-${stage}`);
  expect(document.body.textContent).not.toContain(fixture.secret);
  expect(post).not.toHaveBeenCalled();
});
it("marks normal startup ready without displaying diagnostics", async () => {
  entry(); await expectEntry();
  await waitFor(() => expect(markTelegramEntryRuntime).toHaveBeenCalledWith("RUNTIME_READY"));
});
