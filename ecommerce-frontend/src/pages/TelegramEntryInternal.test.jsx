// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import TelegramMiniApp from "./TelegramMiniApp";
import { TelegramLanguageContext } from "../context/useTelegramLanguage";
import { clearTelegramSessionBinding, getTelegramSessionUser } from "../utils/telegramSession";
import { clearTelegramGooglePending } from "../utils/telegramGoogleLink";
import langData from "../lang";

const fault = vi.hoisted(() => ({ stage: null, secret: "private-token private-initData private-challenge private-password" }));
vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn() } }));
vi.mock("react", async importOriginal => {
  const actual = await importOriginal();
  return { ...actual, useState: initial => {
    if (fault.stage === "ACCOUNT_STATE" && initial === "confirmed") throw new Error(fault.secret);
    return actual.useState(initial);
  } };
});
vi.mock("../context/useTelegramLanguage", async importOriginal => {
  const actual = await importOriginal();
  return { ...actual, useTelegramLanguage: () => {
    if (fault.stage === "INIT") throw new Error(fault.secret);
    return actual.useTelegramLanguage();
  } };
});
vi.mock("../utils/telegramGoogleLink", async importOriginal => {
  const actual = await importOriginal();
  return { ...actual, readTelegramGooglePending: () => {
    if (fault.stage === "SESSION") throw new Error(fault.secret);
    return actual.readTelegramGooglePending();
  } };
});
vi.mock("../utils/telegramStartParam", async importOriginal => {
  const actual = await importOriginal();
  return { ...actual, parseTelegramStartParam: value => {
    if (fault.stage === "TELEGRAM") throw new Error(fault.secret);
    return actual.parseTelegramStartParam(value);
  } };
});
vi.mock("../utils/telegramStartup", async importOriginal => {
  const actual = await importOriginal();
  return { ...actual, markTelegramEntryInternal: stage => {
    actual.markTelegramEntryInternal(stage);
    if (fault.stage === "RENDER" && stage === "ENTRY_RENDER") throw new Error(fault.secret);
  } };
});

