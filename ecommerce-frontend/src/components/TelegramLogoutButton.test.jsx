// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import axios from "axios";
import TelegramLogoutButton from "./TelegramLogoutButton";
import TelegramCart from "../pages/TelegramCart";
import { changeLanguage, render } from "../testUtils/telegramLanguage";
import { clearTelegramSessionBinding, getTelegramSessionGeneration, getTelegramSessionUser, primeTelegramSessionBinding } from "../utils/telegramSession";
import { clearTelegramCheckoutDraft, readTelegramCheckoutDraft, saveTelegramCheckoutDraft } from "../utils/telegramCheckoutDraft";
import langData from "../lang";

vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn(), post: vi.fn() } }));
afterEach(() => {
  cleanup(); clearTelegramCheckoutDraft(); clearTelegramSessionBinding();
  localStorage.clear(); sessionStorage.clear(); delete window.Telegram;
  delete axios.defaults.headers.common.Authorization;
  vi.restoreAllMocks(); vi.clearAllMocks();
});
const customer = { id: 28, role: "customer", email: "customer@example.test", name: "Customer" };
function bind(token = "current-token", user = customer) {
  localStorage.setItem("token", token);
  localStorage.setItem("user", JSON.stringify(user));
  axios.defaults.headers.common.Authorization = `Bearer ${token}`;
  primeTelegramSessionBinding({ initData: window.Telegram.WebApp.initData, token, account: user, user });
}
function Destination() {
  const location = useLocation();
  return <><p>Telegram entry</p><output data-testid="logout-result">{location.state?.telegramLogout}</output></>;
}
function Navigation() {
  return <><output data-testid="path">{useLocation().pathname}</output><output data-testid="navigation">{useNavigationType()}</output></>;
}
function setup({ signedIn = true, post = vi.fn().mockResolvedValue({ status: 200 }) } = {}) {
  window.Telegram = { WebApp: { platform: "ios", initData: "signed-launch", colorScheme: "dark", onEvent: vi.fn(), offEvent: vi.fn(), ready: vi.fn() } };
  if (signedIn) {
    bind();
    saveTelegramCheckoutDraft({ selectedAddressId: 3, deliveryNote: "Private note" });
  }
  const api = { post, get: vi.fn(), delete: vi.fn() };
  axios.create.mockReturnValue(api);
  const view = render(<MemoryRouter initialEntries={["/telegram-app/shop"]}>
    <Routes>
      <Route path="/telegram-app/shop" element={<><TelegramLogoutButton /><Link to="/telegram-app/cart">Open Cart</Link></>} />
      <Route path="/telegram-app/cart" element={<TelegramCart />} />
      <Route path="/telegram-app" element={<Destination />} />
    </Routes><Navigation />
  </MemoryRouter>);
  return { ...view, api };
}

function confirmLogout() {
  fireEvent.click(screen.getByRole("button", { name: "Logout" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Sign out of Blue Boy Shop?" })).getByRole("button", { name: "Sign Out" }));
}

it("hides logout for unverified storage alone", () => {
  localStorage.setItem("token", "unverified-token"); localStorage.setItem("user", JSON.stringify(customer));
  setup({ signedIn: false });
  expect(screen.queryByRole("button", { name: "Logout" })).not.toBeInTheDocument();
  expect(axios.create).not.toHaveBeenCalled();
});

it.each(["EN", "KH", "CN"])("opens the styled, localized confirmation dialog in %s without using window.confirm", lang => {
  setup();
  const nativeConfirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  changeLanguage(lang);
  fireEvent.click(screen.getByRole("button", { name: lang === "EN" ? "Logout" : langData[lang].telegramSignOut }));
  const dialog = screen.getByRole("dialog", { name: langData[lang].telegramLogoutConfirmTitle });
  expect(dialog.tagName).not.toBe("DIALOG");
  expect(within(dialog).getByText(langData[lang].telegramLogoutConfirmMessage)).toBeInTheDocument();
  expect(dialog.querySelector(".telegram-logout-dialog__icon")).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: langData[lang].cancel })).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: langData[lang].telegramSignOut })).toBeInTheDocument();
  expect(dialog).toHaveAttribute("aria-modal", "true");
  expect(nativeConfirm).not.toHaveBeenCalled();
});

it("uses the resolved manual theme for the body-level logout portal", () => {
  localStorage.setItem("bbs.telegram.theme", "light");
  const { api } = setup();
  fireEvent.click(screen.getByRole("button", { name: "Logout" }));
  const dialog = screen.getByRole("dialog", { name: "Sign out of Blue Boy Shop?" });
  expect(dialog.closest(".telegram-logout-overlay")).toHaveAttribute("data-telegram-theme", "light");
  expect(api.post).not.toHaveBeenCalled();
});

