// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import axios from "axios";
import GoogleComplete from "./GoogleComplete";
import langData from "../lang";

vi.mock("axios", () => ({ default: { post: vi.fn(), defaults: { headers: { common: {} } } } }));
vi.mock("../components/AuthShell", () => ({ default: ({ children }) => <div>{children}</div> }));
vi.mock("../utils/sounds", () => ({ playSuccess: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn() } }));

function CurrentRoute() {
  const location = useLocation();
  return <p data-testid="current-route">{location.pathname}</p>;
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
  vi.clearAllMocks();
});

it("stores Google auth, dispatches userChanged, then uses SPA navigation to Home", async () => {
  const user = { id: 42, name: "Customer", email: "customer@example.test", role: "customer" };
  axios.post.mockResolvedValueOnce({ data: { token: "google-token", user } });
  const onUserChanged = vi.fn();
  window.addEventListener("userChanged", onUserChanged);

  render(<MemoryRouter initialEntries={["/auth/google/complete"]}>
    <Routes>
      <Route path="/auth/google/complete" element={<GoogleComplete lang="EN" setLang={vi.fn()} />} />
      <Route path="/home" element={<><h1>Home loaded</h1><CurrentRoute /></>} />
    </Routes>
  </MemoryRouter>);

  expect(await screen.findByRole("heading", { name: "Home loaded" })).toBeInTheDocument();
  await waitFor(() => expect(onUserChanged).toHaveBeenCalledOnce());
  expect(axios.post).toHaveBeenCalledWith("/auth/google/complete", {
    handoff: "single-use-handoff",
    verifier: "test-verifier",
  });
  expect(localStorage.getItem("token")).toBe("google-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(user);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer google-token");
  expect(screen.getByTestId("current-route")).toHaveTextContent("/home");
  expect(window.location.pathname).toBe("/auth/google/complete");
  window.removeEventListener("userChanged", onUserChanged);
});

it("keeps the account-deactivated translation selected at login submission", () => {
  expect(langData.EN.loginAccountDeactivated).toBe("This account has been deactivated. Please contact support for assistance.");
  expect(langData.KH.loginAccountDeactivated).toBe("គណនីនេះត្រូវបានបិទដំណើរការ។ សូមទាក់ទងផ្នែកជំនួយ ដើម្បីទទួលបានជំនួយ។");
  expect(langData.CN.loginAccountDeactivated).toBe("此账户已停用。如需协助，请联系客户支持。");
});
