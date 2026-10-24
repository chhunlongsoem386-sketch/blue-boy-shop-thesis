// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import axios from "axios";
import * as googleAuth from "../utils/googleAuth";
import langData from "../lang";
import GoogleComplete, { GOOGLE_COMPLETION_REDIRECT_DELAY_MS } from "./GoogleComplete";
import { replaceWithDocumentNavigation } from "../utils/googleCompletionNavigation";

vi.mock("axios", () => ({ default: { post: vi.fn(), defaults: { headers: { common: {} } } } }));
vi.mock("../components/AuthShell", () => ({ default: ({ children, title, subtitle, titleId }) => <main><h1 id={titleId}>{title}</h1><p>{subtitle}</p>{children}</main> }));
vi.mock("../utils/sounds", () => ({ playSuccess: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn() } }));
vi.mock("../utils/googleCompletionNavigation", () => ({ replaceWithDocumentNavigation: vi.fn() }));

function CurrentRoute() {
  const location = useLocation();
  return <p data-testid="current-route">{location.pathname}</p>;
}

let scheduledCallback;
let originalSetTimeout;
let clearTimeoutSpy;

function mockCompletionTimer() {
  originalSetTimeout = window.setTimeout.bind(window);
  scheduledCallback = null;
  vi.spyOn(window, "setTimeout").mockImplementation((callback, delay, ...args) => {
    if (delay === GOOGLE_COMPLETION_REDIRECT_DELAY_MS) {
      scheduledCallback = () => callback(...args);
      return 812;
    }
    return originalSetTimeout(callback, delay, ...args);
  });
  clearTimeoutSpy = vi.spyOn(window, "clearTimeout");
}

function renderCompletion(lang = "EN") {
  return render(<MemoryRouter initialEntries={["/auth/google/complete"]}>
    <Routes>
      <Route path="/auth/google/complete" element={<GoogleComplete lang={lang} setLang={vi.fn()} />} />
      <Route path="/home" element={<><h1>Home loaded</h1><CurrentRoute /></>} />
      <Route path="/cart" element={<><h1>Cart loaded</h1><CurrentRoute /></>} />
    </Routes>
  </MemoryRouter>);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  axios.defaults.headers.common = {};
  window.history.replaceState({}, "", "/auth/google/complete#handoff=single-use-handoff");
  sessionStorage.setItem("bbs.google.pending", JSON.stringify({
    verifier: "test-verifier",
    redirectTo: null,
    expires: Date.now() + 60_000,
  }));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState({}, "", "/");
  vi.restoreAllMocks();
});

it("persists Google auth, shows success, then replaces the document with the safe destination", async () => {
  mockCompletionTimer();
  const user = { id: 42, name: "Customer", email: "customer@example.test", role: "customer" };
  axios.post.mockResolvedValueOnce({ data: { token: "google-token", user } });
  const finishSpy = vi.spyOn(googleAuth, "finishGoogleLogin");
  const onUserChanged = vi.fn();
  window.addEventListener("userChanged", onUserChanged);

  renderCompletion("EN");

  expect(await screen.findByRole("heading", { name: langData.EN.googleCompleteSuccessTitle })).toBeInTheDocument();
  expect(screen.getByText(langData.EN.googleCompleteSuccessMessage)).toBeInTheDocument();
  expect(screen.getByText(langData.EN.googleCompleteRedirectMessage)).toBeInTheDocument();
  await waitFor(() => expect(onUserChanged).toHaveBeenCalledOnce());
  expect(finishSpy).toHaveBeenCalledWith({ token: "google-token", user }, null);
  expect(axios.post).toHaveBeenCalledWith("/auth/google/complete", {
    handoff: "single-use-handoff",
    verifier: "test-verifier",
  });
  expect(localStorage.getItem("token")).toBe("google-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(user);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer google-token");
  expect(screen.queryByRole("heading", { name: "Home loaded" })).not.toBeInTheDocument();
  expect(replaceWithDocumentNavigation).not.toHaveBeenCalled();
  expect(scheduledCallback).toBeTypeOf("function");
  expect(window.location.pathname).toBe("/auth/google/complete");

  await act(async () => scheduledCallback());
  expect(replaceWithDocumentNavigation).toHaveBeenCalledOnce();
  expect(replaceWithDocumentNavigation).toHaveBeenCalledWith("/home");
  expect(JSON.stringify(replaceWithDocumentNavigation.mock.calls)).not.toContain("single-use-handoff");
  expect(JSON.stringify(replaceWithDocumentNavigation.mock.calls)).not.toContain("google-token");
  window.removeEventListener("userChanged", onUserChanged);
});

it.each(["KH", "CN"])("renders the successful Google completion copy in %s", async lang => {
  axios.post.mockResolvedValueOnce({ data: {
    token: "google-token",
    user: { id: 42, name: "Customer", role: "customer" },
  } });
  renderCompletion(lang);
  expect(await screen.findByRole("heading", { name: langData[lang].googleCompleteSuccessTitle })).toBeInTheDocument();
  expect(screen.getByText(langData[lang].googleCompleteSuccessMessage)).toBeInTheDocument();
  expect(screen.getByText(langData[lang].googleCompleteRedirectMessage)).toBeInTheDocument();
});

it("does not replace the document after a failed handoff and keeps the login action available", async () => {
  axios.post.mockRejectedValueOnce({ response: { data: { code: "googleFailed" } } });
  renderCompletion("EN");

  expect(await screen.findByRole("alert")).toHaveTextContent(langData.EN.googleFailed);
  expect(screen.getByRole("heading", { name: langData.EN.googleCompleteErrorTitle })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: langData.EN.loginTitle })).toHaveAttribute("href", "/login");
  expect(replaceWithDocumentNavigation).not.toHaveBeenCalled();
});

it("uses the same delayed document replacement after confirming an existing BBS account", async () => {
  mockCompletionTimer();
  axios.post
    .mockResolvedValueOnce({ data: { status: "link_required", email: "customer@example.test" } })
    .mockResolvedValueOnce({ data: {
      token: "linked-google-token",
      user: { id: 42, name: "Customer", role: "customer" },
    } });
  renderCompletion("EN");

  const password = await screen.findByLabelText(langData.EN.password);
  fireEvent.change(password, { target: { value: "existing-password" } });
  fireEvent.click(screen.getByRole("button", { name: langData.EN.googleLinkConfirm }));
  expect(await screen.findByRole("heading", { name: langData.EN.googleCompleteSuccessTitle })).toBeInTheDocument();
  expect(axios.post).toHaveBeenNthCalledWith(2, "/auth/google/complete", {
    handoff: "single-use-handoff",
    verifier: "test-verifier",
    link: true,
    password: "existing-password",
  });
  expect(replaceWithDocumentNavigation).not.toHaveBeenCalled();

  await act(async () => scheduledCallback());
  expect(replaceWithDocumentNavigation).toHaveBeenCalledWith("/home");
});

it("clears the delayed document replacement timer if the completion screen unmounts", async () => {
  mockCompletionTimer();
  axios.post.mockResolvedValueOnce({ data: {
    token: "google-token",
    user: { id: 42, name: "Customer", role: "customer" },
  } });
  const view = renderCompletion("EN");
  await screen.findByRole("heading", { name: langData.EN.googleCompleteSuccessTitle });
  view.unmount();
  expect(clearTimeoutSpy).toHaveBeenCalledWith(812);
  expect(replaceWithDocumentNavigation).not.toHaveBeenCalled();
});