it.each(["Cancel", "Escape"])("%s dismisses confirmation without changing session, draft, theme or route", dismiss => {
  const { api } = setup();
  localStorage.setItem("lang", "EN"); localStorage.setItem("bbs.theme", "dark");
  const stored = { ...localStorage }, draft = readTelegramCheckoutDraft(), generation = getTelegramSessionGeneration();
  const trigger = screen.getByRole("button", { name: "Logout" });
  trigger.focus(); fireEvent.click(trigger);
  const dialog = screen.getByRole("dialog", { name: "Sign out of Blue Boy Shop?" });
  const cancel = within(dialog).getByRole("button", { name: "Cancel" });
  expect(cancel).toHaveFocus();
  expect(dialog).toHaveAttribute("aria-modal", "true");
  expect(axios.create).not.toHaveBeenCalled();
  expect(api.post).not.toHaveBeenCalled();
  if (dismiss === "Cancel") fireEvent.click(cancel);
  else if (dismiss === "Escape") fireEvent.keyDown(cancel, { key: "Escape" });
  
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus(); expect(trigger).toBeEnabled();
  expect({ ...localStorage }).toEqual(stored);
  expect(getTelegramSessionUser()).toEqual(customer);
  expect(getTelegramSessionGeneration()).toBe(generation);
  expect(readTelegramCheckoutDraft()).toEqual(draft);
  expect(screen.getByTestId("path")).toHaveTextContent("/telegram-app/shop");
  expect(screen.getByTestId("navigation")).toHaveTextContent("POP");
  expect(window.Telegram.WebApp.colorScheme).toBe("dark");
  expect(api.post).not.toHaveBeenCalled(); expect(api.delete).not.toHaveBeenCalled();
});

it("keeps keyboard focus in the dialog and leaves it open when the backdrop is clicked", () => {
  const { api } = setup();
  fireEvent.click(screen.getByRole("button", { name: "Logout" }));
  const dialog = screen.getByRole("dialog");
  const cancel = within(dialog).getByRole("button", { name: "Cancel" });
  const confirm = within(dialog).getByRole("button", { name: "Sign Out" });
  fireEvent.keyDown(cancel, { key: "Tab", shiftKey: true });
  expect(confirm).toHaveFocus();
  fireEvent.keyDown(confirm, { key: "Tab" });
  expect(cancel).toHaveFocus();
  fireEvent.click(dialog.parentElement);
  expect(screen.getByRole("dialog")).toBe(dialog);
  expect(api.post).not.toHaveBeenCalled();
});

it.each(["token", "launch", "generation"])("a confirmation opened before a %s change cannot sign out the replacement session", change => {
  const { api } = setup();
  fireEvent.click(screen.getByRole("button", { name: "Logout" }));
  const confirm = within(screen.getByRole("dialog")).getByRole("button", { name: "Sign Out" });
  if (change === "token") bind("new-token", { ...customer, id: 29, email: "new@example.test" });
  else {
    if (change === "launch") window.Telegram.WebApp.initData = "new-launch";
    else clearTelegramSessionBinding();
    bind();
  }
  saveTelegramCheckoutDraft({ selectedAddressId: 8, deliveryNote: "New session" });
  const stored = { ...localStorage }, draft = readTelegramCheckoutDraft(), user = getTelegramSessionUser();
  // No observer event: the confirmation handler itself must reject stale intent.
  fireEvent.click(confirm);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
  expect({ ...localStorage }).toEqual(stored);
  expect(getTelegramSessionUser()).toEqual(user); expect(readTelegramCheckoutDraft()).toEqual(draft);
  expect(screen.getByTestId("path")).toHaveTextContent("/telegram-app/shop");
});

