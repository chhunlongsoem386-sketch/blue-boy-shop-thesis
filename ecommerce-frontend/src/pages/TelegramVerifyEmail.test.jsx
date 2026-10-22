// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import axios from "axios";
import langData from "../lang";
import { renderRegistration } from "../testUtils/telegramRegistration";
import { changeLanguage } from "../testUtils/telegramLanguage";
import { clearPendingRegistration, getPendingRegistration, setPendingRegistration } from "../utils/pendingRegistration";
import { clearTelegramSessionBinding } from "../utils/telegramSession";

vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn() } }));
const challenge = { challenge_token: "b".repeat(64), retry_after: 60, expires_in: 600 };
const replacement = { ...challenge, challenge_token: "c".repeat(64), retry_after: 75 };
let post;
beforeEach(() => {
  setPendingRegistration(challenge, "new@example.com");
  post = vi.fn().mockResolvedValue({ status: 201, data: { code: "verificationSuccess" } });
  axios.create.mockReturnValue({ post });
  window.Telegram = { WebApp: { platform: "ios", initData: "signed-launch", colorScheme: "dark", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
});
afterEach(() => { cleanup(); clearPendingRegistration(); clearTelegramSessionBinding(); localStorage.clear(); sessionStorage.clear(); delete window.Telegram; delete axios.defaults.headers.common.Authorization; vi.useRealTimers(); vi.restoreAllMocks(); vi.clearAllMocks(); });
const start = () => renderRegistration("/telegram-app/register/verify");
function verify() {
  fireEvent.change(screen.getByLabelText(langData.EN.verificationCode), { target: { value: "123456" } });
  fireEvent.submit(screen.getByRole("form"));
}

it("verifies exact challenge/code once and shows completion without token, link, or automatic navigation", async () => {
  let resolve;
  post.mockImplementation(() => new Promise(done => { resolve = done; }));
  const storage = vi.spyOn(Storage.prototype, "setItem");
  start(); expect(screen.getByText("new@example.com")).toBeInTheDocument();
  verify(); fireEvent.submit(screen.getByRole("form"));
  expect(post).toHaveBeenCalledExactlyOnceWith("/register/verify", { challenge_token: challenge.challenge_token, code: "123456" });
  expect(screen.getByRole("button", { name: langData.EN.verificationWorking })).toBeDisabled();
  await act(async () => resolve({ status: 201, data: { code: "verificationSuccess" } }));
  expect(screen.getByRole("heading", { name: langData.EN.telegramRegistrationCreated })).toBeInTheDocument();
  expect(screen.getByText(langData.EN.telegramRegistrationConnectPrompt)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: langData.EN.telegramConnectAccountAction })).toHaveAttribute("href", "/telegram-app");
  expect(screen.getByRole("main")).not.toHaveClass("telegram-registration--verify");
  expect(screen.getByRole("main")).toHaveClass("telegram-registration--success");
  expect(document.querySelector(".telegram-mini-app__success-icon")).toHaveAttribute("aria-hidden", "true");
  expect(document.body).not.toHaveTextContent("✅");
  expect(getPendingRegistration()).toBeNull(); expect(storage).not.toHaveBeenCalled();
  expect(screen.getByTestId("registration-location")).toHaveTextContent("/telegram-app/register/verify");
  expect(post).toHaveBeenCalledOnce();
});

it("fresh Connect Account opens the existing empty credential form even with a product launch hint", async () => {
  window.Telegram.WebApp.initDataUnsafe = { start_param: "product_49" };
  start(); verify(); await screen.findByText(langData.EN.telegramRegistrationCreated);
  post.mockImplementation(url => Promise.resolve({ data: url.endsWith("/validate") ? { valid: true } : { valid: true, linked: false } }));
  fireEvent.click(screen.getByRole("link", { name: langData.EN.telegramConnectAccountAction }));
  expect(await screen.findByLabelText(langData.EN.password)).toHaveValue("");
  expect(screen.getByLabelText(langData.EN.email)).toHaveValue("");
  expect(screen.queryByText("Product destination")).not.toBeInTheDocument();
  expect(post.mock.calls.map(([url]) => url)).toEqual(["/register/verify", "/telegram-mini-app/validate", "/telegram-mini-app/link-status"]);
});

