// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import axios from "axios";
import langData from "../lang";
import { renderRegistration } from "../testUtils/telegramRegistration";
import { changeLanguage } from "../testUtils/telegramLanguage";
import { clearPendingRegistration, getPendingRegistration, setPendingRegistration } from "../utils/pendingRegistration";
import App from "../App";
import Register from "./Register";
import VerifyEmail from "./VerifyEmail";
import { ThemeContext } from "../context/useTheme";

vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn(), post: vi.fn() } }));
const challenge = { challenge_token: "a".repeat(64), retry_after: 60, expires_in: 600 };
const values = { name: "New Customer", email: "new@example.com", password: "private-password", password_confirmation: "private-password" };
let post;
beforeEach(() => {
  post = vi.fn().mockResolvedValue({ status: 202, data: challenge }); axios.create.mockReturnValue({ post });
  window.Telegram = { WebApp: { platform: "ios", initData: "launch", colorScheme: "dark", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
});
afterEach(() => { cleanup(); clearPendingRegistration(); localStorage.clear(); sessionStorage.clear(); delete window.Telegram; window.history.replaceState({}, "", "/"); vi.restoreAllMocks(); vi.clearAllMocks(); });
function fill(overrides = {}) {
  for (const [name, value] of Object.entries({ ...values, ...overrides })) fireEvent.change(document.querySelector(`[name="${name}"]`), { target: { value } });
}
const submit = () => fireEvent.submit(screen.getByRole("form"));

it("shows unlinked choices and navigates to registration without creating credentials or a link", async () => {
  post.mockImplementation(url => Promise.resolve({ data: url.endsWith("/validate") ? { valid: true } : { valid: true, linked: false } }));
  renderRegistration("/telegram-app");
  const create = await screen.findByRole("link", { name: langData.EN.createAccountTitle });
  expect(screen.getByRole("button", { name: langData.EN.telegramConnectExistingAccount })).toBeInTheDocument();
  expect(screen.queryByLabelText(langData.EN.password)).not.toBeInTheDocument();
  fireEvent.click(create);
  expect(screen.getByRole("form", { name: langData.EN.createAccountTitle })).toBeInTheDocument();
  expect(screen.getByTestId("registration-location")).toHaveTextContent("/telegram-app/register");
  expect(post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/validate", "/telegram-mini-app/link-status"]);
});

it("submits exactly four fields once, stores only temporary challenge metadata and clears passwords on leaving", async () => {
  let resolve;
  post.mockImplementation(() => new Promise(done => { resolve = done; }));
  const storage = vi.spyOn(Storage.prototype, "setItem");
  renderRegistration(); fill();
  expect([...screen.getByRole("form").querySelectorAll("input")].map(input => input.name)).toEqual(Object.keys(values));
  const form = screen.getByRole("form"); submit(); fireEvent.submit(form);
  expect(screen.getByRole("button", { name: langData.EN.telegramCreatingAccount })).toBeDisabled();
  expect(post).toHaveBeenCalledExactlyOnceWith("/register", values);
  expect(axios.create).toHaveBeenCalledWith(expect.objectContaining({ headers: { Authorization: null } }));
  await act(async () => resolve({ status: 202, data: challenge }));
  expect(await screen.findByLabelText(langData.EN.verificationCode)).toBeInTheDocument();
  expect(document.querySelector(".telegram-registration--create")).toBeNull();
  expect(screen.getByRole("main")).toHaveClass("telegram-registration--verify");
  expect(screen.queryByText(langData.EN.telegramCreateAccountTrust)).not.toBeInTheDocument();
  expect(getPendingRegistration()).toEqual({ token: challenge.challenge_token, email: values.email, resendAt: expect.any(Number), deliveryFailed: false });
  expect(storage).not.toHaveBeenCalled();
  expect(screen.queryByLabelText(langData.EN.password)).not.toBeInTheDocument();
  expect(screen.getByTestId("registration-location")).not.toHaveTextContent(values.password);
  expect(localStorage.getItem("token")).toBeNull();
});

it.each([{ password: "12345", password_confirmation: "12345" }, { password_confirmation: "different" }, { name: " " }, { name: "x".repeat(256) }, { email: "invalid" }])("rejects invalid fields without a request: %j", invalid => {
  renderRegistration(); fill(invalid); submit();
  expect(screen.getByRole("alert")).toHaveTextContent(langData.EN[
    invalid.name !== undefined ? "registerNameInvalid" : invalid.email !== undefined ? "registerEmailInvalid"
      : invalid.password !== undefined ? "registerPasswordInvalid" : "registerConfirmationInvalid"
  ]);
  expect(post).not.toHaveBeenCalled();
});

it("duplicate email offers the existing secure connection without exposing a role or preserving passwords", async () => {
  post.mockRejectedValueOnce({ response: { status: 422, data: { code: "verificationEmailTaken", role: "admin", detail: "secret" } } });
  renderRegistration(); fill(); submit();
  expect(await screen.findByRole("alert")).toHaveTextContent(langData.EN.telegramRegistrationEmailTaken);
  expect(screen.queryByText("admin")).not.toBeInTheDocument(); expect(screen.queryByText("secret")).not.toBeInTheDocument();
  post.mockImplementation(url => Promise.resolve({ data: url.endsWith("/validate") ? { valid: true } : { valid: true, linked: false } }));
  fireEvent.click(screen.getByRole("link", { name: langData.EN.telegramConnectExistingAccount }));
  expect(await screen.findByLabelText(langData.EN.password)).toHaveValue("");
  expect(screen.getByLabelText(langData.EN.email)).toHaveValue("");
  expect(post.mock.calls.map(([url]) => url)).toEqual(["/register", "/telegram-mini-app/validate", "/telegram-mini-app/link-status"]);
});

it("delivery failure preserves the issued challenge for cooldown/resend", async () => {
  post.mockRejectedValue({ response: { status: 503, data: { ...challenge, code: "verificationDeliveryFailed" } } });
  renderRegistration(); fill(); submit();
  await screen.findByLabelText(langData.EN.verificationCode);
  expect(screen.getByRole("alert")).toHaveTextContent(langData.EN.verificationDeliveryFailed);
  expect(screen.getByRole("button", { name: /Resend Code/ })).toBeDisabled();
  expect(getPendingRegistration().deliveryFailed).toBe(true);
});

it.each([undefined, 500, 401, 429])("maps network/HTTP %s errors safely without website navigation", async status => {
  post.mockRejectedValue({ response: status ? { status, data: { code: "unknown", message: "private exception" } } : undefined });
  renderRegistration(); fill(); submit();
  expect(await screen.findByRole("alert")).toHaveTextContent(langData.EN[status === 429 ? "verificationRateLimited" : "verificationRequestFailed"]);
  expect(screen.queryByText("private exception")).not.toBeInTheDocument();
  expect(screen.getByTestId("registration-location")).toHaveTextContent("/telegram-app/register");
});

it("language and theme updates preserve fields and in-flight request; theme listener cleans up", async () => {
  let resolve;
  post.mockImplementation(() => new Promise(done => { resolve = done; }));
  const { unmount } = renderRegistration(); fill();
  const listener = window.Telegram.WebApp.onEvent.mock.calls[0][1];
  for (const code of ["KH", "CN", "EN"]) {
    changeLanguage(code);
    expect(screen.getByLabelText(langData[code].name)).toHaveValue(values.name);
    expect(screen.getByLabelText(langData[code].password)).toHaveValue(values.password);
  }
  submit(); changeLanguage("KH");
  expect(screen.getByRole("button", { name: langData.KH.telegramCreatingAccount })).toBeDisabled();
  act(() => { window.Telegram.WebApp.colorScheme = "light"; listener(); });
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "light");
  expect(post).toHaveBeenCalledOnce();
  unmount(); await act(async () => resolve({ status: 202, data: challenge }));
  expect(getPendingRegistration()).toBeNull();
  expect(window.Telegram.WebApp.offEvent).toHaveBeenCalledWith("themeChanged", listener);
});

it("public browsing leaves registration without requests", () => {
  renderRegistration(); fill(); fireEvent.click(screen.getByRole("link", { name: langData.EN.browseProductsAction }));
  expect(screen.getByText("Public catalog destination")).toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
});

it("rejects malformed success without accepting a token or navigating", async () => {
  post.mockResolvedValue({ status: 200, data: { token: "not-registration", ...challenge } });
  renderRegistration(); fill(); submit();
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(langData.EN.verificationRequestFailed));
  expect(getPendingRegistration()).toBeNull(); expect(localStorage.getItem("token")).toBeNull();
});

it("actual App routes registration and verification inside the Telegram layout", async () => {
  localStorage.setItem("lang", "EN");
  window.history.replaceState({}, "", "/telegram-app/register");
  render(<App />);
  await screen.findByLabelText(langData.EN.name);
  expect(document.querySelector(".telegram-mini-app-header")).toBeInTheDocument();
  fill(); submit();
  await screen.findByLabelText(langData.EN.verificationCode);
  expect(window.location.pathname).toBe("/telegram-app/register/verify");
  expect(document.querySelector(".telegram-registration")).toBeInTheDocument();
  expect(document.querySelector("footer")).toBeNull();
  expect(screen.queryByText(langData.EN.googleContinue)).not.toBeInTheDocument();
  expect(post).toHaveBeenCalledExactlyOnceWith("/register", values);
});

it("unchanged website registration still navigates to its verification page and offers website login", async () => {
  axios.post.mockImplementation(url => Promise.resolve(url === "/register" ? { status: 202, data: challenge } : { status: 201, data: { code: "verificationSuccess" } }));
  render(<ThemeContext.Provider value={{ resolvedTheme: "light", setThemePreference: vi.fn() }}>
    <MemoryRouter initialEntries={["/register"]}><Routes>
      <Route path="/register" element={<Register lang="EN" setLang={vi.fn()} />} />
      <Route path="/verify-email" element={<VerifyEmail lang="EN" setLang={vi.fn()} />} />
      <Route path="/login" element={<p>Website login destination</p>} />
    </Routes></MemoryRouter>
  </ThemeContext.Provider>);
  fill(); fireEvent.submit(document.querySelector("form"));
  await screen.findByLabelText(langData.EN.verificationCode);
  expect(screen.getByRole("heading", { name: langData.EN.verificationTitle })).toBeInTheDocument();
  expect(document.querySelector(".login-brand-mark img")).toHaveAttribute("src", "/images/profile.jpg");
  expect(screen.getByRole("combobox", { name: langData.EN.language })).toHaveValue("EN");
  expect(screen.getByLabelText(langData.EN.verificationCode)).toHaveAttribute("inputmode", "numeric");
  expect(screen.getByLabelText(langData.EN.verificationCode)).toHaveAttribute("autocomplete", "one-time-code");
  expect(screen.getByLabelText(langData.EN.verificationCode)).toHaveAttribute("maxlength", "6");
  expect(screen.getByRole("button", { name: /Resend Code/ })).toBeDisabled();
  expect(screen.getByRole("link", { name: langData.EN.verificationRestart })).toBeInTheDocument();
  expect(getPendingRegistration()).toMatchObject({ token: challenge.challenge_token, email: values.email });
  fireEvent.change(screen.getByLabelText(langData.EN.verificationCode), { target: { value: "12a4567" } });
  expect(screen.getByLabelText(langData.EN.verificationCode)).toHaveValue("124567");
  fireEvent.change(screen.getByLabelText(langData.EN.verificationCode), { target: { value: "123456" } });
  fireEvent.submit(document.querySelector("form"));
  const login = await screen.findByRole("link", { name: langData.EN.loginTitle });
  expect(login).toHaveAttribute("href", "/login");
  expect(axios.post).toHaveBeenNthCalledWith(1, "/register", values);
  expect(axios.post).toHaveBeenNthCalledWith(2, "/register/verify", { challenge_token: challenge.challenge_token, code: "123456" });
  expect(getPendingRegistration()).toBeNull(); expect(localStorage.getItem("token")).toBeNull();
});

it("keeps Change Email and Start Registration Again available in the focused auth layout", async () => {
  setPendingRegistration(challenge, values.email);
  render(<ThemeContext.Provider value={{ resolvedTheme: "light", setThemePreference: vi.fn() }}>
    <MemoryRouter initialEntries={["/verify-email"]}><Routes>
      <Route path="/verify-email" element={<VerifyEmail lang="EN" setLang={vi.fn()} />} />
      <Route path="/register" element={<p>Registration restart destination</p>} />
    </Routes></MemoryRouter>
  </ThemeContext.Provider>);

  expect(screen.getByText(values.email)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: langData.EN.verificationChangeEmail }));
  expect(screen.getByLabelText(langData.EN.emailAddress)).toHaveValue(values.email);
  expect(screen.getByRole("button", { name: langData.EN.verificationSendNew })).toBeDisabled();
  fireEvent.click(screen.getByRole("link", { name: langData.EN.verificationRestart }));
  expect(await screen.findByText("Registration restart destination")).toBeInTheDocument();
  expect(getPendingRegistration()).toBeNull();
});


