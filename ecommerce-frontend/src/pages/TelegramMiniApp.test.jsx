// @vitest-environment jsdom
import { selectTelegramLanguage } from "../testUtils/telegramLanguage";
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render as testingRender, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { StrictMode, useEffect, useState } from "react";
import axios from "axios";
import { clearTelegramSessionBinding, getTelegramSessionUser, primeTelegramSessionBinding, verifyTelegramSession, invalidateTelegramSessionIfCurrent } from "../utils/telegramSession";
import { clearTelegramCheckoutDraft, readTelegramCheckoutDraft, saveTelegramCheckoutDraft, TELEGRAM_CHECKOUT_DRAFT_KEY } from "../utils/telegramCheckoutDraft";
import TelegramMiniApp from "./TelegramMiniApp";
import TelegramLogoutButton from "../components/TelegramLogoutButton";
import TelegramLanguageSelector from "../components/TelegramLanguageSelector";
import langData from "../lang";
import { render as renderWithLanguage, changeLanguage } from "../testUtils/telegramLanguage";

import { TelegramLanguageProvider } from "../context/TelegramLanguageContext";

const render = (ui) => renderWithLanguage(<MemoryRouter initialEntries={["/telegram-app"]}><Routes><Route path="/telegram-app" element={ui} /><Route path="/telegram-app/product/:id" element={<p>Product destination</p>} /><Route path="/telegram-app/shop" element={<CatalogDestination />} /></Routes></MemoryRouter>);

function CatalogDestination() {
  const navigationType = useNavigationType();
  return <><p>Catalog destination</p><span data-testid="navigation-type">{navigationType}</span></>;
}

function expectNoCustomerDiagnostics() {
  for (const lang of ["EN", "KH", "CN"]) {
    for (const key of ["telegramConnection", "telegramPlatform", "telegramApiVersion", "telegramValidationTitle", "telegramId", "telegramFirstName", "telegramUsername", "telegramValidationNotice", "telegramSetupReady", "telegramTechnicalDetails"]) {
      expect(screen.queryByText(langData[lang][key])).not.toBeInTheDocument();
    }
  }
  for (const value of ["fake-raw-launch", "123456", "Sok Dara", "customer_raw"]) expect(screen.queryByText(value)).not.toBeInTheDocument();
}

vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn() } }));

beforeEach(() => {
  // Normal customer UI stays clean even on a development server. Ignore any
  // developer's local opt-in unless the diagnostic test explicitly enables it.
  vi.stubEnv("DEV", true);
  vi.stubEnv("VITE_TELEGRAM_TECHNICAL_DETAILS", undefined);
  HTMLDialogElement.prototype.showModal = vi.fn(function showModal() { this.setAttribute("open", ""); });
  HTMLDialogElement.prototype.close = vi.fn(function close() { this.removeAttribute("open"); });
});

afterEach(() => { clearTelegramSessionBinding();
  clearTelegramCheckoutDraft();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  cleanup();
  delete window.Telegram;
  localStorage.clear();
  sessionStorage.clear();
  delete axios.defaults.headers.common.Authorization;
});

it.each([undefined, "false", "TRUE", "1"])("renders browser preview without diagnostics for opt-in %s even in development", flag => {
  vi.stubEnv("VITE_TELEGRAM_TECHNICAL_DETAILS", flag);
  render(<TelegramMiniApp />);
  expect(screen.getByText(langData.EN.telegramWelcome)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: langData.EN.browseProductsAction })).toHaveAttribute("href", "/telegram-app/shop");
  expectNoCustomerDiagnostics();
  expect(screen.queryByRole("button", { name: "Connect Account" })).not.toBeInTheDocument();
  expect(screen.getByRole("main")).not.toHaveAttribute("data-telegram-theme");
});

it("keeps the official script's unknown platform in browser preview", () => {
  window.Telegram = { WebApp: {
    platform: "unknown", colorScheme: "light", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn(),
  } };
  render(<TelegramMiniApp />);
  expect(screen.getByRole("link", { name: langData.EN.browseProductsAction })).toBeInTheDocument();
  expectNoCustomerDiagnostics();
  expect(window.Telegram.WebApp.ready).toHaveBeenCalledOnce();
});

it("signals readiness, updates Telegram theme, and removes its listener", () => {
  const webApp = {
    platform: "ios", version: "9.0", colorScheme: "dark",
    ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn(),
  };
  webApp.initDataUnsafe = {};
  Object.defineProperty(webApp.initDataUnsafe, "user", { get() { throw new Error("Identity must not be read"); } });

  window.Telegram = { WebApp: webApp };
  const { unmount } = render(<TelegramMiniApp />);
  expect(screen.queryByText("ios")).not.toBeInTheDocument();
  expect(screen.queryByText("9.0")).not.toBeInTheDocument();
  expectNoCustomerDiagnostics();
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  expect(webApp.ready).toHaveBeenCalledOnce();
  expect(webApp.onEvent).toHaveBeenCalledOnce();
  const [event, listener] = webApp.onEvent.mock.calls[0];
  expect(event).toBe("themeChanged");
  act(() => { webApp.colorScheme = "light"; listener(); });
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "light");
  expect(screen.queryByText("Light Mode")).not.toBeInTheDocument();
  unmount();
  expect(webApp.offEvent).toHaveBeenCalledExactlyOnceWith("themeChanged", listener);
});