it("only explicit linking and Continue to Shop use the existing login verification and intended product destination", async () => {
  const user = { id: 45, name: "New Customer", email: "new@example.com", role: "customer" };
  window.Telegram.WebApp.initDataUnsafe = { start_param: "product_49" };
  let linked = false;
  post.mockImplementation(url => {
    if (url === "/register/verify") return Promise.resolve({ status: 201, data: { code: "verificationSuccess" } });
    if (url.endsWith("/validate")) return Promise.resolve({ data: { valid: true } });
    if (url.endsWith("/link-status")) return Promise.resolve({ data: { valid: true, linked, account: linked ? user : undefined } });
    if (url.endsWith("/link-existing")) { linked = true; return Promise.resolve({ data: { linked: true } }); }
    if (url.endsWith("/login")) return Promise.resolve({ data: { token: "new-bbs-token", user, expires_at: new Date(Date.now() + 86400000).toISOString() } });
    throw new Error(`Unexpected call ${url}`);
  });
  const get = vi.fn().mockResolvedValue({ data: user }); axios.create.mockReturnValue({ post, get });
  start(); verify(); await screen.findByText(langData.EN.telegramRegistrationCreated);
  expect(post.mock.calls.map(([url]) => url)).toEqual(["/register/verify"]);
  fireEvent.click(screen.getByRole("link", { name: langData.EN.telegramConnectAccountAction }));
  await screen.findByLabelText(langData.EN.password);
  fireEvent.change(screen.getByLabelText(langData.EN.email), { target: { value: user.email } });
  fireEvent.change(screen.getByLabelText(langData.EN.password), { target: { value: "re-entered-password" } });
  fireEvent.submit(screen.getByRole("form"));
  const proceed = await screen.findByRole("button", { name: langData.EN.telegramContinueToShop });
  expect(localStorage.getItem("token")).toBeNull(); expect(get).not.toHaveBeenCalled();
  expect(post).toHaveBeenCalledWith("/telegram-mini-app/link-existing", { init_data: "signed-launch", email: user.email, password: "re-entered-password" });
  fireEvent.click(proceed);
  await screen.findByText("Product destination");
  expect(get).toHaveBeenCalledExactlyOnceWith("/me", { headers: { Authorization: "Bearer new-bbs-token" } });
  expect(post.mock.calls.map(([url]) => url)).toEqual(["/register/verify", "/telegram-mini-app/validate", "/telegram-mini-app/link-status", "/telegram-mini-app/link-existing", "/telegram-mini-app/link-status", "/telegram-mini-app/login"]);
});

it.each(["validate", "link-status", "link-existing"])("stale %s after account creation shows created/reopen guidance and never registers or logs in again", async stage => {
  start(); verify(); await screen.findByText(langData.EN.telegramRegistrationCreated);
  post.mockImplementation(url => url === `/telegram-mini-app/${stage}`
    ? Promise.reject({ response: { status: 401, data: { message: "Telegram session could not be verified. Reopen the Mini App." } } })
    : Promise.resolve({ data: url.endsWith("/validate") ? { valid: true } : { valid: true, linked: false } }));
  fireEvent.click(screen.getByRole("link", { name: langData.EN.telegramConnectAccountAction }));
  if (stage === "link-existing") {
    await screen.findByLabelText(langData.EN.email);
    fireEvent.change(screen.getByLabelText(langData.EN.email), { target: { value: "new@example.com" } });
    fireEvent.change(screen.getByLabelText(langData.EN.password), { target: { value: "private-password" } });
    fireEvent.submit(screen.getByRole("form"));
  }
  await screen.findByText(langData.EN.telegramRegistrationReopenCreated);
  for (const lang of ["KH", "CN", "EN"]) {
    changeLanguage(lang);
    expect(screen.getByRole("note")).toHaveTextContent(langData[lang].telegramRegistrationCreated);
    expect(screen.getByRole("note")).toHaveTextContent(langData[lang].telegramRegistrationReopenCreated);
    expect(screen.getByRole("link", { name: langData[lang].browseProductsAction })).toBeInTheDocument();
  }
  expect(post.mock.calls.some(([url]) => url === "/register" || url.endsWith("/login"))).toBe(false);
  expect(localStorage.getItem("token")).toBeNull();
});