it.each(["", "abc", "abc@", "@gmail.com", `${"a".repeat(250)}@example.com`])("blocks invalid email %s with translated inline feedback before POST", email => {
  renderRegistration(); fill({ email });
  fireEvent.click(screen.getByRole("button", { name: langData.EN.createAccountTitle }));
  const input = screen.getByLabelText(langData.EN.email);
  expect(input).toHaveAttribute("aria-invalid", "true");
  expect(input).toHaveAccessibleDescription(langData.EN.registerEmailInvalid);
  for (const code of ["KH", "CN", "EN"]) {
    changeLanguage(code);
    expect(screen.getByRole("alert")).toHaveTextContent(langData[code].registerEmailInvalid);
  }
  expect(post).not.toHaveBeenCalled();
});

it.each(["User@Custom.co", "Some.Name+tag@Example.COM", "dfbdfbhdt@gmail.co"])("permits syntactically valid %s without automatic rewriting or casing changes", async email => {
  renderRegistration(); fill({ email: `  ${email}  ` }); submit();
  await screen.findByLabelText(langData.EN.verificationCode);
  expect(post).toHaveBeenCalledExactlyOnceWith("/register", { ...values, email });
  expect(getPendingRegistration().email).toBe(email);
  expect(localStorage.getItem("token")).toBeNull();
});