it("validates once with StrictMode and never exposes Telegram identity without diagnostics opt-in", async () => {
  const post = vi.fn().mockResolvedValueOnce({ data: { valid: true, telegram_user: { id: "123", first_name: "Blue", username: "boy" } } }).mockResolvedValueOnce({ data: { valid: true, linked: false } });
  axios.create.mockReturnValue({ post });
  window.Telegram = { WebApp: { platform: "ios", version: "9.0", colorScheme: "light", initData: "fake-raw-launch", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  render(<StrictMode><TelegramMiniApp /></StrictMode>);
  expect(screen.getByText(langData.EN.telegramOpeningShop)).toBeInTheDocument();
  expectNoCustomerDiagnostics();
  expect(await screen.findByText(langData.EN.telegramGuestDescription)).toBeInTheDocument();
  expect(screen.queryByText("123")).not.toBeInTheDocument();
  expect(screen.queryByText("Blue")).not.toBeInTheDocument();
  expectNoCustomerDiagnostics();
  expect(post).toHaveBeenCalledTimes(2);
  expect(post).toHaveBeenNthCalledWith(1, "/telegram-mini-app/validate", { init_data: "fake-raw-launch" });
  expect(post).toHaveBeenNthCalledWith(2, "/telegram-mini-app/link-status", { init_data: "fake-raw-launch" });
  expect(axios.create).toHaveBeenCalledWith(expect.objectContaining({ headers: { Authorization: null } }));
  expect(screen.queryByText("fake-raw-launch")).not.toBeInTheDocument();
});

it("shows validation failure without authenticating", async () => {
  axios.create.mockReturnValue({ post: vi.fn().mockRejectedValue(new Error("failed")) });
  window.Telegram = { WebApp: { platform: "android", initData: "fake", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  render(<TelegramMiniApp />);
  expect(await screen.findByText("Unable to open Blue Boy Shop.")).toBeInTheDocument();
  expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
  expect(axios.create.mock.results[0].value.post).toHaveBeenCalledTimes(1);
});

it("does not request validation in browser preview", () => {
  render(<TelegramMiniApp />);
  expect(screen.getByRole("link", { name: langData.EN.browseProductsAction })).toBeInTheDocument();
  expect(axios.create).not.toHaveBeenCalled();
});

it("ignores a response after unmount", async () => {
  let resolve;
  const post = vi.fn(() => new Promise(r => { resolve = r; }));
  axios.create.mockReturnValue({ post });
  window.Telegram = { WebApp: { platform: "ios", initData: "fake", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  const { unmount } = render(<TelegramMiniApp />);
  unmount();
  await act(async () => { resolve({ data: { valid: true, telegram_user: { id: "123" } } }); });
  await waitFor(() => expect(post).toHaveBeenCalledOnce());
  expect(screen.queryByText("Validated ✅")).not.toBeInTheDocument();
});


it("shows only linked account details after validation", async () => {
  const post = vi.fn().mockResolvedValueOnce({ data: { valid: true, telegram_user: { id: "123" } } })
    .mockResolvedValueOnce({ data: { valid: true, linked: true, account: { name: "BBS Customer", email: "customer@example.com" } } });
  axios.create.mockReturnValue({ post });
  window.Telegram = { WebApp: { platform: "ios", initData: "fake", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  render(<TelegramMiniApp />);
  expect(await screen.findByRole("button", { name: langData.EN.telegramContinueToShop })).toBeEnabled();
  expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
  expect(screen.getByText(langData.EN.telegramWelcomeBack.replace("{name}", "BBS Customer"))).toBeInTheDocument();
  expect(screen.getByText("customer@example.com")).toBeInTheDocument();
  expect(screen.getByText(langData.EN.telegramReturningConnected)).toBeInTheDocument();
  expect(post).toHaveBeenCalledTimes(2);
});

it("shows a safe account error when lookup fails", async () => {
  const post = vi.fn().mockResolvedValueOnce({ data: { valid: true } }).mockRejectedValueOnce(new Error("forbidden"));
  axios.create.mockReturnValue({ post });
  window.Telegram = { WebApp: { platform: "ios", initData: "fake", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  render(<TelegramMiniApp />);
  expect(await screen.findByText("Unable to open Blue Boy Shop.")).toBeInTheDocument();
  expect(screen.queryByText("Linked ✅")).not.toBeInTheDocument();
});


async function renderUnlinked(post) {
  axios.create.mockReturnValue({ post });
  window.Telegram = { WebApp: { platform: "ios", initData: "fake-launch", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  render(<TelegramMiniApp />);
  fireEvent.click(await screen.findByRole("button", { name: langData.EN.telegramConnectExistingAccount }));
  await screen.findByRole("button", { name: "Connect Account" });
}

function fillLinkForm() {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "customer@example.com" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "private-password" } });
}

it("links only on submit, blocks duplicates, clears password and refreshes account without storage", async () => {
  const storage = vi.spyOn(Storage.prototype, "setItem");
  let resolveLink;
  let resolveStatus;
  const post = vi.fn()
    .mockResolvedValueOnce({ data: { valid: true } })
    .mockResolvedValueOnce({ data: { valid: true, linked: false } })
    .mockImplementationOnce(() => new Promise(resolve => { resolveLink = resolve; }))
    .mockImplementationOnce(() => new Promise(resolve => { resolveStatus = resolve; }));
  await renderUnlinked(post);
  expect(screen.getByLabelText("Password")).toHaveValue("");
  fillLinkForm();
  expect(post).toHaveBeenCalledTimes(2);
  const form = screen.getByRole("form", { name: "Connect your account" });
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(screen.getByRole("button", { name: "Linking..." })).toBeDisabled();
  expect(post).toHaveBeenCalledTimes(3);
  expect(post).toHaveBeenNthCalledWith(3, "/telegram-mini-app/link-existing", {
    init_data: "fake-launch", email: "customer@example.com", password: "private-password",
  });
  await act(async () => { resolveLink({ data: { linked: true } }); });
  expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
  expect(screen.getByText("Opening Blue Boy Shop...")).toBeInTheDocument();
  expect(post).toHaveBeenNthCalledWith(4, "/telegram-mini-app/link-status", { init_data: "fake-launch" });
  await act(async () => { resolveStatus({ data: { valid: true, linked: true, account: { name: "Customer", email: "customer@example.com" } } }); });
  expect(screen.getByText(langData.EN.telegramAccountConnected)).toBeInTheDocument();
  expect(screen.getByText(langData.EN.telegramSignInAvailable)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: langData.EN.telegramContinueToShop })).toBeEnabled();
  expect(screen.getByText("Customer")).toBeInTheDocument();
  expect(document.querySelector(".telegram-mini-app__connected-mark")).toHaveAttribute("aria-hidden", "true");
  expect(post.mock.calls.some(([url]) => url.endsWith("/login"))).toBe(false);
  expect(storage).not.toHaveBeenCalled();
});

it.each([
  ["Invalid email or password.", "Invalid email or password."],
  ["Too many attempts. Please try again later.", "Too many attempts. Please try again later."],
  ["Telegram session could not be verified. Reopen the Mini App.", "Telegram session could not be verified. Reopen the Mini App."],
  ["SQL exception secret data", "Account linking could not be completed."],
])("clears password and safely displays error: %s", async (message, expected) => {
  const storage = vi.spyOn(Storage.prototype, "setItem");
  const post = vi.fn().mockResolvedValueOnce({ data: { valid: true } })
    .mockResolvedValueOnce({ data: { valid: true, linked: false } })
    .mockRejectedValueOnce({ response: { data: { message } } });
  await renderUnlinked(post);
  fillLinkForm();
  fireEvent.submit(screen.getByRole("form", { name: "Connect your account" }));
  const reopen = message === "Telegram session could not be verified. Reopen the Mini App.";
  expect(await screen.findByRole(reopen ? "note" : "alert")).toHaveTextContent(reopen ? langData.EN.telegramReopenShop : expected);
  if (reopen) {
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Connect Account" })).not.toBeInTheDocument();
  } else {
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Connect Account" })).toBeEnabled();
  }
  expect(post).toHaveBeenCalledTimes(3);
  expect(storage).not.toHaveBeenCalled();
});

it("rejects incomplete form without a linking request", async () => {
  const post = vi.fn().mockResolvedValueOnce({ data: { valid: true } })
    .mockResolvedValueOnce({ data: { valid: true, linked: false } });
  await renderUnlinked(post);
  fireEvent.submit(screen.getByRole("form", { name: "Connect your account" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid email and password.");
  expect(post).toHaveBeenCalledTimes(2);
});


const loginUser = { id: 123, name: "Telegram Customer", email: "linked@example.com", role: "customer" };
const loginResponse = () => ({ data: { token: "new-token", user: loginUser, expires_at: new Date(Date.now() + 86400000).toISOString() } });
async function setupLogin(postLogin, get = vi.fn().mockResolvedValue({ data: loginUser })) {
  const post = vi.fn().mockResolvedValueOnce({ data: { valid: true } })
    .mockResolvedValueOnce({ data: { valid: true, linked: true, account: { name: "Linked", email: "linked@example.com" } } })
    .mockImplementationOnce(postLogin);
  axios.create.mockReturnValue({ post, get });
  window.Telegram = { WebApp: { platform: "ios", initData: "fresh-launch", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  // Finish mount-time restore effects before a test injects prior credentials.
  await act(async () => { render(<TelegramMiniApp />); });
  await screen.findByRole("button", { name: "Continue to Shop" });
  return { post, get };
}

it("exchanges only on click, verifies new account, and replaces stale storage", async () => {
  let resolve;
  const { post, get } = await setupLogin(() => new Promise(r => { resolve = r; }));
  localStorage.setItem("token", "stale-token");
  localStorage.setItem("user", JSON.stringify({ id: 999, role: "admin" }));
  expect(post).toHaveBeenCalledTimes(2);
  const button = screen.getByRole("button", { name: "Continue to Shop" });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(screen.getByRole("button", { name: "Signing in..." })).toBeDisabled();
  expect(post).toHaveBeenCalledTimes(3);
  expect(post).toHaveBeenNthCalledWith(3, "/telegram-mini-app/login", { init_data: "fresh-launch" });
  expect(localStorage.getItem("token")).toBe("stale-token");
  await act(async () => { resolve(loginResponse()); });
  expect(await screen.findByText("Catalog destination")).toBeInTheDocument();
  expect(screen.getByTestId("navigation-type")).toHaveTextContent("REPLACE");
  expect(screen.queryByText("Signed in ✅")).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Enter Shop" })).not.toBeInTheDocument();
  const boundApi = { post: vi.fn(), get: vi.fn() };
  expect(await verifyTelegramSession(boundApi)).toBe("new-token");
  expect(boundApi.post).not.toHaveBeenCalled();
  expect(boundApi.get).not.toHaveBeenCalled();
  expect(localStorage.getItem("token")).toBe("new-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(loginUser);
  expect(get).toHaveBeenCalledExactlyOnceWith("/me", { headers: { Authorization: "Bearer new-token" } });
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer new-token");
  expect(screen.queryByText("new-token")).not.toBeInTheDocument();
  expect(await screen.findByText("Catalog destination")).toBeInTheDocument();
});

it.each(["rejected", "wrong-account", "staff"])("clears new auth when me verification fails: %s", async (mode) => {
  const get = mode === "rejected" ? vi.fn().mockRejectedValue(new Error("failed"))
    : vi.fn().mockResolvedValue({ data: { ...loginUser, ...(mode === "staff" ? { role: "staff" } : { id: 999 }) } });
  await setupLogin(() => Promise.resolve(loginResponse()), get);
  fireEvent.click(screen.getByRole("button", { name: "Continue to Shop" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Telegram login could not be completed.");
  expect(localStorage.getItem("token")).toBeNull();
  expect(localStorage.getItem("user")).toBeNull();
  expect(axios.defaults.headers.common.Authorization).toBeUndefined();
  expect(screen.queryByText("Signed in ✅")).not.toBeInTheDocument();
});

it.each([
  "Link an existing BBS customer account first.",
  "Telegram session could not be verified. Reopen the Mini App.",
  "Too many attempts. Please try again later.",
  "secret exception",
])("preserves previous auth on exchange failure and shows safe errors: %s", async (message) => {
  const { get } = await setupLogin(() => Promise.reject({ response: { data: { message } } }));
  localStorage.setItem("token", "old-token");
  localStorage.setItem("user", "old-user");
  fireEvent.click(screen.getByRole("button", { name: "Continue to Shop" }));
  const reopen = message === "Telegram session could not be verified. Reopen the Mini App.";
  expect(await screen.findByRole(reopen ? "note" : "alert")).toHaveTextContent(reopen ? langData.EN.telegramReopenShop : message === "secret exception" ? "Telegram login could not be completed." : message);
  expect(localStorage.getItem("token")).toBe("old-token");
  expect(localStorage.getItem("user")).toBe("old-user");
  expect(get).not.toHaveBeenCalled();
});

it("hides login in browser, unlinked, and failed validation states", async () => {
  const post = vi.fn().mockResolvedValueOnce({ data: { valid: true } }).mockResolvedValueOnce({ data: { valid: true, linked: false } });
  await renderUnlinked(post);
  expect(screen.queryByRole("button", { name: "Continue to Shop" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Enter Shop" })).not.toBeInTheDocument();
  cleanup();
  delete window.Telegram;
  render(<TelegramMiniApp />);
  expect(screen.queryByRole("button", { name: "Continue to Shop" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Enter Shop" })).not.toBeInTheDocument();
  cleanup();
  axios.create.mockReturnValue({ post: vi.fn().mockRejectedValue(new Error("invalid")) });
  window.Telegram = { WebApp: { platform: "ios", initData: "bad", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  render(<TelegramMiniApp />);
  await screen.findByText("Unable to open Blue Boy Shop.");
  expect(screen.queryByRole("button", { name: "Continue to Shop" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Enter Shop" })).not.toBeInTheDocument();
});

function setupRestore(get, strict = false, colorScheme = "light") {
  localStorage.setItem("token", "existing-token"); localStorage.setItem("user", "stale-user");
  axios.defaults.headers.common.Authorization = "Bearer existing-token";
  const post = vi.fn(url => url.endsWith("/restore-session") ? get().then(({ data }) => { if (data.role !== "customer" || data.email !== loginUser.email) return Promise.reject({ response: { status: 403 } }); return { data: { restored: true, user: data } }; }) : Promise.resolve({ data: url.endsWith("/validate") ? { valid: true } : { valid: true, linked: true, account: { email: loginUser.email } } }));
  axios.create.mockReturnValue({ get, post });
  window.Telegram = { WebApp: { platform: "ios", colorScheme, initData: "current-launch", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  const view = render(strict ? <StrictMode><TelegramMiniApp /></StrictMode> : <TelegramMiniApp />);
  return { post, ...view };
}
it("restores fresh user with existing token once under StrictMode without login", async () => {
  const get = vi.fn().mockResolvedValue({ data: loginUser });
  const { post } = setupRestore(get, true);
  await screen.findByText("Catalog destination");
  expect(screen.getByTestId("navigation-type")).toHaveTextContent("REPLACE");
  expect(screen.queryByRole("link", { name: "Enter Shop" })).not.toBeInTheDocument();
  expect(get).toHaveBeenCalledTimes(1);
  expect(await verifyTelegramSession({ post: vi.fn(), get: vi.fn() })).toBe("existing-token");
  expect(localStorage.getItem("token")).toBe("existing-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(loginUser);
  expect(post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session"]);
});
it.each(["401", "mismatch", "staff"])("clears invalid restored auth: %s", async mode => {
  const get = mode === "401" ? vi.fn().mockRejectedValue({ response: { status: 401 } }) : vi.fn().mockResolvedValue({ data: { ...loginUser, ...(mode === "staff" ? { role: "staff" } : { email: "other@example.com" }) } });
  const { post } = setupRestore(get);
  await screen.findByRole("button", { name: "Continue to Shop" });
  expect(localStorage.getItem("token")).toBeNull(); expect(localStorage.getItem("user")).toBeNull();
  expect(axios.defaults.headers.common.Authorization).toBeUndefined();
  expect(post.mock.calls.some(([url]) => url.endsWith("/login"))).toBe(false);
});
it("retains token on network failure and supports explicit restore retry", async () => {
  const get = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ data: loginUser });
  const { post } = setupRestore(get);
  await screen.findByText("Unable to restore your BBS session. Please try again.");
  expect(localStorage.getItem("token")).toBe("existing-token");
  expect(screen.queryByRole("button", { name: "Continue to Shop" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText("Catalog destination");
  expect(get).toHaveBeenCalledTimes(2);
  expect(post.mock.calls.some(([url]) => url.endsWith("/login"))).toBe(false);
});
it.each(["launch", "token", "unmount"])("hides login while restoring and ignores stale %s response", async mode => {
  let resolve;
  const get = vi.fn(() => new Promise(done => { resolve = done; }));
  const view = setupRestore(get);
  await screen.findByText("Opening Blue Boy Shop...");
  expect(screen.queryByRole("button", { name: "Continue to Shop" })).not.toBeInTheDocument();
  if (mode === "launch") window.Telegram.WebApp.initData = "other-launch";
  if (mode === "token") localStorage.setItem("token", "other-token");
  if (mode === "unmount") view.unmount();
  await act(async () => resolve({ data: loginUser }));
  if (mode !== "unmount") expect(localStorage.getItem("user")).toBe("stale-user");
  expect(screen.queryByText("Signed in ✅")).not.toBeInTheDocument();
  expect(screen.queryByText("Catalog destination")).not.toBeInTheDocument();
});

it.each(["dark", "light"])("normal entry initializes %s theme", theme => {
  window.Telegram = { WebApp: { platform: "ios", colorScheme: theme, ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  render(<TelegramMiniApp />);
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", theme);
});
it.each(["dark", "light"])("restoration reads %s on mount and preserves theme on success", async theme => {
  let resolve;
  const get = vi.fn(() => new Promise(done => { resolve = done; }));
  const view = setupRestore(get, false, theme);
  expect(screen.getByText("Opening Blue Boy Shop...")).toBeInTheDocument();
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", theme);
  const app = window.Telegram.WebApp;
  expect(app.onEvent).toHaveBeenCalledOnce();
  const listener = app.onEvent.mock.calls[0][1];
  act(() => { app.colorScheme = theme === "dark" ? "light" : "dark"; listener(); });
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", app.colorScheme);
  await act(async () => resolve({ data: loginUser }));
  expect(await screen.findByText("Catalog destination")).toBeInTheDocument();
  expect(app.colorScheme).toBe(theme === "dark" ? "light" : "dark");
  view.unmount();
  expect(app.offEvent).toHaveBeenCalledExactlyOnceWith("themeChanged", listener);
});
it("restore error and Retry retain Telegram dark theme", async () => {
  setupRestore(vi.fn().mockRejectedValue(new Error("offline")), false, "dark");
  await screen.findByText("Unable to restore your BBS session. Please try again.");
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  await screen.findByText("Unable to restore your BBS session. Please try again.");
  expect(window.Telegram.WebApp.onEvent).toHaveBeenCalledOnce();
});

function ProductDestination() {
  const location = useLocation();
  const navigate = useNavigate();
  return <><p>{location.pathname}</p><button onClick={() => navigate(-1)}>Back</button></>;
}
function renderDeepLink() {
  return testingRender(<StrictMode><MemoryRouter initialEntries={["/previous", "/telegram-app"]} initialIndex={1}>
    <Routes><Route path="/previous" element={<p>Previous page</p>} />
      <Route path="/telegram-app" element={<TelegramLanguageProvider lang="EN" setLang={() => {}}><TelegramMiniApp /></TelegramLanguageProvider>} />
      <Route path="/telegram-app/shop" element={<CatalogDestination />} />
      <Route path="/telegram-app/product/:id" element={<ProductDestination />} />
    </Routes></MemoryRouter></StrictMode>);
}
function setupDeepLink(raw = "product_49") {
  window.Telegram = { WebApp: { platform: "ios", initData: "signed-launch", initDataUnsafe: { start_param: raw }, ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  Object.defineProperty(window.Telegram.WebApp.initDataUnsafe, "user", { get() { throw new Error("Do not trust identity"); } });
  const post = vi.fn(url => Promise.resolve({ data: url.endsWith("/validate") ? { valid: true } : { valid: true, linked: false } }));
  axios.create.mockReturnValue({ post });
  return post;
}
it("opens a public product without a token or linked account and replaces once under StrictMode", async () => {
  const post = setupDeepLink();
  renderDeepLink();
  await screen.findByText("/telegram-app/product/49");
  expect(localStorage.getItem("token")).toBeNull();
  expect(post.mock.calls.filter(([url]) => url.endsWith("/validate")).every(([, body]) => body.init_data === "signed-launch")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(await screen.findByText("Previous page")).toBeInTheDocument();
});
it("routes product_54 only after the backend validates the launch payload", async () => {
  setupDeepLink("product_54");
  renderDeepLink();
  await screen.findByText("/telegram-app/product/54");
});
it("routes startapp=shop to the existing Shop after initData validation", async () => {
  const post = setupDeepLink("shop");
  renderDeepLink();
  await screen.findByText("Catalog destination");
  expect(post).toHaveBeenCalledWith("/telegram-mini-app/validate", { init_data: "signed-launch" });
});
it("does not navigate from startapp=shop while validation is pending", async () => {
  setupDeepLink("shop");
  let resolveValidation;
  axios.create.mockReturnValue({ post: vi.fn(url => url.endsWith("/validate")
    ? new Promise(resolve => { resolveValidation = resolve; })
    : Promise.resolve({ data: { valid: true, linked: false } })) });
  renderDeepLink();
  await screen.findByText("Opening Blue Boy Shop...");
  expect(screen.queryByText("Catalog destination")).not.toBeInTheDocument();
  await act(async () => resolveValidation({ data: { valid: true } }));
  await screen.findByText("Catalog destination");
});
it("does not navigate from startapp=shop when initData validation fails", async () => {
  const post = setupDeepLink("shop");
  post.mockImplementation(() => Promise.resolve({ data: { valid: false } }));
  renderDeepLink();
  await screen.findByRole("alert");
  expect(screen.queryByText("Catalog destination")).not.toBeInTheDocument();
});
it("does not auto-navigate from product_54 when initData validation fails", async () => {
  const post = setupDeepLink("product_54");
  post.mockImplementation(url => Promise.resolve({ data: url.endsWith("/validate") ? { valid: false } : { valid: true, linked: false } }));
  renderDeepLink();
  await screen.findByRole("alert");
  expect(screen.queryByText("/telegram-app/product/54")).not.toBeInTheDocument();
});
it("does not navigate while initData validation is pending", async () => {
  setupDeepLink("product_54");
  let resolveValidation;
  axios.create.mockReturnValue({ post: vi.fn(url => url.endsWith("/validate")
    ? new Promise(resolve => { resolveValidation = resolve; })
    : Promise.resolve({ data: { valid: true, linked: false } })) });
  renderDeepLink();
  await screen.findByText("Opening Blue Boy Shop...");
  expect(screen.queryByText("/telegram-app/product/54")).not.toBeInTheDocument();
  await act(async () => resolveValidation({ data: { valid: true } }));
  await screen.findByText("/telegram-app/product/54");
});
it.each([undefined, "product_0", "../admin", "https://example.com", "product_49_extra"])("keeps ordinary entry for invalid/missing hint %s", async raw => {
  setupDeepLink(raw);
  window.Telegram.WebApp.initDataUnsafe.start_param = raw;
  renderDeepLink();
  await screen.findByText(langData.EN.telegramGuestDescription);
  expect(screen.queryByText("/telegram-app/product/49")).not.toBeInTheDocument();
});
it("preserves product destination until secure restoration completes", async () => {
  setupDeepLink();
  localStorage.setItem("token", "existing-token");
  let resolve;
  const post = vi.fn(() => new Promise(done => { resolve = done; }));
  axios.create.mockReturnValue({ post });
  renderDeepLink();
  expect(screen.getByText("Opening Blue Boy Shop...")).toBeInTheDocument();
  await act(async () => resolve({ data: { restored: true, user: loginUser } }));
  await screen.findByText("/telegram-app/product/49");
  expect(post).toHaveBeenCalledExactlyOnceWith("/telegram-mini-app/restore-session", { init_data: "signed-launch" }, { headers: { Authorization: "Bearer existing-token" } });
  expect(await verifyTelegramSession({ post: vi.fn() })).toBe("existing-token");
});
it.each([401, 503])("still permits public browsing after restore failure %s", async status => {
  setupDeepLink();
  localStorage.setItem("token", "existing-token");
  const post = vi.fn(url => url === "/telegram-mini-app/restore-session"
    ? Promise.reject({ response: { status } })
    : Promise.resolve({ data: { valid: true } }));
  axios.create.mockReturnValue({ post });
  renderDeepLink();
  await screen.findByText("/telegram-app/product/49");
  expect(post).toHaveBeenCalledWith("/telegram-mini-app/validate", { init_data: "signed-launch" });
});

it("updates preview labels in all languages without starting validation", () => {
  render(<TelegramMiniApp />);
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    const t = langData[lang];
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(t.blueBoyShop);
    for (const key of ["telegramWelcome", "telegramShopDirect"]) expect(screen.getByText(t[key])).toBeInTheDocument();
    expect(screen.getByRole("link", { name: t.browseProductsAction })).toHaveAttribute("href", "/telegram-app/shop");
    expect(screen.getByRole("main")).not.toHaveAttribute("data-telegram-theme");
    expectNoCustomerDiagnostics();
  }
  expect(axios.create).not.toHaveBeenCalled();
});

it("translates validation and linked login states without restarting requests or changing identity and theme", async () => {
  let resolveValidation;
  let resolveLogin;
  const post = vi.fn()
    .mockImplementationOnce(() => new Promise(resolve => { resolveValidation = resolve; }))
    .mockResolvedValueOnce({ data: { valid: true, linked: true, account: { name: "Linked", email: loginUser.email } } })
    .mockImplementationOnce(() => new Promise(resolve => { resolveLogin = resolve; }));
  const get = vi.fn().mockResolvedValue({ data: loginUser });
  axios.create.mockReturnValue({ post, get });
  window.Telegram = { WebApp: { platform: "ios", version: "9.0", colorScheme: "dark", initData: "translated-launch", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  render(<TelegramMiniApp />);
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    expect(screen.getByText(langData[lang].telegramOpeningShop)).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
    expectNoCustomerDiagnostics();
    expect(post).toHaveBeenCalledTimes(1);
  }
  await act(async () => resolveValidation({ data: { valid: true, telegram_user: { id: "123456", first_name: "Sok Dara", username: "customer_raw" } } }));
  await screen.findByRole("button", { name: langData.CN.telegramContinueToShop });
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    const t = langData[lang];
    expect(screen.getByText(t.telegramWelcomeBack.replace("{name}", "Linked"))).toBeInTheDocument();
    expect(screen.getByText(loginUser.email)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t.telegramContinueToShop })).toBeEnabled();
    expectNoCustomerDiagnostics();
    expect(post).toHaveBeenCalledTimes(2);
  }
  fireEvent.click(screen.getByRole("button", { name: langData.CN.telegramContinueToShop }));
  for (const lang of ["KH", "CN", "EN"]) {
    changeLanguage(lang);
    expect(screen.getByRole("button", { name: langData[lang].telegramSigningIn })).toBeDisabled();
    expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
    expect(post).toHaveBeenCalledTimes(3);
  }
  await act(async () => resolveLogin(loginResponse()));
  expect(await screen.findByText("Catalog destination")).toBeInTheDocument();
  expect(screen.getByTestId("navigation-type")).toHaveTextContent("REPLACE");
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    expect(screen.queryByText(`${langData[lang].telegramSignedIn} ✅`)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: langData[lang].telegramEnterShop })).not.toBeInTheDocument();
    expect(localStorage.getItem("token")).toBe("new-token");
    expect(JSON.parse(localStorage.getItem("user"))).toEqual(loginUser);
    expect(axios.defaults.headers.common.Authorization).toBe("Bearer new-token");
    expect(post).toHaveBeenCalledTimes(3);
    expect(get).toHaveBeenCalledExactlyOnceWith("/me", { headers: { Authorization: "Bearer new-token" } });
  }
  const boundApi = { post: vi.fn(), get: vi.fn() };
  expect(await verifyTelegramSession(boundApi)).toBe("new-token");
  expect(boundApi.post).not.toHaveBeenCalled();
  expect(boundApi.get).not.toHaveBeenCalled();
  expect(window.Telegram.WebApp.ready).toHaveBeenCalledOnce();
  expect(window.Telegram.WebApp.onEvent).toHaveBeenCalledOnce();
});

it.each([
  ["Invalid email or password.", "telegramLinkInvalidCredentials"],
  ["Telegram session could not be verified. Reopen the Mini App.", "telegramSessionUnverified"],
  ["A customer account is required.", "telegramCustomerRequired"],
  ["This Telegram account is already linked.", "telegramAlreadyLinked"],
  ["This BBS account is already linked to another Telegram account.", "telegramBbsAlreadyLinked"],
  ["Too many attempts. Please try again later.", "rateLimited"],
  ["secret backend detail", "telegramLinkFailed"],
  ["__proto__", "telegramLinkFailed"],
])("translates the stored safe link failure without another request: %s", async (message, key) => {
  const post = vi.fn().mockResolvedValueOnce({ data: { valid: true } })
    .mockResolvedValueOnce({ data: { valid: true, linked: false } })
    .mockRejectedValueOnce({ response: { data: { message } } });
  await renderUnlinked(post);
  fillLinkForm();
  fireEvent.submit(screen.getByRole("form", { name: langData.EN.telegramExistingAccountTitle }));
  const reopen = key === "telegramSessionUnverified";
  await screen.findByRole(reopen ? "note" : "alert");
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    const t = langData[lang];
    expect(screen.getByRole(reopen ? "note" : "alert")).toHaveTextContent(reopen ? t.telegramReopenShop : key === "rateLimited" ? t.emailChange.limited : t[key]);
    if (reopen) {
      expect(screen.queryByRole("form", { name: t.telegramExistingAccountTitle })).not.toBeInTheDocument();
      expect(screen.queryByLabelText(t.password)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: t.telegramConnectAccountAction })).not.toBeInTheDocument();
    } else {
      expect(screen.getByRole("form", { name: t.telegramExistingAccountTitle })).toBeInTheDocument();
      expect(screen.getByLabelText(t.email)).toHaveValue("customer@example.com");
      expect(screen.getByLabelText(t.password)).toHaveValue("");
      expect(screen.getByRole("button", { name: t.telegramConnectAccountAction })).toBeEnabled();
    }
    expect(post).toHaveBeenCalledTimes(3);
    expect(localStorage.getItem("token")).toBeNull();
  }
});

it("keeps an in-flight account link and refresh intact through language changes", async () => {
  let resolveLink;
  let resolveStatus;
  const post = vi.fn().mockResolvedValueOnce({ data: { valid: true } })
    .mockResolvedValueOnce({ data: { valid: true, linked: false } })
    .mockImplementationOnce(() => new Promise(resolve => { resolveLink = resolve; }))
    .mockImplementationOnce(() => new Promise(resolve => { resolveStatus = resolve; }));
  await renderUnlinked(post);
  fillLinkForm();
  const form = screen.getByRole("form", { name: langData.EN.telegramExistingAccountTitle });
  fireEvent.submit(form);
  for (const lang of ["KH", "CN", "EN"]) {
    changeLanguage(lang);
    expect(screen.getByRole("button", { name: langData[lang].telegramLinking })).toBeDisabled();
    fireEvent.submit(form);
    expect(post).toHaveBeenCalledTimes(3);
  }
  await act(async () => resolveLink({ data: { linked: true } }));
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    expect(screen.getByText(langData[lang].telegramOpeningShop)).toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(4);
  }
  await act(async () => resolveStatus({ data: { valid: true, linked: true, account: { name: loginUser.name, email: loginUser.email } } }));
  expect(screen.getByText(langData.CN.telegramAccountConnected)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: langData.CN.telegramContinueToShop })).toBeEnabled();
  expect(localStorage.getItem("token")).toBeNull();
});

it.each([
  ["Link an existing BBS customer account first.", "telegramLinkFirst"],
  ["Telegram session could not be verified. Reopen the Mini App.", "telegramSessionUnverified"],
  ["Too many attempts. Please try again later.", "rateLimited"],
  ["secret exchange failure", "telegramLoginFailed"],
])("translates a login failure and retains previous auth without re-exchanging: %s", async (message, key) => {
  const { post, get } = await setupLogin(() => Promise.reject({ response: { data: { message } } }));
  localStorage.setItem("token", "old-token");
  localStorage.setItem("user", "old-user");
  fireEvent.click(screen.getByRole("button", { name: langData.EN.telegramContinueToShop }));
  const reopen = key === "telegramSessionUnverified";
  await screen.findByRole(reopen ? "note" : "alert");
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    const t = langData[lang];
    expect(screen.getByRole(reopen ? "note" : "alert")).toHaveTextContent(reopen ? t.telegramReopenShop : key === "rateLimited" ? t.emailChange.limited : t[key]);
    if (reopen) expect(screen.queryByRole("button", { name: t.telegramContinueToShop })).not.toBeInTheDocument();
    else expect(screen.getByRole("button", { name: t.telegramContinueToShop })).toBeEnabled();
    expect(localStorage.getItem("token")).toBe("old-token");
    expect(localStorage.getItem("user")).toBe("old-user");
    expect(post).toHaveBeenCalledTimes(3);
    expect(get).not.toHaveBeenCalled();
  }
});

it("translates restoration without repeating it and retains its binding after automatic navigation", async () => {
  let resolve;
  const get = vi.fn(() => new Promise(done => { resolve = done; }));
  const { post } = setupRestore(get, false, "dark");
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    const t = langData[lang];
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(t.blueBoyShop);
    expect(screen.getByRole("status")).toHaveTextContent(t.telegramOpeningShop);
    expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
    expectNoCustomerDiagnostics();
    expect(post).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("token")).toBe("existing-token");
  }
  await act(async () => resolve({ data: loginUser }));
  expect(await screen.findByText("Catalog destination")).toBeInTheDocument();
  expect(screen.getByTestId("navigation-type")).toHaveTextContent("REPLACE");
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    expect(screen.queryByText(`${langData[lang].telegramSignedIn} ✅`)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: langData[lang].telegramEnterShop })).not.toBeInTheDocument();
    expect(localStorage.getItem("token")).toBe("existing-token");
    expect(JSON.parse(localStorage.getItem("user"))).toEqual(loginUser);
    expect(axios.defaults.headers.common.Authorization).toBe("Bearer existing-token");
    expect(post).toHaveBeenCalledTimes(1);
  }
  const boundApi = { post: vi.fn(), get: vi.fn() };
  expect(await verifyTelegramSession(boundApi)).toBe("existing-token");
  expect(boundApi.post).not.toHaveBeenCalled();
  expect(boundApi.get).not.toHaveBeenCalled();
  expect(window.Telegram.WebApp.onEvent).toHaveBeenCalledOnce();
});

it("translates a restore error while retaining retry, token and theme", async () => {
  const get = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ data: loginUser });
  const { post } = setupRestore(get, false, "dark");
  await screen.findByRole("alert");
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    const t = langData[lang];
    expect(screen.getByRole("alert")).toHaveTextContent(t.telegramRestoreSessionFailed);
    expect(screen.getByRole("button", { name: t.retry })).toBeEnabled();
    expect(screen.queryByRole("button", { name: t.telegramContinueToShop })).not.toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("token")).toBe("existing-token");
    expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  }
  fireEvent.click(screen.getByRole("button", { name: langData.CN.retry }));
  await screen.findByText("Catalog destination");
  expect(post).toHaveBeenCalledTimes(2);
  expect(post.mock.calls.every(([url]) => url === "/telegram-mini-app/restore-session")).toBe(true);
});

it("keeps the normal-entry session restore request stable during language changes", async () => {
  let resolveAccount;
  let resolveUser;
  const post = vi.fn().mockResolvedValueOnce({ data: { valid: true } })
    .mockImplementationOnce(() => new Promise(resolve => { resolveAccount = resolve; }));
  const get = vi.fn(() => new Promise(resolve => { resolveUser = resolve; }));
  axios.create.mockReturnValue({ post, get });
  window.Telegram = { WebApp: { platform: "ios", initData: "normal-restore-launch", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  render(<TelegramMiniApp />);
  await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
  localStorage.setItem("token", "existing-token");
  await act(async () => resolveAccount({ data: { valid: true, linked: true, account: { name: loginUser.name, email: loginUser.email } } }));
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    expect(screen.getByText(langData[lang].telegramOpeningShop)).toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenCalledExactlyOnceWith("/me", { headers: { Authorization: "Bearer existing-token" } });
  }
  await act(async () => resolveUser({ data: loginUser }));
  expect(await screen.findByText("Catalog destination")).toBeInTheDocument();
  expect(localStorage.getItem("token")).toBe("existing-token");
  const boundApi = { post: vi.fn() };
  expect(await verifyTelegramSession(boundApi)).toBe("existing-token");
  expect(boundApi.post).not.toHaveBeenCalled();
});

function EntryNavigationProbe() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  return <>
    <output aria-label="Entry route">{location.pathname} {navigationType}</output>
    <button onClick={() => navigate(-1)}>Previous history entry</button>
    <button onClick={() => navigate("/telegram-app", { replace: true })}>Return to entry</button>
    <button onClick={() => navigate("/telegram-app", { replace: true, state: { telegramLogout: "confirmed" } })}>Show signed-out entry</button>
  </>;
}

// Entry success now leaves the entry route. Keep its logout/security regressions
// exercising the unchanged real control in the destination where it belongs.
function LogoutShopHost() {
  const [theme, setTheme] = useState(window.Telegram.WebApp.colorScheme);
  const [user, setUser] = useState(getTelegramSessionUser);
  useEffect(() => {
    const webApp = window.Telegram.WebApp;
    const themeChanged = () => setTheme(webApp.colorScheme);
    const userChanged = () => setUser(getTelegramSessionUser());
    webApp.onEvent("themeChanged", themeChanged);
    window.addEventListener("userChanged", userChanged);
    return () => {
      webApp.offEvent("themeChanged", themeChanged);
      window.removeEventListener("userChanged", userChanged);
    };
  }, []);
  return <main data-telegram-theme={theme}><TelegramLanguageSelector />
    <p>Catalog destination</p>{user && <TelegramLogoutButton />}
  </main>;
}

function renderLogoutEntry() {
  return renderWithLanguage(<MemoryRouter initialEntries={["/previous", "/telegram-app"]} initialIndex={1}>
    <EntryNavigationProbe />
    <Routes>
      <Route path="/previous" element={<p>Previous page</p>} />
      <Route path="/telegram-app" element={<TelegramMiniApp />} />
      <Route path="/telegram-app/product/:id" element={<p>Product destination</p>} />
      <Route path="/telegram-app/shop" element={<LogoutShopHost />} />
      <Route path="/login" element={<p>Website login destination</p>} />
    </Routes>
  </MemoryRouter>);
}

async function setupEntryLogout({ mode = "restored", logout = () => Promise.resolve({ status: 200, data: {} }) } = {}) {
  window.Telegram = { WebApp: { platform: "ios", colorScheme: "dark", initData: "logout-launch", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  if (mode === "restored") {
    localStorage.setItem("token", "existing-token");
    localStorage.setItem("user", JSON.stringify(loginUser));
    axios.defaults.headers.common.Authorization = "Bearer existing-token";
  }
  const post = vi.fn(url => {
    if (url === "/logout") return logout();
    if (url === "/telegram-mini-app/restore-session") return Promise.resolve({ data: { restored: true, user: loginUser } });
    if (url === "/telegram-mini-app/validate") return Promise.resolve({ data: { valid: true, telegram_user: { id: "123" } } });
    if (url === "/telegram-mini-app/link-status") return Promise.resolve({ data: { valid: true, linked: true, account: { name: loginUser.name, email: loginUser.email } } });
    if (url === "/telegram-mini-app/login") return Promise.resolve(loginResponse());
    return Promise.reject(new Error("Unexpected endpoint"));
  });
  const get = vi.fn().mockResolvedValue({ data: loginUser });
  const remove = vi.fn();
  axios.create.mockReturnValue({ post, get, delete: remove });
  renderLogoutEntry();
  if (mode === "manual") {
    await screen.findByRole("button", { name: langData.EN.telegramContinueToShop });
    expect(screen.queryByRole("button", { name: langData.EN.logout })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: langData.EN.telegramContinueToShop }));
  }
  await screen.findByText("Catalog destination");
  expect(screen.getByLabelText("Entry route")).toHaveTextContent("/telegram-app/shop REPLACE");
  return { post, get, remove };
}

function confirmEntryLogout(lang = "EN") {
  fireEvent.click(screen.getByRole("button", { name: langData[lang].logout }));
  const dialog = screen.getByRole("dialog", { name: langData[lang].telegramLogoutConfirmTitle });
  fireEvent.click(within(dialog).getByRole("button", { name: langData[lang].telegramSignOut }));
}

it.each(["restored", "manual"])("returns to logged-out entry after shared expiration of a %s session without logging in automatically", async mode => {
  const { post, get, remove } = await setupEntryLogout({ mode });
  selectTelegramLanguage("CN", within(screen.getByRole("main")).getByRole("combobox"));
  localStorage.setItem("bbs.theme", "dark");
  const saved = saveTelegramCheckoutDraft({ selectedAddressId: 11, deliveryNote: "Keep my choices", paymentMethod: "ABA" });
  const token = localStorage.getItem("token");
  const loginCalls = post.mock.calls.filter(([url]) => url === "/telegram-mini-app/login").length;
  const getCalls = get.mock.calls.length;
  act(() => { invalidateTelegramSessionIfCurrent(token); });
  expect(screen.queryByRole("button", { name: langData.CN.logout })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Return to entry" }));
  await screen.findByRole("button", { name: langData.CN.telegramContinueToShop });
  expect(screen.queryByText(`${langData.CN.telegramSignedIn} ✅`)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: langData.CN.logout })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: langData.CN.telegramEnterShop })).not.toBeInTheDocument();
  expect(localStorage.getItem("token")).toBeNull(); expect(localStorage.getItem("user")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(readTelegramCheckoutDraft()).toBeNull();
  expect(JSON.parse(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY))).toEqual(saved);
  expect(localStorage.getItem("lang")).toBe("CN"); expect(localStorage.getItem("bbs.theme")).toBe("dark");
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  expect(post.mock.calls.filter(([url]) => url === "/telegram-mini-app/login")).toHaveLength(loginCalls);
  expect(post.mock.calls.some(([url]) => url === "/logout")).toBe(false);
  expect(get).toHaveBeenCalledTimes(getCalls); expect(remove).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Entry route")).toHaveTextContent("/telegram-app REPLACE");
});

it("shows reopen guidance if the original launch is stale after restored-session expiration", async () => {
  const { post } = await setupEntryLogout();
  post.mockRejectedValue({ response: { status: 401 } });
  act(() => { invalidateTelegramSessionIfCurrent("existing-token"); });
  fireEvent.click(screen.getByRole("button", { name: "Return to entry" }));
  await screen.findByText(langData.EN.telegramReopenShop);
  expect(screen.queryByText(`${langData.EN.telegramSignedIn} ✅`)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: langData.EN.logout })).not.toBeInTheDocument();
  expect(post.mock.calls.some(([url]) => url === "/telegram-mini-app/login")).toBe(false);
});

it("ignores an old-token invalidation on the verified shop destination", async () => {
  const { post } = await setupEntryLogout();
  const calls = post.mock.calls.length;
  act(() => { invalidateTelegramSessionIfCurrent("old-token"); });
  expect(screen.getByText("Catalog destination")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: langData.EN.logout })).toBeEnabled();
  expect(localStorage.getItem("token")).toBe("existing-token");
  expect(getTelegramSessionUser()).toEqual(loginUser);
  expect(post).toHaveBeenCalledTimes(calls);
});

it.each(["restored", "manual"])("logs out the %s session from Shop and replace-navigates to the simple entry", async mode => {
  const { post, remove } = await setupEntryLogout({ mode });
  const token = localStorage.getItem("token");
  saveTelegramCheckoutDraft({ selectedAddressId: 11, shippingMethod: "J&T Express", deliveryLocation: "Original address", deliveryNote: "Private note", paymentMethod: "ABA" });
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).not.toBeNull();
  selectTelegramLanguage("KH", within(screen.getByRole("main")).getByRole("combobox"));
  localStorage.setItem("bbs.theme", "dark");
  expect(screen.getByRole("button", { name: langData.KH.logout })).toBeEnabled();
  confirmEntryLogout("KH");
  await screen.findByRole("button", { name: langData.KH.telegramContinueToShop });
  expect(screen.getByText(langData.KH.telegramWelcomeBack.replace("{name}", loginUser.name))).toBeInTheDocument();
  expect(screen.getByText(langData.KH.telegramSignedOut)).toBeInTheDocument();
  expect(screen.queryByText(`${langData.KH.telegramSignedIn} ✅`)).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: langData.KH.telegramEnterShop })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: langData.KH.logout })).not.toBeInTheDocument();
  expect(screen.queryByRole("form", { name: langData.KH.telegramExistingAccountTitle })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: langData.KH.browseProductsAction })).toHaveAttribute("href", "/telegram-app/shop");
  expect(screen.getByLabelText("Entry route")).toHaveTextContent("/telegram-app REPLACE");
  expect(post).toHaveBeenCalledWith("/logout", {}, { headers: { Authorization: `Bearer ${token}` } });
  expect(post.mock.calls.filter(([url]) => url === "/logout")).toHaveLength(1);
  expect(post.mock.calls.filter(([url]) => url === "/telegram-mini-app/login")).toHaveLength(mode === "manual" ? 1 : 0);
  expect(post.mock.calls.some(([url]) => url === "/telegram-mini-app/link-existing")).toBe(false);
  expect(remove).not.toHaveBeenCalled();
  expect(localStorage.getItem("token")).toBeNull();
  expect(localStorage.getItem("user")).toBeNull();
  expect(axios.defaults.headers.common.Authorization).toBeUndefined();
  expect(getTelegramSessionUser()).toBeNull();
  expect(readTelegramCheckoutDraft()).toBeNull();
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
  expect(localStorage.getItem("lang")).toBe("KH");
  expect(localStorage.getItem("bbs.theme")).toBe("dark");
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  // The logout confirmation has its own portal theme subscriber while open;
  // after it closes only the current entry route's listener remains active.
  expect(window.Telegram.WebApp.onEvent.mock.calls.filter(([event]) => event === "themeChanged")).toHaveLength(4);
  expect(window.Telegram.WebApp.offEvent.mock.calls.filter(([event]) => event === "themeChanged")).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: "Previous history entry" }));
  expect(await screen.findByText("Previous page")).toBeInTheDocument();
});