it("missing challenge after reload offers restart and public browsing without requests", () => {
  clearPendingRegistration(); start();
  expect(screen.getByRole("alert")).toHaveTextContent(langData.EN.telegramRegistrationSessionExpired);
  expect(screen.queryByLabelText(langData.EN.verificationCode)).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: langData.EN.verificationRestart })).toHaveAttribute("href", "/telegram-app/register");
  fireEvent.click(screen.getByRole("link", { name: langData.EN.browseProductsAction }));
  expect(screen.getByText("Public catalog destination")).toBeInTheDocument(); expect(post).not.toHaveBeenCalled();
});

it("resend counts down across languages, blocks duplicate clicks and replaces challenge once", async () => {
  vi.useFakeTimers();
  let resolve;
  post.mockImplementation(() => new Promise(done => { resolve = done; }));
  start();
  const deadline = getPendingRegistration().resendAt;
  expect(screen.getByRole("button", { name: "Resend Code" })).toBeDisabled();
  expect(screen.getByText(langData.EN.telegramVerificationResendIn.replace("{time}", "01:00"))).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(20000));
  for (const lang of ["KH", "CN", "EN"]) {
    changeLanguage(lang);
    expect(screen.getByRole("button", { name: langData[lang].verificationResend })).toBeDisabled();
    expect(screen.getByText(langData[lang].telegramVerificationResendIn.replace("{time}", "00:40"))).toBeInTheDocument();
    expect(getPendingRegistration().resendAt).toBe(deadline);
  }
  act(() => vi.advanceTimersByTime(40000));
  expect(post).not.toHaveBeenCalled();
  const resend = screen.getByRole("button", { name: "Resend Code" });
  fireEvent.click(resend); fireEvent.click(resend);
  expect(post).toHaveBeenCalledExactlyOnceWith("/register/resend", { challenge_token: challenge.challenge_token });
  await act(async () => resolve({ status: 202, data: replacement }));
  expect(getPendingRegistration().token).toBe(replacement.challenge_token);
  expect(screen.getByRole("button", { name: "Resend Code" })).toBeDisabled();
  expect(screen.getByText(langData.EN.telegramVerificationResendIn.replace("{time}", "01:15"))).toBeInTheDocument();
});

it("change email preserves typed values across languages and uses replacement metadata without registering again", async () => {
  vi.useFakeTimers(); post.mockResolvedValue({ status: 202, data: replacement }); start();
  fireEvent.click(screen.getByRole("button", { name: langData.EN.verificationChangeEmail }));
  fireEvent.change(screen.getByLabelText(langData.EN.email), { target: { value: "changed@example.com" } });
  expect(screen.getByRole("button", { name: langData.EN.verificationSendNew })).toBeDisabled();
  for (const lang of ["KH", "CN", "EN"]) { changeLanguage(lang); expect(screen.getByLabelText(langData[lang].email)).toHaveValue("changed@example.com"); }
  act(() => vi.advanceTimersByTime(60000));
  await act(async () => fireEvent.submit(screen.getByRole("form")));
  expect(post).toHaveBeenCalledExactlyOnceWith("/register/change-email", { challenge_token: challenge.challenge_token, email: "changed@example.com" });
  expect(getPendingRegistration()).toMatchObject({ token: replacement.challenge_token, email: "changed@example.com" });
  expect(screen.getByText("changed@example.com")).toBeInTheDocument();
  expect(screen.getByLabelText(langData.EN.verificationCode)).toHaveValue("");
});