it.each([["gmail.co", "gmail.com"], ["gmial.com", "gmail.com"], ["hotmial.com", "hotmail.com"]])("offers an optional correction for %s without sending requests", (domain, suggested) => {
  renderRegistration(); fill({ email: `My.Name+tag@${domain}` });
  for (const code of ["KH", "CN", "EN"]) {
    changeLanguage(code);
    expect(screen.getByText(langData[code].telegramEmailTypoSuggestion.replace("{domain}", suggested))).toBeInTheDocument();
    expect(screen.getByLabelText(langData[code].email)).toHaveValue(`My.Name+tag@${domain}`);
  }
  fireEvent.click(screen.getByRole("button", { name: langData.EN.telegramEmailUseDomain.replace("{domain}", suggested) }));
  expect(screen.getByLabelText(langData.EN.email)).toHaveValue(`My.Name+tag@${suggested}`);
  expect(screen.queryByText(/Did you mean/)).not.toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
  expect(screen.getByLabelText(langData.EN.password)).toHaveValue(values.password);
});

it("clears field feedback after editing and does not warn about unfamiliar domains", () => {
  renderRegistration(); fill({ email: "abc" }); submit();
  expect(screen.getByRole("alert")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(langData.EN.email), { target: { value: "test@custom.co" } });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.queryByText(/Did you mean/)).not.toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
});