it.each([
  [401, "telegramSignedOut"],
  [500, "logoutLocalOnly"],
  ["network", "logoutLocalOnly"],
  ["timeout", "logoutLocalOnly"],
])("returns safely to entry with a translated logout outcome after %s", async (failure, noticeKey) => {
  const logout = () => Promise.reject(typeof failure === "number" ? { response: { status: failure } }
    : { code: failure === "timeout" ? "ECONNABORTED" : "ERR_NETWORK" });
  const { post } = await setupEntryLogout({ logout });
  confirmEntryLogout();
  await screen.findByRole("button", { name: langData.EN.telegramContinueToShop });
  const requestCount = post.mock.calls.length;
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    expect(screen.getByText(langData[lang][noticeKey])).toBeInTheDocument();
    expect(screen.getByRole("button", { name: langData[lang].telegramContinueToShop })).toBeEnabled();
    expect(screen.queryByRole("button", { name: langData[lang].logout })).not.toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(requestCount);
  }
  expect(localStorage.getItem("token")).toBeNull();
  expect(localStorage.getItem("user")).toBeNull();
  expect(screen.getByLabelText("Entry route")).toHaveTextContent("/telegram-app REPLACE");
  expect(screen.queryByText("Website login destination")).not.toBeInTheDocument();
});