it.each(["verificationInvalidCode", "verificationExpired", "verificationAttemptsExceeded", "verificationRateLimited", "unknown"])("handles %s safely with language-stable errors and no automatic retry", async code => {
  post.mockRejectedValue({ response: { status: 422, data: { code, message: "private exception" } } }); start(); verify();
  await screen.findByRole("alert");
  for (const lang of ["KH", "CN", "EN"]) {
    changeLanguage(lang);
    expect(screen.getByRole("alert")).toHaveTextContent(langData[lang][code === "unknown" ? "verificationRequestFailed" : code]);
    expect(screen.getByLabelText(langData[lang].verificationCode)).toHaveValue("123456");
  }
  expect(screen.queryByText("private exception")).not.toBeInTheDocument(); expect(post).toHaveBeenCalledOnce();
  expect(screen.getByRole("link", { name: langData.EN.back })).toHaveAttribute("href", "/telegram-app/register");
});

it("a rejected resend honors the server retry_after without automatic calls", async () => {
  vi.useFakeTimers(); post.mockRejectedValue({ response: { status: 429, data: { code: "verificationCooldown", retry_after: 90 } } });
  start(); act(() => vi.advanceTimersByTime(60000));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Resend Code" })));
  expect(screen.getByRole("button", { name: "Resend Code" })).toBeDisabled();
  expect(screen.getByText(langData.EN.telegramVerificationResendIn.replace("{time}", "01:30"))).toBeInTheDocument();
  expect(getPendingRegistration().token).toBe(challenge.challenge_token);
  act(() => vi.advanceTimersByTime(90000)); expect(post).toHaveBeenCalledOnce();
});

it("email delivery failure adopts the replacement token and email rather than the obsolete challenge", async () => {
  vi.useFakeTimers(); post.mockRejectedValue({ response: { status: 503, data: { ...replacement, code: "verificationDeliveryFailed" } } });
  start(); act(() => vi.advanceTimersByTime(60000));
  fireEvent.click(screen.getByRole("button", { name: langData.EN.verificationChangeEmail }));
  fireEvent.change(screen.getByLabelText(langData.EN.email), { target: { value: "retry@example.com" } });
  await act(async () => fireEvent.submit(screen.getByRole("form")));
  expect(getPendingRegistration()).toMatchObject({ token: replacement.challenge_token, email: "retry@example.com", deliveryFailed: true });
  expect(screen.getByRole("alert")).toHaveTextContent(langData.EN.verificationDeliveryFailed);
});

it("preserves code, request and theme through language changes and ignores a late response after leaving", async () => {
  let resolve; post.mockImplementation(() => new Promise(done => { resolve = done; }));
  const { unmount } = start(); verify();
  for (const lang of ["KH", "CN", "EN"]) { changeLanguage(lang); expect(screen.getByLabelText(langData[lang].verificationCode)).toHaveValue("123456"); }
  const listener = window.Telegram.WebApp.onEvent.mock.calls[0][1];
  act(() => { window.Telegram.WebApp.colorScheme = "light"; listener(); });
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "light");
  unmount(); const next = setPendingRegistration(replacement, "other@example.com");
  await act(async () => resolve({ status: 201, data: { code: "verificationSuccess" } }));
  expect(getPendingRegistration()).toBe(next); expect(post).toHaveBeenCalledOnce();
  expect(window.Telegram.WebApp.offEvent).toHaveBeenCalledWith("themeChanged", listener);
});

