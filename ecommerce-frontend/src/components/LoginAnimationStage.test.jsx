// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { StrictMode, useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import LoginAnimationStage from "./LoginAnimationStage";
import AuthShell from "./AuthShell";
import Login from "../pages/Login";
import { ThemeProvider } from "../context/ThemeContext";
import langData from "../lang";
import { startGoogle } from "../utils/googleAuth";

vi.mock("axios", () => ({ default: { post: vi.fn(), defaults: { headers: { common: {} } } } }));
vi.mock("../utils/googleAuth", () => ({ startGoogle: vi.fn().mockResolvedValue(), customerRedirect: vi.fn() }));
vi.mock("../utils/sounds", () => ({ playError: vi.fn(), playSuccess: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const stage = () => document.querySelector(".login-entrance-stage");
const sprite = () => document.querySelector(".bbs-login-mascot");
let media;
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  media = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal("matchMedia", vi.fn(() => media));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

function LoginView() {
  const [lang, setLang] = useState("EN");
  return <MemoryRouter><ThemeProvider><Login lang={lang} setLang={setLang} /></ThemeProvider></MemoryRouter>;
}
const demo = (props = {}) => <LoginAnimationStage {...props}><div className="login-shell"><input aria-label="Demo email" /></div></LoginAnimationStage>;

describe("login-only entrance", () => {
  it("plays on every fresh mount, including StrictMode and a later visit", () => {
    const view = render(<StrictMode>{demo()}</StrictMode>);
    expect(stage()).toHaveAttribute("data-entrance", "running");
    expect(sprite()).toHaveAttribute("data-pose", "sequence");
    fireEvent.focus(screen.getByLabelText("Demo email"));
    expect(stage()).toHaveAttribute("data-entrance", "settled");
    view.unmount();
    render(demo());
    expect(stage()).toHaveAttribute("data-entrance", "running");
    expect(sprite()).toHaveAttribute("data-pose", "sequence");
  });

  it("settles after the shell animation without replacing the form DOM", () => {
    const view = render(demo());
    const originalStage = stage();
    const originalSprite = sprite();
    const preferenceReads = window.matchMedia.mock.calls.length;
    view.rerender(demo());
    expect(stage()).toBe(originalStage);
    expect(sprite()).toBe(originalSprite);
    expect(stage()).toHaveAttribute("data-entrance", "running");
    expect(window.matchMedia).toHaveBeenCalledTimes(preferenceReads);
    const input = screen.getByLabelText("Demo email");
    // React selects the prefixed event in jsdom, which has no AnimationEvent constructor.
    const ended = new Event("webkitAnimationEnd", { bubbles: true });
    Object.defineProperty(ended, "animationName", { value: "bbs-login-card-enter" });
    fireEvent(document.querySelector(".login-shell"), ended);
    view.rerender(demo());
    expect(stage()).toHaveAttribute("data-entrance", "settled");
    expect(sprite()).toHaveAttribute("data-pose", "final");
    expect(screen.getByLabelText("Demo email")).toBe(input);
  });

  it.each(["focus", "pointerDown", "keyDown"])("settles on %s without blocking inputs", (event) => {
    const view = render(demo());
    const input = screen.getByLabelText("Demo email");
    fireEvent[event](input);
    fireEvent.change(input, { target: { value: "customer@example.test" } });
    view.rerender(demo());
    expect(stage()).toHaveAttribute("data-entrance", "settled");
    expect(sprite()).toHaveAttribute("data-pose", "final");
    expect(input).toHaveValue("customer@example.test");
    expect(input).toBeEnabled();
  });

  it("keeps the CSS sprite decorative and does not gate the form on image loading", () => {
    render(demo());
    const mascot = document.querySelector(".login-entrance-mascot");
    expect(mascot).toHaveAttribute("aria-hidden", "true");
    expect(sprite().tagName).toBe("DIV");
    expect(mascot.querySelector("img, svg, button, [tabindex]")).toBeNull();
    // CSS image loading has no success/error callback that can block the form.
    fireEvent.focus(screen.getByLabelText("Demo email"));
    expect(sprite()).toHaveAttribute("data-pose", "final");
    expect(screen.getByLabelText("Demo email")).toBeEnabled();
  });

  it("immediately settles for reduced motion and cleans up the preference listener", () => {
    media.matches = true;
    const view = render(demo());
    expect(stage()).toHaveAttribute("data-entrance", "settled");
    expect(sprite()).toHaveAttribute("data-pose", "final");
    const listener = media.addEventListener.mock.calls[0][1];
    view.unmount();
    expect(media.removeEventListener).toHaveBeenCalledWith("change", listener);
  });

  it("stops when reduced motion is enabled during the entrance", () => {
    render(demo());
    const listener = media.addEventListener.mock.calls[0][1];
    act(() => { media.matches = true; listener(); });
    expect(stage()).toHaveAttribute("data-entrance", "settled");
    expect(sprite()).toHaveAttribute("data-pose", "final");
  });

  it("plays without reading or writing browser storage", () => {
    const read = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    render(demo());
    expect(stage()).toHaveAttribute("data-entrance", "running");
    expect(sprite()).toHaveAttribute("data-pose", "sequence");
    expect(read).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Demo email")).toBeEnabled();
  });

  it("leaves other AuthShell pages unwrapped", () => {
    render(<ThemeProvider><AuthShell t={langData.EN} lang="EN" setLang={vi.fn()} title="Recovery" titleId="recovery"><input aria-label="Recovery email" /></AuthShell></ThemeProvider>);
    expect(stage()).toBeNull();
    expect(sprite()).toBeNull();
    expect(document.querySelector("main > .login-shell > .login-card")).not.toBeNull();
  });

  it("Login opts in, preserves one form, and retains values through theme/language changes", () => {
    render(<LoginView />);
    expect(stage()).toHaveAttribute("data-entrance", "running");
    expect(sprite()).toHaveAttribute("data-pose", "sequence");
    const input = screen.getByLabelText(langData.EN.emailAddress);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "customer@example.test" } });
    fireEvent.click(screen.getByRole("button", { name: langData.EN.loginWelcome.enableDark }));
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    for (const lang of ["KH", "CN", "EN"]) {
      fireEvent.change(document.querySelector(".login-language-control select"), { target: { value: lang } });
      expect(screen.getByLabelText(langData[lang].emailAddress)).toBe(input);
      expect(input).toHaveValue("customer@example.test");
      expect(stage()).toHaveAttribute("data-entrance", "settled");
      expect(sprite()).toHaveAttribute("data-pose", "final");
    }
    expect(document.querySelectorAll("form")).toHaveLength(1);
    expect(screen.getByRole("link", { name: langData.EN.forgotPasswordQuestion })).toHaveAttribute("href", "/forgot-password");
    expect(screen.getByRole("link", { name: langData.EN.createAccount })).toHaveAttribute("href", "/register");
    expect(axios.post).not.toHaveBeenCalled();
  });

  it("preserves password submission/loading and Google click handlers", async () => {
    axios.post.mockRejectedValueOnce({ response: { data: { message: "Test validation response" } } });
    render(<LoginView />);
    fireEvent.focus(screen.getByLabelText(langData.EN.emailAddress));
    fireEvent.change(screen.getByLabelText(langData.EN.emailAddress), { target: { value: "customer@example.test" } });
    fireEvent.change(screen.getByLabelText(langData.EN.password), { target: { value: "test-password" } });
    expect(screen.getByRole("button", { name: langData.EN.loginWelcome.signIn })).toHaveAttribute("type", "submit");
    fireEvent.submit(document.querySelector("form"));
    expect(screen.getByRole("button", { name: langData.EN.loggingIn })).toBeDisabled();
    expect(stage()).toHaveAttribute("data-entrance", "settled");
    await waitFor(() => expect(screen.getByRole("button", { name: langData.EN.loginWelcome.signIn })).toBeEnabled());
    expect(stage()).toHaveAttribute("data-entrance", "settled");
    expect(axios.post).toHaveBeenCalledExactlyOnceWith("/login", { email: "customer@example.test", password: "test-password" });
    fireEvent.pointerDown(screen.getByRole("button", { name: langData.EN.googleContinue }));
    fireEvent.click(screen.getByRole("button", { name: langData.EN.googleContinue }));
    await waitFor(() => expect(startGoogle).toHaveBeenCalledExactlyOnceWith(undefined));
    expect(stage()).toHaveAttribute("data-entrance", "settled");
    expect(sprite()).toHaveAttribute("data-pose", "final");
  });

  it.each([
    ["EN", "This account has been deactivated. Please contact support for assistance."],
    ["KH", "គណនីនេះត្រូវបានបិទដំណើរការ។ សូមទាក់ទងផ្នែកជំនួយ ដើម្បីទទួលបានជំនួយ។"],
    ["CN", "此账户已停用。如需协助，请联系客户支持。"],
  ])("shows the localized deactivated-account response in %s", async (language, message) => {
    axios.post.mockRejectedValueOnce({ response: { status: 403, data: {
      code: "account_deactivated",
      message: "This account has been deactivated. Please contact support for assistance.",
    } } });
    render(<LoginView />);
    if (language !== "EN") {
      fireEvent.change(document.querySelector(".login-language-control select"), { target: { value: language } });
    }
    const t = langData[language];
    fireEvent.change(screen.getByLabelText(t.emailAddress), { target: { value: "customer@example.test" } });
    fireEvent.change(screen.getByLabelText(t.password), { target: { value: "correct-password" } });
    fireEvent.submit(document.querySelector("form"));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    expect(localStorage.getItem("token")).toBeNull();
  });

  it("keeps generic credential failures and successful website login behavior", async () => {
    axios.post.mockRejectedValueOnce({ response: { status: 401, data: { message: "Invalid email or password" } } });
    render(<LoginView />);
    fireEvent.change(screen.getByLabelText(langData.EN.emailAddress), { target: { value: "customer@example.test" } });
    fireEvent.change(screen.getByLabelText(langData.EN.password), { target: { value: "wrong-password" } });
    fireEvent.submit(document.querySelector("form"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Invalid email or password"));

    cleanup();
    axios.post.mockResolvedValueOnce({ data: { token: "website-token", user: { id: 3, role: "customer" } } });
    render(<LoginView />);
    fireEvent.change(screen.getByLabelText(langData.EN.emailAddress), { target: { value: "customer@example.test" } });
    fireEvent.change(screen.getByLabelText(langData.EN.password), { target: { value: "correct-password" } });
    fireEvent.submit(document.querySelector("form"));
    await waitFor(() => expect(localStorage.getItem("token")).toBe("website-token"));
    expect(JSON.parse(localStorage.getItem("user"))).toEqual({ id: 3, role: "customer" });
    expect(toast.success).toHaveBeenCalledWith(langData.EN.loginSuccessRedirecting);
  });
});