it("keeps logout in flight across language changes and sends one request for duplicate clicks", async () => {
  let resolveLogout;
  const { post } = await setupEntryLogout({ logout: () => new Promise(resolve => { resolveLogout = resolve; }) });
  fireEvent.click(screen.getByRole("button", { name: langData.EN.logout }));
  const dialog = screen.getByRole("dialog", { name: langData.EN.telegramLogoutConfirmTitle });
  expect(post.mock.calls.filter(([url]) => url === "/logout")).toHaveLength(0);
  const confirm = within(dialog).getByRole("button", { name: langData.EN.telegramSignOut });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  for (const lang of ["EN", "KH", "CN"]) {
    selectTelegramLanguage(lang, within(screen.getByRole("main")).getByRole("combobox"));
    const translatedDialog = screen.getByRole("dialog", { name: langData[lang].telegramLogoutConfirmTitle });
    expect(within(translatedDialog).getByRole("button", { name: langData[lang].telegramSigningOut })).toBeDisabled();
    expect(within(translatedDialog).getByRole("button", { name: langData[lang].cancel })).toBeDisabled();
    expect(post.mock.calls.filter(([url]) => url === "/logout")).toHaveLength(1);
    expect(localStorage.getItem("token")).toBe("existing-token");
    expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  }
  await act(async () => resolveLogout({ status: 200, data: {} }));
  await screen.findByRole("button", { name: langData.CN.telegramContinueToShop });
  expect(screen.getByText(langData.CN.telegramSignedOut)).toBeInTheDocument();
  expect(localStorage.getItem("lang")).toBe("CN");
});