it.each([
  ["200", null, "confirmed"],
  ["401", { response: { status: 401 } }, "unusable"],
  ["network", new Error("offline"), "unconfirmed"],
  ["500", { response: { status: 500 } }, "unconfirmed"],
  ["timeout", { code: "ECONNABORTED" }, "unconfirmed"],
])("%s signs out inside Telegram using replace navigation (%s)", async (_label, failure, outcome) => {
  const post = failure ? vi.fn().mockRejectedValue(failure) : vi.fn().mockResolvedValue({ status: 200 });
  const { api } = setup({ post });
  localStorage.setItem("lang", "KH"); localStorage.setItem("bbs.theme", "dark");
  confirmLogout();
  await screen.findByText("Telegram entry");
  expect(screen.getByTestId("logout-result")).toHaveTextContent(outcome);
  expect(screen.getByTestId("path")).toHaveTextContent(/^\/telegram-app$/);
  expect(screen.getByTestId("navigation")).toHaveTextContent("REPLACE");
  expect(post).toHaveBeenCalledExactlyOnceWith("/logout", {}, { headers: { Authorization: "Bearer current-token" } });
  expect(axios.post).not.toHaveBeenCalled();
  expect(api.get).not.toHaveBeenCalled(); expect(api.delete).not.toHaveBeenCalled();
  expect(localStorage.getItem("token")).toBeNull(); expect(localStorage.getItem("user")).toBeNull();
  expect(sessionStorage.getItem("bbs.telegramCheckoutDraft")).toBeNull();
  expect(localStorage.getItem("lang")).toBe("KH"); expect(localStorage.getItem("bbs.theme")).toBe("dark");
  expect(window.Telegram.WebApp.colorScheme).toBe("dark");
});

it("prevents duplicate clicks and translates pending state without restarting logout", async () => {
  let resolve;
  const post = vi.fn(() => new Promise(done => { resolve = done; }));
  setup({ post });
  fireEvent.click(screen.getByRole("button", { name: "Logout" }));
  expect(post).not.toHaveBeenCalled();
  const button = within(screen.getByRole("dialog")).getByRole("button", { name: "Sign Out" });
  fireEvent.click(button); fireEvent.click(button);
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    expect(screen.getByRole("button", { name: langData[lang].telegramSigningOut })).toBeDisabled();
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: langData[lang].cancel })).toBeDisabled();
  }
  expect(post).toHaveBeenCalledOnce();
  await act(async () => resolve({ status: 200 }));
  expect(screen.getByText("Telegram entry")).toBeInTheDocument();
});

it("a late logout preserves a newer customer's session and route", async () => {
  let resolve;
  setup({ post: vi.fn(() => new Promise(done => { resolve = done; })) });
  confirmLogout();
  const newerUser = { ...customer, id: 29, email: "new@example.test" };
  bind("newer-token", newerUser);
  saveTelegramCheckoutDraft({ selectedAddressId: 8, deliveryNote: "New customer note" });
  await act(async () => resolve({ status: 200 }));
  expect(screen.getByTestId("path")).toHaveTextContent("/telegram-app/shop");
  expect(screen.getByRole("button", { name: "Logout" })).toBeEnabled();
  expect(localStorage.getItem("token")).toBe("newer-token");
  expect(JSON.parse(sessionStorage.getItem("bbs.telegramCheckoutDraft"))).toMatchObject({ customerId: 29, selectedAddressId: 8 });
});

it("does not navigate over a new login completed by an auth observer during cleanup", async () => {
  setup();
  const newLogin = () => bind("replacement-token");
  window.addEventListener("userChanged", newLogin, { once: true });
  confirmLogout();
  await waitFor(() => expect(screen.getByRole("button", { name: "Logout" })).toBeEnabled());
  expect(localStorage.getItem("token")).toBe("replacement-token");
  expect(screen.getByTestId("path")).toHaveTextContent("/telegram-app/shop");
});

it.each([true, false])("finishes logout after leaving its control and prevents stale cart data (loaded=%s)", async loaded => {
  let resolveLogout, resolveCart;
  const { api } = setup({ post: vi.fn(() => new Promise(done => { resolveLogout = done; })) });
  api.get.mockImplementation(() => new Promise(done => { resolveCart = done; }));
  const cart = { data: [{ id: 9, quantity: 2, product: { name: "Previous customer cart", selling_price: 12 } }] };
  confirmLogout();
  fireEvent.click(screen.getByRole("link", { name: "Open Cart" }));
  await waitFor(() => expect(api.get).toHaveBeenCalledWith("/cart", expect.any(Object)));
  if (loaded) {
    await act(async () => resolveCart(cart));
    expect(screen.getByText("Previous customer cart")).toBeInTheDocument();
  }
  await act(async () => resolveLogout({ status: 200 }));
  expect(screen.getByText("Telegram entry")).toBeInTheDocument();
  expect(screen.getByTestId("navigation")).toHaveTextContent("REPLACE");
  if (!loaded) await act(async () => resolveCart(cart));
  expect(screen.queryByText("Previous customer cart")).not.toBeInTheDocument();
  expect(localStorage.getItem("token")).toBeNull();
  expect(api.post).toHaveBeenCalledExactlyOnceWith("/logout", {}, { headers: { Authorization: "Bearer current-token" } });
  expect(api.delete).not.toHaveBeenCalled();
});