let post;
let status;
let validation;
beforeEach(() => {
  fault.stage = null;
  vi.stubEnv("VITE_TELEGRAM_TECHNICAL_DETAILS", undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
  status = { valid: true, linked: true, account: { name: "Customer", email: "customer@example.test" } };
  validation = { valid: true };
  post = vi.fn(async url => {
    if (url.endsWith("/validate")) return { data: validation };
    if (url.endsWith("/link-status")) return { data: status };
    if (url.endsWith("/login")) throw { response: { status: 429, data: { message: "Too many attempts. Please try again later." } } };
    if (url.endsWith("/restore-session")) throw { response: { status: 401 } };
    throw new Error("Unexpected request");
  });
  axios.create.mockReturnValue({ post });
  window.Telegram = { WebApp: { platform: "tdesktop", colorScheme: "dark", initData: "signed-launch", initDataUnsafe: {}, onEvent: vi.fn(), offEvent: vi.fn(), ready: vi.fn() } };
});
afterEach(() => {
  cleanup(); delete window.Telegram; clearTelegramSessionBinding(); clearTelegramGooglePending();
  localStorage.clear(); sessionStorage.clear(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.clearAllMocks();
});
function entry(overrides = {}, state = null, lang = "EN") {
  const t = { ...langData[lang], ...overrides };
  if (fault.stage === "TRANSLATIONS") Object.defineProperty(t, "telegramSignedOut", { get: () => { throw new Error(fault.secret); } });
  return render(<MemoryRouter initialEntries={[{ pathname: "/telegram-app", state }]}>
    <TelegramLanguageContext.Provider value={{ lang, setLang: vi.fn(), t }}><TelegramMiniApp /></TelegramLanguageContext.Provider>
  </MemoryRouter>, { onCaughtError: () => {} });
}
function noDiagnostic() {
  expect(document.body.textContent).not.toContain("Error code:");
  expect(document.body.textContent).not.toContain(fault.secret);
}
it.each([undefined, null, 42, {}, ["malformed"]])("falls back for malformed welcome translation %j", async value => {
  entry({ telegramWelcomeBack: value });
  expect(await screen.findByText(langData.EN.telegramWelcomeBack.replace("{name}", "Customer"))).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Continue to Shop" })).toBeEnabled(); noDiagnostic();
});
it.each([undefined, null, {}, { limited: [] }])("handles missing/malformed nested rate-limit text %j", async emailChange => {
  entry({ emailChange });
  fireEvent.click(await screen.findByRole("button", { name: "Continue to Shop" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(langData.EN.emailChange.limited);
  noDiagnostic(); expect(getTelegramSessionUser()).toBeNull();
});
it("handles malformed entry logout text without rendering objects", async () => {
  entry({ telegramSignedOut: {} }, { telegramLogout: "confirmed" });
  expect(screen.getByText(langData.EN.telegramSignedOut)).toBeInTheDocument();
  await screen.findByRole("button", { name: "Continue to Shop" }); noDiagnostic();
});
it.each(["initData", "initDataUnsafe"])("handles a throwing %s inside entry without trusting it", async property => {
  Object.defineProperty(window.Telegram.WebApp, property, { get: () => { throw new Error(fault.secret); } });
  entry();
  await screen.findByRole("link", { name: "Browse Products" }); noDiagnostic();
  expect(getTelegramSessionUser()).toBeNull(); expect(localStorage.getItem("token")).toBeNull();
  if (property === "initData") expect(post).not.toHaveBeenCalled();
});
it.each([false, true])("ignores malformed stored user and verifies any existing token (token=%s)", async token => {
  localStorage.setItem("user", "{broken-user");
  if (token) localStorage.setItem("token", "old-token");
  status = { valid: true, linked: false };
  entry();
  expect(await screen.findByText("Shop and manage your orders directly in Telegram.")).toBeInTheDocument();
  expect(getTelegramSessionUser()).toBeNull(); noDiagnostic();
  expect(post.mock.calls.some(([url]) => url.endsWith("/login"))).toBe(false);
  expect(post.mock.calls.some(([url]) => url.endsWith("/restore-session"))).toBe(token);
});
it.each([null, "unexpected", { telegramGooglePending: true, telegramGoogleProductId: {} }])("handles router state %j", async state => {
  entry({}, state); await screen.findByRole("button", { name: "Continue to Shop" }); noDiagnostic();
});
it.each([undefined, {}, ["invalid"]])("treats missing/malformed optional account name %j as display-only", async name => {
  status.account.name = name;
  entry();
  expect(await screen.findByText(langData.EN.telegramWelcomeBack.replace("{name}", langData.EN.customer))).toBeInTheDocument();
  noDiagnostic(); expect(getTelegramSessionUser()).toBeNull();
});
it.each([null, {}, { valid: true, linked: true }, { valid: true, linked: true, account: { email: [] } }])("reports invalid required link-status fields as a safe error: %j", async response => {
  status = response;
  entry(); expect(await screen.findByRole("alert")).toHaveTextContent(langData.EN.telegramOpenShopFailed);
  expect(screen.queryByRole("button", { name: "Continue to Shop" })).not.toBeInTheDocument(); noDiagnostic();
});
it.each([undefined, {}, { id: null }])("does not use incomplete validation metadata %j as identity", async user => {
  validation = { valid: true, telegram_user: user }; status = { valid: true, linked: false };
  entry(); expect(await screen.findByText("Shop and manage your orders directly in Telegram.")).toBeInTheDocument();
  noDiagnostic(); expect(getTelegramSessionUser()).toBeNull();
});
it.each(["EN", "KH", "CN"])("preserves normal %s welcome text and actions", async lang => {
  entry({}, null, lang);
  expect(await screen.findByText(langData[lang].telegramWelcomeBack.replace("{name}", "Customer"))).toBeInTheDocument();
  expect(screen.getByRole("button", { name: langData[lang].telegramContinueToShop })).toBeEnabled();
  expect(screen.getByRole("link", { name: langData[lang].browseProductsAction })).toHaveAttribute("href", "/telegram-app/shop"); noDiagnostic();
});
it.each([
  ["INIT", "BBS-ENTRY-INIT"], ["SESSION", "BBS-ENTRY-SESSION"], ["TELEGRAM", "BBS-ENTRY-TELEGRAM"],
  ["TRANSLATIONS", "BBS-ENTRY-TEXT"], ["ACCOUNT_STATE", "BBS-ENTRY-ACCOUNT"], ["RENDER", "BBS-ENTRY-INTERNAL"],
])("isolates an escaping %s operation without exposing its exception", async (stage, code) => {
  fault.stage = stage;
  entry({}, ["TRANSLATIONS", "ACCOUNT_STATE"].includes(stage) ? { telegramLogout: "confirmed" } : null);
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toBe(`Blue Boy ShopUnable to load the Mini App.Error code: ${code}Please close and reopen the Mini App.`);
  expect(document.body.textContent).not.toContain(fault.secret);
  expect(post).not.toHaveBeenCalled();
});