it("logs in again with the existing link and verifies a fresh token after logout", async () => {
  const { post, get, remove } = await setupEntryLogout();
  confirmEntryLogout();
  await screen.findByRole("button", { name: langData.EN.telegramContinueToShop });
  expect(screen.getByText(langData.EN.telegramSignedOut)).toBeInTheDocument();
  expect(post.mock.calls.filter(([url]) => url === "/telegram-mini-app/login")).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: langData.EN.telegramContinueToShop }));
  await screen.findByText("Catalog destination");
  expect(screen.queryByText(langData.EN.telegramSignedOut)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: langData.EN.logout })).toBeEnabled();
  expect(screen.queryByRole("link", { name: langData.EN.telegramEnterShop })).not.toBeInTheDocument();
  expect(post).toHaveBeenCalledWith("/telegram-mini-app/login", { init_data: "logout-launch" });
  expect(post.mock.calls.filter(([url]) => url === "/telegram-mini-app/login")).toHaveLength(1);
  expect(get).toHaveBeenCalledExactlyOnceWith("/me", { headers: { Authorization: "Bearer new-token" } });
  expect(localStorage.getItem("token")).toBe("new-token");
  expect(getTelegramSessionUser()).toEqual(loginUser);
  expect(post.mock.calls.some(([url]) => url === "/telegram-mini-app/link-existing")).toBe(false);
  expect(remove).not.toHaveBeenCalled();
});