it("malformed verify success never claims an account was created", async () => {
  post.mockResolvedValue({ status: 200, data: { code: "verificationSuccess" } }); start(); verify();
  expect(await screen.findByRole("alert")).toHaveTextContent(langData.EN.verificationRequestFailed);
  expect(screen.queryByText(langData.EN.telegramRegistrationCreated)).not.toBeInTheDocument();
  expect(getPendingRegistration()).not.toBeNull();
});


it("uses the shared premium verification surface with accessible single input and localized secondary actions", () => {
  vi.useFakeTimers();
  const longEmail = `${"customer".repeat(8)}@example.com`;
  setPendingRegistration(challenge, longEmail);
  start();
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    const t = langData[lang];
    expect(screen.getByRole("main")).toHaveClass("telegram-registration--verify");
    expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
    expect(screen.getByRole("heading", { name: t.telegramVerificationHeading, level: 2 })).toBeInTheDocument();
    expect(document.querySelector(".telegram-mini-app__logo")).toHaveAttribute("width", "48");
    expect(screen.getByText(longEmail).tagName).toBe("STRONG");
    expect(screen.getByRole("form")).toHaveAccessibleDescription(`${t.telegramVerificationDestination} ${longEmail}`);
    const input = screen.getByLabelText(t.verificationCode);
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(input).toHaveAttribute("inputmode", "numeric");
    expect(input).toHaveAttribute("autocomplete", "one-time-code");
    expect(input).toHaveAttribute("maxlength", "6");
    expect(input).toHaveAttribute("pattern", "[0-9]{6}");
    expect(input).toBeRequired();
    expect(input.closest(".telegram-mini-app__connect-input").querySelector(".bi-shield-lock")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("button", { name: t.verificationTitle })).toHaveClass("telegram-mini-app__connect-submit");
    expect(screen.getByText(t.verificationExpiryHint)).toBeInTheDocument();
    expect(screen.getByText(t.telegramVerificationNoCode)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t.verificationResend })).toHaveAccessibleDescription(t.telegramVerificationResendIn.replace("{time}", "01:00"));
    expect(screen.getByRole("button", { name: t.verificationChangeEmail })).toBeEnabled();
    expect(screen.getByRole("link", { name: t.back })).toHaveAttribute("href", "/telegram-app/register");
    expect(screen.getByRole("link", { name: t.browseProductsAction })).toHaveAttribute("href", "/telegram-app/shop");
    for (const icon of ["check-circle", "clock", "arrow-clockwise", "pencil", "arrow-left", "bag"]) {
      expect(document.querySelector(`.bi-${icon}`)).toHaveAttribute("aria-hidden", "true");
    }
    expect(document.body).not.toHaveTextContent(challenge.challenge_token);
  }
  expect(post).not.toHaveBeenCalled();
});


it("localizes compact account-created success and preserves explicit Connect/Browse destinations", async () => {
  start(); verify();
  await screen.findByText(langData.EN.telegramRegistrationCreated);
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    const t = langData[lang];
    expect(screen.getByRole("heading", { name: t.telegramRegistrationCreated, level: 2 })).toBeInTheDocument();
    expect(screen.getByText(t.telegramRegistrationConnectPrompt)).toBeInTheDocument();
    const connect = screen.getByRole("link", { name: t.telegramConnectAccountAction });
    expect(connect).toHaveClass("telegram-mini-app__success-primary");
    expect(connect).toHaveAttribute("href", "/telegram-app");
    expect(connect.querySelector(".bi-person-check")).toHaveAttribute("aria-hidden", "true");
    const browse = screen.getByRole("link", { name: t.browseProductsAction });
    expect(browse).toHaveClass("telegram-mini-app__connect-browse");
    expect(browse).toHaveAttribute("href", "/telegram-app/shop");
    expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  }
  expect(post).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("link", { name: langData.CN.browseProductsAction }));
  expect(screen.getByText("Public catalog destination")).toBeInTheDocument();
  expect(post).toHaveBeenCalledOnce();
});