it("uses the shared premium account surface with localized copy, decorative icons and unchanged field contracts", () => {
  renderRegistration(); fill();
  for (const code of ["EN", "KH", "CN"]) {
    changeLanguage(code);
    const t = langData[code];
    expect(screen.getByRole("main")).toHaveClass("telegram-registration--create");
    expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(t.blueBoyShop);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(t.telegramCreateAccountHeading);
    expect(screen.getByRole("form")).toHaveAccessibleDescription(t.telegramCreateAccountHelp);
    expect(screen.getByText(t.telegramCreateAccountTrust)).toBeInTheDocument();
    expect(document.querySelector(".telegram-mini-app__logo")).toHaveAttribute("src", "/images/profile.jpg");
    for (const [name, label, icon, type] of [
      ["name", t.name, "person", "text"], ["email", t.email, "envelope", "email"],
      ["password", t.password, "lock", "password"], ["password_confirmation", t.confirmPassword, "shield-lock", "password"],
    ]) {
      const input = screen.getByLabelText(label);
      expect(input).toHaveValue(values[name]); expect(input).toBeRequired();
      expect(input).toHaveAttribute("name", name); expect(input).toHaveAttribute("type", type);
      expect(input.closest(".telegram-mini-app__connect-input").querySelector(`.bi-${icon}`)).toHaveAttribute("aria-hidden", "true");
      if (type === "password") {
        expect(input).toHaveAttribute("minlength", "6"); expect(input).toHaveAttribute("autocomplete", "new-password");
      } else expect(input).toHaveAttribute("maxlength", "255");
    }
    const submitButton = screen.getByRole("button", { name: t.createAccountTitle });
    expect(submitButton).toHaveAttribute("type", "submit");
    expect(submitButton.querySelector(".bi-person-plus")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("link", { name: t.back })).toHaveAttribute("href", "/telegram-app");
    expect(screen.getByRole("link", { name: t.back }).querySelector(".bi-arrow-left")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("link", { name: t.browseProductsAction })).toHaveAttribute("href", "/telegram-app/shop");
    expect(screen.getByRole("link", { name: t.browseProductsAction }).querySelector(".bi-bag")).toHaveAttribute("aria-hidden", "true");
    expect(post).not.toHaveBeenCalled();
  }
});