it.each(["validate", "link-status"])("shows reopen guidance for a strict %s 401 without repeating auth requests", async route => {
  const post = vi.fn(url => url === `/telegram-mini-app/${route}`
    ? Promise.reject({ response: { status: 401 } })
    : Promise.resolve({ data: { valid: true } }));
  axios.create.mockReturnValue({ post });
  window.Telegram = { WebApp: { platform: "ios", initData: "stale-launch", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  render(<TelegramMiniApp />);
  await screen.findByText(langData.EN.telegramReopenShop);
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    expect(screen.getByRole("note")).toHaveTextContent(langData[lang].telegramReopenShop);
    expect(screen.getByRole("note")).toHaveTextContent(langData[lang].telegramReopenInstructions);
    expect(screen.queryByRole("button", { name: langData[lang].telegramContinueToShop })).not.toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(route === "validate" ? 1 : 2);
  }
  expect(post.mock.calls.every(([, body]) => body.init_data === "stale-launch")).toBe(true);
  expect(localStorage.getItem("token")).toBeNull();
});

it("shows reopen guidance when launch data expires before the explicit login", async () => {
  const { post, get } = await setupLogin(() => Promise.reject({ response: { status: 401, data: { message: "Telegram session could not be verified. Reopen the Mini App." } } }));
  fireEvent.click(screen.getByRole("button", { name: langData.EN.telegramContinueToShop }));
  await screen.findByText(langData.EN.telegramReopenShop);
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    expect(screen.getByRole("note")).toHaveTextContent(langData[lang].telegramReopenShop);
    expect(screen.getByRole("note")).toHaveTextContent(langData[lang].telegramReopenInstructions);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: langData[lang].telegramContinueToShop })).not.toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(3);
  }
  expect(get).not.toHaveBeenCalled();
  expect(localStorage.getItem("token")).toBeNull();
});

it("does not replay a product launch hint after logout", async () => {
  const { post } = await setupEntryLogout();
  window.Telegram.WebApp.initDataUnsafe = { start_param: "product_49" };
  confirmEntryLogout();
  await screen.findByRole("button", { name: langData.EN.telegramContinueToShop });
  expect(screen.getByLabelText("Entry route")).toHaveTextContent("/telegram-app REPLACE");
  expect(screen.queryByText("Product destination")).not.toBeInTheDocument();
  expect(post.mock.calls.filter(([url]) => url === "/logout")).toHaveLength(1);
});

it("does not let a late restoration repopulate entry after same-route logout navigation", async () => {
  let resolveRestore;
  const post = vi.fn(url => url === "/telegram-mini-app/restore-session"
    ? new Promise(resolve => { resolveRestore = resolve; })
    : Promise.resolve({ data: url.endsWith("/validate") ? { valid: true } : { valid: true, linked: true, account: { name: "Linked customer", email: loginUser.email } } }));
  axios.create.mockReturnValue({ post });
  window.Telegram = { WebApp: { platform: "ios", initData: "late-restore-launch", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  localStorage.setItem("token", "old-token");
  localStorage.setItem("user", JSON.stringify(loginUser));
  renderLogoutEntry();
  expect(screen.getByText(langData.EN.telegramOpeningShop)).toBeInTheDocument();
  // Model successful scoped cleanup by a shared logout control before replacing
  // the entry route; the outstanding restore must belong to the old instance.
  clearTelegramSessionBinding();
  localStorage.removeItem("token");
  localStorage.removeItem("user");
  fireEvent.click(screen.getByRole("button", { name: "Show signed-out entry" }));
  await screen.findByRole("button", { name: langData.EN.telegramContinueToShop });
  await act(async () => resolveRestore({ data: { restored: true, user: loginUser } }));
  expect(screen.queryByText(`${langData.EN.telegramSignedIn} ✅`)).not.toBeInTheDocument();
  expect(screen.queryByText(loginUser.name)).not.toBeInTheDocument();
  expect(screen.getByText(langData.EN.telegramSignedOut)).toBeInTheDocument();
  expect(localStorage.getItem("token")).toBeNull();
  expect(localStorage.getItem("user")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
});

it("does not clear a newer verified session or replace its route when an old logout resolves", async () => {
  let resolveLogout;
  await setupEntryLogout({ logout: () => new Promise(resolve => { resolveLogout = resolve; }) });
  confirmEntryLogout();
  const newerUser = { ...loginUser, id: 456, email: "newer@example.com", name: "Newer Customer" };
  localStorage.setItem("token", "newer-token");
  localStorage.setItem("user", JSON.stringify(newerUser));
  primeTelegramSessionBinding({ initData: "logout-launch", token: "newer-token", account: newerUser, user: newerUser });
  await act(async () => resolveLogout({ status: 200, data: {} }));
  expect(localStorage.getItem("token")).toBe("newer-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(newerUser);
  expect(getTelegramSessionUser()).toEqual(newerUser);
  expect(screen.getByLabelText("Entry route")).toHaveTextContent("/telegram-app/shop REPLACE");
  expect(screen.queryByText(langData.EN.telegramSignedOut)).not.toBeInTheDocument();
});

it("clears an old logout notice after a reload securely restores the signed-in session", async () => {
  localStorage.setItem("token", "restored-again-token");
  window.Telegram = { WebApp: { platform: "ios", initData: "reload-launch", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  const post = vi.fn().mockResolvedValue({ data: { restored: true, user: loginUser } });
  axios.create.mockReturnValue({ post });
  renderWithLanguage(<MemoryRouter initialEntries={[{ pathname: "/telegram-app", state: { telegramLogout: "confirmed" } }]}>
    <Routes><Route path="/telegram-app" element={<TelegramMiniApp />} /><Route path="/telegram-app/shop" element={<CatalogDestination />} /></Routes>
  </MemoryRouter>);
  await screen.findByText("Catalog destination");
  expect(screen.queryByText(langData.EN.telegramSignedOut)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: langData.EN.logout })).not.toBeInTheDocument();
  expect(post).toHaveBeenCalledExactlyOnceWith("/telegram-mini-app/restore-session", { init_data: "reload-launch" }, { headers: { Authorization: "Bearer restored-again-token" } });
});

it("allows public shop browsing after logout without issuing another token", async () => {
  const { post } = await setupEntryLogout();
  confirmEntryLogout();
  await screen.findByRole("link", { name: langData.EN.browseProductsAction });
  fireEvent.click(screen.getByRole("link", { name: langData.EN.browseProductsAction }));
  expect(await screen.findByText("Catalog destination")).toBeInTheDocument();
  expect(localStorage.getItem("token")).toBeNull();
  expect(post.mock.calls.some(([url]) => url === "/telegram-mini-app/login")).toBe(false);
});

it.each(["restored", "manual"].flatMap(mode => ["EN", "KH", "CN"].map(lang => [mode, lang])))(
  "opens and cancels confirmation without changing the %s verified session in %s",
  async (mode, lang) => {
    const { post, get, remove } = await setupEntryLogout({ mode });
    selectTelegramLanguage(lang, within(screen.getByRole("main")).getByRole("combobox"));
    const t = langData[lang];
    const draft = saveTelegramCheckoutDraft({
      selectedAddressId: 11,
      shippingMethod: "J&T Express",
      deliveryLocation: "Original address",
      deliveryNote: "Keep this private note",
      paymentMethod: "ABA",
    });
    const token = localStorage.getItem("token");
    const storedUser = localStorage.getItem("user");
    const binding = getTelegramSessionUser();
    const storedDraft = sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY);
    const authorization = axios.defaults.headers.common.Authorization;
    const route = screen.getByLabelText("Entry route").textContent;
    const postCount = post.mock.calls.length;
    const getCount = get.mock.calls.length;
    const themeListener = window.Telegram.WebApp.onEvent.mock.calls.filter(([event]) => event === "themeChanged").at(-1)[1];

    for (const theme of ["dark", "light"]) {
      act(() => { window.Telegram.WebApp.colorScheme = theme; themeListener(); });
      localStorage.setItem("bbs.theme", theme);
      fireEvent.click(screen.getByRole("button", { name: t.logout }));
      const dialog = screen.getByRole("dialog", { name: t.telegramLogoutConfirmTitle });
      expect(dialog).toBeVisible();
      expect(within(dialog).getByRole("button", { name: t.cancel })).toBeEnabled();
      expect(within(dialog).getByRole("button", { name: t.telegramSignOut })).toBeEnabled();
      expect(post).toHaveBeenCalledTimes(postCount);
      expect(post.mock.calls.some(([url]) => url === "/logout")).toBe(false);
      expect(localStorage.getItem("token")).toBe(token);
      expect(localStorage.getItem("user")).toBe(storedUser);
      expect(getTelegramSessionUser()).toEqual(binding);
      expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBe(storedDraft);
      expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", theme);

      fireEvent.click(within(dialog).getByRole("button", { name: t.cancel }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: t.logout })).toBeEnabled();
      expect(screen.getByText("Catalog destination")).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: t.telegramEnterShop })).not.toBeInTheDocument();
      expect(localStorage.getItem("token")).toBe(token);
      expect(localStorage.getItem("user")).toBe(storedUser);
      expect(axios.defaults.headers.common.Authorization).toBe(authorization);
      expect(getTelegramSessionUser()).toEqual(binding);
      expect(readTelegramCheckoutDraft()).toEqual(draft);
      expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBe(storedDraft);
      expect(localStorage.getItem("lang")).toBe(lang);
      expect(localStorage.getItem("bbs.theme")).toBe(theme);
      expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", theme);
      expect(screen.getByLabelText("Entry route")).toHaveTextContent(route);
      expect(post).toHaveBeenCalledTimes(postCount);
      expect(get).toHaveBeenCalledTimes(getCount);
      expect(remove).not.toHaveBeenCalled();
      const boundApi = { post: vi.fn(), get: vi.fn() };
      expect(await verifyTelegramSession(boundApi)).toBe(token);
      expect(boundApi.post).not.toHaveBeenCalled();
      expect(boundApi.get).not.toHaveBeenCalled();
    }
  },
);

it.each([true, false])("shows only safe collapsible diagnostics with literal opt-in true when DEV=%s", async dev => {
  vi.stubEnv("DEV", dev);
  vi.stubEnv("VITE_TELEGRAM_TECHNICAL_DETAILS", "true");
  const post = vi.fn(url => Promise.resolve({ data: url.endsWith("/validate")
    ? { valid: true, telegram_user: { id: "123456", first_name: "Sok Dara", username: "customer_raw" }, token: "private-token", hash: "private-hash", signature: "private-signature" }
    : { valid: true, linked: false } }));
  axios.create.mockReturnValue({ post });
  window.Telegram = { WebApp: { platform: "ios", version: "9.0", colorScheme: "dark", initData: "secret-signed-launch", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  render(<TelegramMiniApp />);
  await screen.findByRole("button", { name: langData.EN.telegramConnectExistingAccount });
  const summary = screen.getByText(langData.EN.telegramTechnicalDetails);
  expect(summary.tagName).toBe("SUMMARY");
  const details = summary.closest("details");
  expect(details).not.toHaveAttribute("open");
  fireEvent.click(summary);
  expect(screen.getByText("ios")).toBeInTheDocument();
  expect(screen.getByText("9.0")).toBeInTheDocument();
  expect([...details.querySelectorAll("dt")].map(element => element.textContent)).toEqual([
    langData.EN.telegramConnection, langData.EN.telegramPlatform, langData.EN.telegramApiVersion, langData.EN.telegramValidationTitle,
  ]);
  for (const value of ["secret-signed-launch", "123456", "Sok Dara", "customer_raw", "private-token", "private-hash", "private-signature"]) expect(screen.queryByText(value)).not.toBeInTheDocument();
  for (const key of ["telegramId", "telegramFirstName", "telegramUsername"]) expect(screen.queryByText(langData.EN[key])).not.toBeInTheDocument();
  expect(post).toHaveBeenCalledTimes(2);
});

it.each(["browser", "linked", "unlinked"])("allows %s customers to browse products without issuing a token", async mode => {
  const post = vi.fn(url => Promise.resolve({ data: url.endsWith("/validate") ? { valid: true }
    : { valid: true, linked: mode === "linked", account: { name: "Customer", email: loginUser.email } } }));
  axios.create.mockReturnValue({ post });
  if (mode !== "browser") window.Telegram = { WebApp: { platform: "ios", initData: "public-launch", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  render(<TelegramMiniApp />);
  if (mode === "linked") await screen.findByRole("button", { name: langData.EN.telegramContinueToShop });
  if (mode === "unlinked") await screen.findByRole("button", { name: langData.EN.telegramConnectExistingAccount });
  const calls = post.mock.calls.length;
  fireEvent.click(screen.getByRole("link", { name: langData.EN.browseProductsAction }));
  expect(await screen.findByText("Catalog destination")).toBeInTheDocument();
  expect(localStorage.getItem("token")).toBeNull();
  expect(post).toHaveBeenCalledTimes(calls);
  expect(post.mock.calls.some(([url]) => url.endsWith("/login"))).toBe(false);
});

it.each(["validate", "link-status"].flatMap(stage => ["network", 500, 503].map(failure => [stage, failure])))(
  "retries only failed %s stage after %s without issuing a token",
  async (stage, failure) => {
    let failed = false;
    const post = vi.fn(url => {
      if (url === `/telegram-mini-app/${stage}` && !failed) {
        failed = true;
        return Promise.reject(failure === "network" ? new Error("offline") : { response: { status: failure } });
      }
      return Promise.resolve({ data: url.endsWith("/validate") ? { valid: true }
        : { valid: true, linked: true, account: { name: "Customer", email: loginUser.email } } });
    });
    axios.create.mockReturnValue({ post });
    window.Telegram = { WebApp: { platform: "ios", initData: "retry-launch", colorScheme: "dark", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
    render(<StrictMode><TelegramMiniApp /></StrictMode>);
    await screen.findByText(langData.EN.telegramOpenShopFailed);
    const calls = post.mock.calls.length;
    for (const lang of ["KH", "CN", "EN"]) {
      changeLanguage(lang);
      expect(screen.getByText(langData[lang].telegramOpenShopFailed)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: langData[lang].retry })).toBeEnabled();
      expect(post).toHaveBeenCalledTimes(calls);
    }
    fireEvent.click(screen.getByRole("button", { name: langData.EN.retry }));
    await screen.findByRole("button", { name: langData.EN.telegramContinueToShop });
    expect(post.mock.calls.map(([url]) => url)).toEqual(stage === "validate"
      ? ["/telegram-mini-app/validate", "/telegram-mini-app/validate", "/telegram-mini-app/link-status"]
      : ["/telegram-mini-app/validate", "/telegram-mini-app/link-status", "/telegram-mini-app/link-status"]);
    expect(post.mock.calls.every(([, body]) => body.init_data === "retry-launch")).toBe(true);
    expect(localStorage.getItem("token")).toBeNull();
    expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
    expect(screen.queryByText("Catalog destination")).not.toBeInTheDocument();
  },
);

it("does not navigate after token issuance until the new account has been verified", async () => {
  let resolveUser;
  const get = vi.fn(() => new Promise(resolve => { resolveUser = resolve; }));
  const { post } = await setupLogin(() => Promise.resolve(loginResponse()), get);
  fireEvent.click(screen.getByRole("button", { name: langData.EN.telegramContinueToShop }));
  await waitFor(() => expect(get).toHaveBeenCalledOnce());
  expect(localStorage.getItem("token")).toBe("new-token");
  expect(getTelegramSessionUser()).toBeNull();
  expect(screen.queryByText("Catalog destination")).not.toBeInTheDocument();
  expect(screen.queryByText(`${langData.EN.telegramSignedIn} ✅`)).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: langData.EN.telegramEnterShop })).not.toBeInTheDocument();
  for (const lang of ["KH", "CN", "EN"]) {
    changeLanguage(lang);
    expect(screen.getByRole("button", { name: langData[lang].telegramSigningIn })).toBeDisabled();
    expect(post).toHaveBeenCalledTimes(3);
    expect(get).toHaveBeenCalledOnce();
  }
  await act(async () => resolveUser({ data: loginUser }));
  expect(await screen.findByText("Catalog destination")).toBeInTheDocument();
  expect(screen.getByTestId("navigation-type")).toHaveTextContent("REPLACE");
  expect(getTelegramSessionUser()).toEqual(loginUser);
});

it.each(["token", "launch", "generation", "unmount"])("ignores a login token response after a newer %s without overwriting credentials or navigating", async mode => {
  let resolveLogin;
  const { get } = await setupLogin(() => new Promise(resolve => { resolveLogin = resolve; }));
  fireEvent.click(screen.getByRole("button", { name: langData.EN.telegramContinueToShop }));
  const newerUser = { ...loginUser, id: 456, email: "newer@example.com" };
  if (mode === "token") {
    localStorage.setItem("token", "newer-token");
    localStorage.setItem("user", JSON.stringify(newerUser));
    axios.defaults.headers.common.Authorization = "Bearer newer-token";
    primeTelegramSessionBinding({ initData: "fresh-launch", token: "newer-token", account: newerUser, user: newerUser });
  }
  if (mode === "launch") window.Telegram.WebApp.initData = "newer-launch";
  if (mode === "generation") clearTelegramSessionBinding();
  if (mode === "unmount") cleanup();
  await act(async () => resolveLogin(loginResponse()));
  expect(get).not.toHaveBeenCalled();
  expect(localStorage.getItem("token")).toBe(mode === "token" ? "newer-token" : null);
  expect(localStorage.getItem("user")).toBe(mode === "token" ? JSON.stringify(newerUser) : null);
  expect(getTelegramSessionUser()).toEqual(mode === "token" ? newerUser : null);
  expect(axios.defaults.headers.common.Authorization).toBe(mode === "token" ? "Bearer newer-token" : undefined);
  expect(screen.queryByText("Catalog destination")).not.toBeInTheDocument();
  expect(screen.queryByText("Product destination")).not.toBeInTheDocument();
});

it.each(["token", "launch", "generation"])("ignores a late login verification after a newer %s and preserves the newer binding", async mode => {
  let resolveUser;
  const get = vi.fn(() => new Promise(resolve => { resolveUser = resolve; }));
  await setupLogin(() => Promise.resolve(loginResponse()), get);
  fireEvent.click(screen.getByRole("button", { name: langData.EN.telegramContinueToShop }));
  await waitFor(() => expect(get).toHaveBeenCalledOnce());
  const newerUser = { ...loginUser, id: 456, email: "newer@example.com" };
  const token = mode === "token" ? "newer-token" : "new-token";
  const launch = mode === "launch" ? "newer-launch" : "fresh-launch";
  clearTelegramSessionBinding();
  window.Telegram.WebApp.initData = launch;
  localStorage.setItem("token", token);
  localStorage.setItem("user", JSON.stringify(newerUser));
  axios.defaults.headers.common.Authorization = `Bearer ${token}`;
  primeTelegramSessionBinding({ initData: launch, token, account: newerUser, user: newerUser });
  await act(async () => resolveUser({ data: loginUser }));
  expect(localStorage.getItem("token")).toBe(token);
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(newerUser);
  expect(getTelegramSessionUser()).toEqual(newerUser);
  expect(axios.defaults.headers.common.Authorization).toBe(`Bearer ${token}`);
  expect(screen.queryByText("Catalog destination")).not.toBeInTheDocument();
  expect(screen.queryByText("Product destination")).not.toBeInTheDocument();
});

it("rejects an old restoration generation even if the stored token is unchanged", async () => {
  let resolveRestore;
  const get = vi.fn(() => new Promise(resolve => { resolveRestore = resolve; }));
  setupRestore(get);
  const newerUser = { ...loginUser, id: 456, email: "newer@example.com" };
  clearTelegramSessionBinding();
  localStorage.setItem("user", JSON.stringify(newerUser));
  primeTelegramSessionBinding({ initData: "current-launch", token: "existing-token", account: newerUser, user: newerUser });
  await act(async () => resolveRestore({ data: loginUser }));
  expect(localStorage.getItem("token")).toBe("existing-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(newerUser);
  expect(getTelegramSessionUser()).toEqual(newerUser);
  expect(screen.queryByText("Catalog destination")).not.toBeInTheDocument();
});

it.each(["token", "launch", "generation"])("does not use a stale %s restore result to replay a public product destination", async mode => {
  setupDeepLink();
  localStorage.setItem("token", "existing-token");
  let resolveRestore;
  const post = vi.fn(() => new Promise(resolve => { resolveRestore = resolve; }));
  axios.create.mockReturnValue({ post });
  renderDeepLink();
  const newerUser = { ...loginUser, id: 456, email: "newer@example.com" };
  const token = mode === "token" ? "newer-token" : "existing-token";
  const launch = mode === "launch" ? "newer-launch" : "signed-launch";
  clearTelegramSessionBinding();
  window.Telegram.WebApp.initData = launch;
  localStorage.setItem("token", token);
  localStorage.setItem("user", JSON.stringify(newerUser));
  primeTelegramSessionBinding({ initData: launch, token, account: newerUser, user: newerUser });
  await act(async () => resolveRestore({ data: { restored: true, user: loginUser } }));
  expect(screen.queryByText("/telegram-app/product/49")).not.toBeInTheDocument();
  expect(localStorage.getItem("token")).toBe(token);
  expect(getTelegramSessionUser()).toEqual(newerUser);
});

it("reacts to shared expiration during restoration and rejects its late success", async () => {
  let resolveRestore;
  const get = vi.fn(() => new Promise(resolve => { resolveRestore = resolve; }));
  const { post } = setupRestore(get);
  expect(screen.getByText(langData.EN.telegramOpeningShop)).toBeInTheDocument();
  act(() => invalidateTelegramSessionIfCurrent("existing-token"));
  await screen.findByRole("button", { name: langData.EN.telegramContinueToShop });
  await act(async () => resolveRestore({ data: loginUser }));
  expect(screen.queryByText("Catalog destination")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: langData.EN.logout })).not.toBeInTheDocument();
  expect(screen.queryByText(`${langData.EN.telegramSignedIn} ✅`)).not.toBeInTheDocument();
  expect(localStorage.getItem("token")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(post.mock.calls.some(([url]) => url.endsWith("/login") || url === "/logout")).toBe(false);
});

it("retries only /me when a token appears after account lookup without restarting validation or login", async () => {
  let resolveAccount;
  const post = vi.fn().mockResolvedValueOnce({ data: { valid: true } })
    .mockImplementationOnce(() => new Promise(resolve => { resolveAccount = resolve; }));
  const get = vi.fn().mockRejectedValueOnce({ response: { status: 503 } }).mockResolvedValueOnce({ data: loginUser });
  axios.create.mockReturnValue({ post, get });
  window.Telegram = { WebApp: { platform: "ios", initData: "late-token-launch", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  render(<TelegramMiniApp />);
  await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
  localStorage.setItem("token", "late-existing-token");
  localStorage.setItem("user", JSON.stringify(loginUser));
  await act(async () => resolveAccount({ data: { valid: true, linked: true, account: loginUser } }));
  expect(await screen.findByRole("alert")).toHaveTextContent(langData.EN.telegramRestoreSessionFailed);
  expect(localStorage.getItem("token")).toBe("late-existing-token");
  for (const lang of ["KH", "CN", "EN"]) {
    changeLanguage(lang);
    expect(screen.getByRole("alert")).toHaveTextContent(langData[lang].telegramRestoreSessionFailed);
    expect(post).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenCalledOnce();
  }
  fireEvent.click(screen.getByRole("button", { name: langData.EN.retry }));
  expect(await screen.findByText("Catalog destination")).toBeInTheDocument();
  expect(screen.getByTestId("navigation-type")).toHaveTextContent("REPLACE");
  expect(get).toHaveBeenCalledTimes(2);
  expect(get.mock.calls.every(([url, config]) => url === "/me" && config.headers.Authorization === "Bearer late-existing-token")).toBe(true);
  expect(post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/validate", "/telegram-mini-app/link-status"]);
  expect(getTelegramSessionUser()).toEqual(loginUser);
});

it.each(["token", "launch", "generation"])("rejects late normal-entry /me restoration after a newer %s", async mode => {
  let resolveAccount;
  let resolveUser;
  const post = vi.fn().mockResolvedValueOnce({ data: { valid: true } })
    .mockImplementationOnce(() => new Promise(resolve => { resolveAccount = resolve; }));
  const get = vi.fn(() => new Promise(resolve => { resolveUser = resolve; }));
  axios.create.mockReturnValue({ post, get });
  window.Telegram = { WebApp: { platform: "ios", initData: "normal-restore-launch", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  render(<TelegramMiniApp />);
  await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
  localStorage.setItem("token", "existing-token");
  await act(async () => resolveAccount({ data: { valid: true, linked: true, account: loginUser } }));
  await waitFor(() => expect(get).toHaveBeenCalledOnce());
  const newerUser = { ...loginUser, id: 456, email: "newer@example.com" };
  const token = mode === "token" ? "newer-token" : "existing-token";
  const launch = mode === "launch" ? "newer-launch" : "normal-restore-launch";
  clearTelegramSessionBinding();
  window.Telegram.WebApp.initData = launch;
  localStorage.setItem("token", token);
  localStorage.setItem("user", JSON.stringify(newerUser));
  axios.defaults.headers.common.Authorization = `Bearer ${token}`;
  primeTelegramSessionBinding({ initData: launch, token, account: newerUser, user: newerUser });
  await act(async () => resolveUser({ data: loginUser }));
  expect(screen.queryByText("Catalog destination")).not.toBeInTheDocument();
  expect(localStorage.getItem("token")).toBe(token);
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(newerUser);
  expect(getTelegramSessionUser()).toEqual(newerUser);
  expect(axios.defaults.headers.common.Authorization).toBe(`Bearer ${token}`);
  expect(post).toHaveBeenCalledTimes(2);
});

it.each(["submit", "language"])("rejects a changed launch before linked-account Continue via %s without exposing the old customer", async mode => {
  const { post, get } = await setupLogin(() => Promise.resolve(loginResponse()));
  expect(screen.getByText(langData.EN.telegramWelcomeBack.replace("{name}", "Linked"))).toBeInTheDocument();
  expect(screen.getByText(loginUser.email)).toBeInTheDocument();
  window.Telegram.WebApp.initData = "different-launch";
  if (mode === "submit") fireEvent.click(screen.getByRole("button", { name: langData.EN.telegramContinueToShop }));
  else changeLanguage("CN");
  const t = langData[mode === "submit" ? "EN" : "CN"];
  expect(await screen.findByRole("note")).toHaveTextContent(t.telegramReopenShop);
  expect(screen.getByRole("note")).toHaveTextContent(t.telegramReopenInstructions);
  expect(screen.queryByText(loginUser.email)).not.toBeInTheDocument();
  for (const lang of ["EN", "KH", "CN"]) {
    expect(screen.queryByText(langData[lang].telegramWelcomeBack.replace("{name}", "Linked"))).not.toBeInTheDocument();
  }
  expect(screen.queryByRole("button", { name: t.telegramContinueToShop })).not.toBeInTheDocument();
  expect(post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/validate", "/telegram-mini-app/link-status"]);
  expect(post.mock.calls.every(([, body]) => body.init_data === "fresh-launch")).toBe(true);
  expect(get).not.toHaveBeenCalled();
  expect(localStorage.getItem("token")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(screen.queryByText("Catalog destination")).not.toBeInTheDocument();
});

it.each(["submit", "language"])("rejects a changed launch before account linking via %s without sending credentials", async mode => {
  const post = vi.fn().mockResolvedValueOnce({ data: { valid: true } })
    .mockResolvedValueOnce({ data: { valid: true, linked: false } });
  await renderUnlinked(post);
  fillLinkForm();
  window.Telegram.WebApp.initData = "different-launch";
  if (mode === "submit") fireEvent.submit(screen.getByRole("form", { name: langData.EN.telegramExistingAccountTitle }));
  else changeLanguage("KH");
  const t = langData[mode === "submit" ? "EN" : "KH"];
  expect(await screen.findByRole("note")).toHaveTextContent(t.telegramReopenShop);
  expect(screen.getByRole("note")).toHaveTextContent(t.telegramReopenInstructions);
  expect(screen.queryByRole("form", { name: t.telegramExistingAccountTitle })).not.toBeInTheDocument();
  expect(screen.queryByDisplayValue("customer@example.com")).not.toBeInTheDocument();
  expect(screen.queryByDisplayValue("private-password")).not.toBeInTheDocument();
  expect(post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/validate", "/telegram-mini-app/link-status"]);
  expect(post.mock.calls.every(([, body]) => body.init_data === "fake-launch")).toBe(true);
  expect(localStorage.getItem("token")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(screen.queryByText("Catalog destination")).not.toBeInTheDocument();
});


it("keeps compact unlinked choices localized with primary, secondary and guest actions", async () => {
  const post = vi.fn(url => Promise.resolve({ data: url.endsWith("/validate") ? { valid: true } : { valid: true, linked: false } }));
  axios.create.mockReturnValue({ post });
  window.Telegram = { WebApp: { platform: "tdesktop", colorScheme: "dark", initData: "ui-launch", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  render(<TelegramMiniApp />);
  await screen.findByRole("heading", { name: langData.EN.telegramGuestTitle });
  for (const code of ["EN", "KH", "CN"]) {
    changeLanguage(code);
    const t = langData[code];
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(t.blueBoyShop);
    expect(screen.getByRole("heading", { level: 2, name: t.telegramGuestTitle })).toBeInTheDocument();
    expect(screen.getByText(t.telegramGuestDescription)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: t.telegramGuestTitle }).parentElement.previousElementSibling).toHaveClass("bi-telegram");
    expect(screen.getByRole("button", { name: t.googleContinue })).toHaveClass("telegram-mini-app__login-button");
    expect(screen.getByRole("button", { name: t.telegramConnectExistingAccount })).toHaveClass("telegram-mini-app__guest-existing");
    for (const [role, name, icon] of [
      ["button", t.googleContinue, "google"],
      ["button", t.telegramConnectExistingAccount, "person-check"],
      ["link", t.createAccountTitle, "person-plus"],
      ["link", t.browseProductsAction, "bag"],
    ]) {
      expect(screen.getByRole(role, { name }).querySelector(`.bi-${icon}`)).toHaveAttribute("aria-hidden", "true");
    }
    expect(screen.getByText(t.telegramEntryOr)).toBeInTheDocument();
    expect(screen.getByText(t.telegramNewCustomer)).toBeInTheDocument();
    expect(screen.queryByText(t.alreadyHaveAccount)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: t.createAccountTitle })).toHaveAttribute("href", "/telegram-app/register");
    expect(screen.getByRole("link", { name: t.createAccountTitle })).toHaveClass("telegram-mini-app__guest-create");
    expect(screen.getByRole("link", { name: t.browseProductsAction })).toHaveAttribute("href", "/telegram-app/shop");
    expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
    expect(post).toHaveBeenCalledTimes(2);
  }
  fireEvent.click(screen.getByRole("button", { name: langData.CN.telegramConnectExistingAccount }));
  expect(screen.getByRole("form", { name: langData.CN.telegramExistingAccountTitle })).toBeInTheDocument();
  expect(document.querySelector(".telegram-mini-app__guest")).toBeNull();
  expect(post).toHaveBeenCalledTimes(2);
});


it("styles only the existing-account form with localized labels, decorative icons and unchanged password constraints", async () => {
  const post = vi.fn(url => Promise.resolve({ data: url.endsWith("/validate") ? { valid: true } : { valid: true, linked: false } }));
  await renderUnlinked(post);
  fillLinkForm();
  for (const code of ["EN", "KH", "CN"]) {
    changeLanguage(code);
    const t = langData[code];
    const form = screen.getByRole("form", { name: t.telegramExistingAccountTitle });
    expect(form).toHaveAttribute("aria-describedby", "telegram-link-help");
    expect(form).toHaveAttribute("aria-busy", "false");
    expect(screen.getByText(t.telegramExistingAccountHelp)).toBeInTheDocument();
    expect(screen.getByText(t.telegramSecureAccountConnection)).toBeInTheDocument();
    const email = screen.getByLabelText(t.email);
    expect(email).toHaveAttribute("type", "email");
    expect(email).toHaveAttribute("autocomplete", "email");
    expect(email).toHaveAttribute("maxlength", "255");
    expect(email).toBeRequired(); expect(email).toHaveValue("customer@example.com");
    const password = screen.getByLabelText(t.password);
    expect(password).toHaveAttribute("type", "password");
    expect(password).toHaveAttribute("autocomplete", "current-password");
    expect(password).toHaveAttribute("maxlength", "4096");
    expect(password).toBeRequired(); expect(password).toHaveValue("private-password");
    expect(screen.getByRole("button", { name: t.telegramConnectAccountAction })).toHaveAttribute("type", "submit");
    expect(screen.getByRole("button", { name: t.back })).toHaveAttribute("type", "button");
    expect(screen.getByRole("link", { name: t.browseProductsAction })).toHaveAttribute("href", "/telegram-app/shop");
    const surface = form.closest(".telegram-mini-app__connect");
    for (const icon of ["envelope", "lock", "arrow-right", "shield-check", "arrow-left"]) {
      expect(surface.querySelector(`.bi-${icon}`)).toHaveAttribute("aria-hidden", "true");
    }
    expect(screen.getByRole("link", { name: t.browseProductsAction }).querySelector(".bi-bag")).toHaveAttribute("aria-hidden", "true");
    expect(post).toHaveBeenCalledTimes(2);
  }
  fireEvent.click(screen.getByRole("button", { name: langData.CN.back }));
  expect(document.querySelector(".telegram-mini-app__connect")).toBeNull();
  expect(screen.getByText(langData.CN.telegramGuestDescription)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: langData.CN.googleContinue })).toBeInTheDocument();
  expect(post).toHaveBeenCalledTimes(2);
});
