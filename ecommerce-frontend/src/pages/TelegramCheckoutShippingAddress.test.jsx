// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, changeLanguage } from "../testUtils/telegramLanguage";
import langData from "../lang";
import { StrictMode } from "react";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import axios from "axios";
import { addressLabels, addressOptions, locationFields } from "../utils/customerAddresses";
import { clearTelegramSessionBinding, getTelegramSessionUser, primeTelegramSessionBinding } from "../utils/telegramSession";
import { TELEGRAM_CHECKOUT_DRAFT_KEY, clearTelegramCheckoutDraft, readTelegramCheckoutDraft, saveTelegramCheckoutDraft } from "../utils/telegramCheckoutDraft";
import TelegramCheckoutShippingAddress from "./TelegramCheckoutShippingAddress";
import { readFileSync } from "node:fs";

vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn() } }));
afterEach(() => {
  cleanup(); clearTelegramCheckoutDraft(); clearTelegramSessionBinding(); localStorage.clear(); sessionStorage.clear(); delete window.Telegram;
  delete axios.defaults.headers.common.Authorization; vi.clearAllMocks();
});
const customer = { id: 28, email: "customer@example.test", name: "Customer", role: "customer" };
const restored = { data: { restored: true, user: customer } };
const choices = { selectedAddressId: 3, shippingMethod: "J&T Express", paymentMethod: "ABA", deliveryLocation: "Downtown", deliveryNote: "Call before arriving" };
function locationCodes() {
  const value = {};
  for (const [index, field] of locationFields.entries()) value[field] = addressOptions(value)[index][0].code;
  return value;
}
const addresses = [
  { id: 3, label: "Home", recipient_name: "Home Recipient", phone: "+85512345678", address_detail: "House 3", is_default: false, ...locationCodes() },
  { id: 1, label: "Work", recipient_name: "Work Recipient", phone: "+85512345678", address_detail: "Office 1", is_default: true, ...locationCodes() },
  { id: 2, label: "Unavailable", recipient_name: "Old Recipient", phone: "+85512345678", ...locationCodes(), village_code: "missing" },
];
const addressResponse = { data: { addresses } };
function CheckoutDestination() {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  return <><p>Checkout destination</p><p>Navigation: {navigationType}</p><p>Route state: {JSON.stringify(location.state)}</p>
    <button type="button" onClick={() => navigate(-1)}>Go back</button></>;
}
function setup({ token = true, telegram = true, restore, get, draft, strict = false } = {}) {
  if (token) localStorage.setItem("token", "shipping-token");
  localStorage.setItem("user", JSON.stringify({ id: 99, email: "untrusted@example.test", role: "admin" }));
  const listeners = new Map();
  const webApp = { platform: "ios", initData: "signed-shipping-launch", colorScheme: "dark", ready: vi.fn(),
    onEvent: vi.fn((name, callback) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(callback); }),
    offEvent: vi.fn((name, callback) => listeners.get(name)?.delete(callback)) };
  if (telegram) window.Telegram = { WebApp: webApp };
  if (draft) {
    primeTelegramSessionBinding({ initData: webApp.initData, token: "shipping-token", account: customer, user: customer });
    saveTelegramCheckoutDraft(draft);
    clearTelegramSessionBinding();
  }
  const restoreRequest = restore || vi.fn().mockResolvedValue(restored);
  const api = { get: get || vi.fn().mockResolvedValue(addressResponse),
    post: vi.fn((url, ...args) => url === "/telegram-mini-app/restore-session"
      ? restoreRequest(...args) : Promise.reject(new Error("Unexpected mutation endpoint"))),
    put: vi.fn(), patch: vi.fn(), delete: vi.fn() };
  axios.create.mockReturnValue(api);
  const ui = <MemoryRouter initialEntries={["/telegram-app/cart", "/telegram-app/checkout/shipping-address"]}><Routes>
    <Route path="/telegram-app/checkout/shipping-address" element={<TelegramCheckoutShippingAddress />} />
    <Route path="/telegram-app/checkout" element={<CheckoutDestination />} />
    <Route path="/telegram-app/addresses/new" element={<p>Create address destination</p>} />
    <Route path="/telegram-app/addresses/:id/edit" element={<p>Edit address destination</p>} />
    <Route path="/telegram-app/cart" element={<p>Cart destination</p>} />
    <Route path="/telegram-app" element={<p>Mini App destination</p>} />
    <Route path="/login" element={<p>Website login forbidden</p>} />
  </Routes></MemoryRouter>;
  return { ...render(strict ? <StrictMode>{ui}</StrictMode> : ui), api, restoreRequest, webApp, listeners };
}
function assertOnlyReadRequests(api) {
  expect(api.get.mock.calls.every(([url]) => url === "/me/addresses")).toBe(true);
  expect(api.post.mock.calls.every(([url]) => url === "/telegram-mini-app/restore-session")).toBe(true);
  for (const method of ["put", "patch", "delete"]) expect(api[method]).not.toHaveBeenCalled();
}
function switchCustomer(webApp) {
  const other = { ...customer, id: 29, email: "other@example.test" };
  primeTelegramSessionBinding({ initData: webApp.initData, token: "shipping-token", account: other, user: other });
}

it("provides separate Edit links without selecting an address or mutating checkout choices", async () => {
  const draft = { ...choices, selectedAddressId: 1 };
  const { api } = setup({ draft });
  const edit = await screen.findByRole("link", { name: /Edit Home Recipient/ });
  expect(edit).toHaveAttribute("href", "/telegram-app/addresses/3/edit");
  expect(screen.getByRole("link", { name: /Edit Work Recipient/ })).toHaveAttribute("href", "/telegram-app/addresses/1/edit");
  expect(screen.getByRole("link", { name: /Edit Old Recipient/ })).toHaveAttribute("href", "/telegram-app/addresses/2/edit");
  expect(edit.closest("button")).toBeNull();
  expect(edit.querySelector(".bi-pencil")).toHaveAttribute("aria-hidden", "true");
  fireEvent.click(edit);
  expect(screen.getByText("Edit address destination")).toBeInTheDocument();
  expect(readTelegramCheckoutDraft()).toEqual({ ...draft, customerId: customer.id });
  assertOnlyReadRequests(api);
});

it("verifies the real Telegram session before explicitly authorized address loading", async () => {
  let resolve;
  const restore = vi.fn(() => new Promise(done => { resolve = done; }));
  const { api } = setup({ restore });
  expect(api.get).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: /Home/ })).not.toBeInTheDocument();
  await act(async () => resolve(restored));
  await screen.findByRole("button", { name: /Home/ });
  expect(api.post).toHaveBeenCalledExactlyOnceWith("/telegram-mini-app/restore-session", { init_data: "signed-shipping-launch" }, { headers: { Authorization: "Bearer shipping-token" } });
  expect(api.get).toHaveBeenCalledExactlyOnceWith("/me/addresses", expect.objectContaining({ headers: { Authorization: "Bearer shipping-token" }, signal: expect.any(AbortSignal) }));
  expect(axios.create).toHaveBeenCalledWith({ baseURL: "/api", headers: { Authorization: null }, timeout: 15000 });
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
  assertOnlyReadRequests(api);
});

it("preserves API order, highlights the usable default, and disables unavailable cards", async () => {
  const { api } = setup();
  const home = await screen.findByRole("button", { name: /Home/ });
  const work = screen.getByRole("button", { name: /Work/ });
  const invalid = screen.getByRole("button", { name: /Old Recipient/ });
  expect(screen.getAllByRole("button")).toEqual([home, work, invalid]);
  expect(home).toHaveAttribute("aria-pressed", "false");
  expect(work).toHaveAttribute("aria-pressed", "true");
  expect(work).toHaveClass("is-selected");
  expect(within(work).getByText("Default")).toBeInTheDocument();
  expect(work.querySelector(".bi-check-circle-fill").parentElement).toHaveAttribute("aria-hidden", "true");
  expect(within(work).getByText("Selected")).toBeInTheDocument();
  expect(within(home).queryByText("Selected")).not.toBeInTheDocument();
  expect(invalid).toBeDisabled();
  fireEvent.click(invalid);
  expect(screen.queryByText("Checkout destination")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^(Continue|Edit|Delete|Set Default)$/i })).not.toBeInTheDocument();
  assertOnlyReadRequests(api);
});

it("selects from anywhere on a card, merges only the selected ID, and immediately replaces checkout navigation", async () => {
  const { api } = setup({ draft: { ...choices, selectedAddressId: 1 } });
  const home = await screen.findByRole("button", { name: /Home/ });
  fireEvent.click(within(home).getByText("House 3"));
  expect(screen.getByText("Checkout destination")).toBeInTheDocument();
  expect(screen.getByText("Navigation: REPLACE")).toBeInTheDocument();
  expect(screen.getByText("Route state: null")).toBeInTheDocument();
  expect(readTelegramCheckoutDraft()).toEqual({ ...choices, customerId: customer.id });
  expect(api.get).toHaveBeenCalledOnce();
  expect(api.post).toHaveBeenCalledOnce();
  assertOnlyReadRequests(api);
  fireEvent.click(screen.getByRole("button", { name: "Go back" }));
  expect(screen.getByText("Cart destination")).toBeInTheDocument();
});

it("highlights an explicit saved selection before the default without reordering cards", async () => {
  setup({ draft: choices });
  expect(await screen.findByRole("button", { name: /Home/ })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: /Work/ })).toHaveAttribute("aria-pressed", "false");
  expect(readTelegramCheckoutDraft()).toEqual({ ...choices, customerId: customer.id });
});

it("clears a stale selection and falls back to the first usable address when the default is invalid", async () => {
  setup({ draft: { ...choices, selectedAddressId: 999 }, get: vi.fn().mockResolvedValue({ data: { addresses: [
    { ...addresses[2], is_default: true }, addresses[0], { ...addresses[1], is_default: false },
  ] } }) });
  expect(await screen.findByRole("button", { name: /Home/ })).toHaveAttribute("aria-pressed", "true");
  expect(readTelegramCheckoutDraft()).toEqual({ ...choices, customerId: customer.id, selectedAddressId: null });
});

it("offers SPA create and back links below the saved-address limit", async () => {
  const { api } = setup({ draft: choices });
  const create = await screen.findByRole("link", { name: "Create New Shipping Address" });
  expect(create).toHaveAttribute("href", "/telegram-app/addresses/new");
  const back = screen.getByRole("link", { name: /Back to Checkout/ });
  expect(back).toHaveAttribute("href", "/telegram-app/checkout");
  fireEvent.click(back);
  expect(screen.getByText("Checkout destination")).toBeInTheDocument();
  expect(readTelegramCheckoutDraft()).toEqual({ ...choices, customerId: customer.id });
  assertOnlyReadRequests(api);
});

it("creates from the empty-address state using the existing Mini App address route", async () => {
  const { api } = setup({ get: vi.fn().mockResolvedValue({ data: { addresses: [] } }) });
  await screen.findByText("No saved addresses yet.");
  fireEvent.click(screen.getByRole("link", { name: "Create New Shipping Address" }));
  expect(screen.getByText("Create address destination")).toBeInTheDocument();
  assertOnlyReadRequests(api);
});

it.each([9, 10, 11])("enforces the create-link limit for %s addresses", async count => {
  const { api } = setup({ get: vi.fn().mockResolvedValue({ data: { addresses: Array.from({ length: count }, (_, index) => ({ ...addresses[0], id: index + 1 })) } }) });
  await screen.findAllByRole("button", { name: /Home/ });
  const create = screen.queryByRole("link", { name: "Create New Shipping Address" });
  if (count < 10) expect(create).toBeInTheDocument();
  else {
    expect(create).not.toBeInTheDocument();
    expect(screen.getByText("You can save up to 10 addresses.")).toBeInTheDocument();
  }
  assertOnlyReadRequests(api);
});

it.each([{ token: false }, { telegram: false }, { restore: vi.fn().mockRejectedValue({ response: { status: 401 } }) }])("shows Mini App sign-in guidance for an invalid initial session (%#)", async options => {
  const { api } = setup(options);
  await screen.findByText("Please sign in to BBS again.");
  expect(api.get).not.toHaveBeenCalled();
  expect(screen.queryByText("Website login forbidden")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "Return to Mini App" }));
  expect(screen.getByText("Mini App destination")).toBeInTheDocument();
  assertOnlyReadRequests(api);
});

it("handles address 401 responses with safe Mini App sign-in guidance", async () => {
  const { api } = setup({ get: vi.fn().mockRejectedValue({ response: { status: 401, data: { message: "Internal auth details" } } }) });
  await screen.findByText("Please sign in to BBS again.");
  expect(screen.getByRole("link", { name: "Return to Mini App" })).toHaveAttribute("href", "/telegram-app");
  expect(screen.queryByText("Internal auth details")).not.toBeInTheDocument();
  expect(screen.queryByText("Website login forbidden")).not.toBeInTheDocument();
  assertOnlyReadRequests(api);
});

it("requires a verified customer ID before exposing address selection", async () => {
  const { api } = setup({ restore: vi.fn().mockResolvedValue({ data: { restored: true, user: { ...customer, id: undefined } } }) });
  await screen.findByText("Please sign in to BBS again.");
  expect(api.get).not.toHaveBeenCalled();
  expect(screen.queryByRole("link", { name: "Create New Shipping Address" })).not.toBeInTheDocument();
  assertOnlyReadRequests(api);
});

it.each(["restore", "addresses"])("allows a temporary %s failure to retry without losing the session or draft", async stage => {
  const restore = stage === "restore" ? vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(restored) : undefined;
  const get = stage === "addresses" ? vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(addressResponse) : undefined;
  const { api } = setup({ restore, get, draft: choices });
  const storageBefore = { ...sessionStorage };
  await screen.findByText("Unable to load shipping addresses. Please try again.");
  expect(localStorage.getItem("token")).toBe("shipping-token");
  expect({ ...sessionStorage }).toEqual(storageBefore);
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByRole("button", { name: /Home/ })).toHaveAttribute("aria-pressed", "true");
  expect(readTelegramCheckoutDraft()).toEqual({ ...choices, customerId: customer.id });
  expect(screen.queryByText("Please sign in to BBS again.")).not.toBeInTheDocument();
  assertOnlyReadRequests(api);
});

it.each([null, {}, { addresses: [null] }, { addresses: [["wrong"]] }])("handles malformed address data safely (%#)", async data => {
  const { api } = setup({ get: vi.fn().mockResolvedValue({ data }) });
  await screen.findByRole("button", { name: "Retry" });
  expect(screen.queryByRole("button", { name: /Home/ })).not.toBeInTheDocument();
  expect(localStorage.getItem("token")).toBe("shipping-token");
  assertOnlyReadRequests(api);
});

it.each(["token", "launch", "customer"])("refuses selection after an unannounced %s switch", async change => {
  const { api, webApp } = setup({ draft: choices });
  const work = await screen.findByRole("button", { name: /Work/ });
  const storageBefore = { ...sessionStorage };
  if (change === "token") localStorage.setItem("token", "other-token");
  if (change === "launch") webApp.initData = "other-launch";
  if (change === "customer") switchCustomer(webApp);
  fireEvent.click(work);
  expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
  expect(screen.queryByText("Checkout destination")).not.toBeInTheDocument();
  expect({ ...sessionStorage }).toEqual(storageBefore);
  assertOnlyReadRequests(api);
});

it.each(["token", "launch", "customer", "unmount"])("ignores stale address responses after %s changes", async change => {
  let resolve;
  const get = vi.fn(() => new Promise(done => { resolve = done; }));
  const { api, webApp, unmount } = setup({ get });
  await waitFor(() => expect(get).toHaveBeenCalledOnce());
  const signal = get.mock.calls[0][1].signal;
  if (change === "token") localStorage.setItem("token", "other-token");
  if (change === "launch") webApp.initData = "other-launch";
  if (change === "customer") switchCustomer(webApp);
  if (change === "unmount") unmount();
  else act(() => window.dispatchEvent(new Event("userChanged")));
  expect(signal.aborted).toBe(true);
  await act(async () => resolve(addressResponse));
  expect(screen.queryByRole("button", { name: /Home/ })).not.toBeInTheDocument();
  expect(screen.queryByText("Checkout destination")).not.toBeInTheDocument();
  if (change !== "unmount") expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
  assertOnlyReadRequests(api);
});

it("does not request addresses after the Telegram launch changes during session restore", async () => {
  let resolve;
  const restore = vi.fn(() => new Promise(done => { resolve = done; }));
  const { api, webApp } = setup({ restore });
  webApp.initData = "other-launch";
  await act(async () => resolve(restored));
  expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
  expect(api.get).not.toHaveBeenCalled();
  expect(localStorage.getItem("token")).toBe("shipping-token");
});

it("uses Telegram themes and removes theme and activation listeners under StrictMode", async () => {
  const { api, webApp, listeners, unmount } = setup({ strict: true });
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  await screen.findByRole("button", { name: /Home/ });
  expect(webApp.ready).toHaveBeenCalled();
  expect(listeners.get("themeChanged").size).toBe(1);
  expect(listeners.get("activated").size).toBe(1);
  for (const theme of ["light", "dark"]) {
    act(() => { webApp.colorScheme = theme; listeners.get("themeChanged").forEach(callback => callback()); });
    expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", theme);
  }
  assertOnlyReadRequests(api);
  unmount();
  expect(listeners.get("themeChanged").size).toBe(0);
  expect(listeners.get("activated").size).toBe(0);
});

it("translates saved-address controls and locations while displaying recipient titles instead of labels", async () => {
  const { api } = setup();
  await screen.findByText("Home Recipient");
  const counts = [api.get.mock.calls.length, api.post.mock.calls.length];
  for (const code of ["EN", "KH", "CN"]) {
    changeLanguage(code); const t = langData[code];
    expect(screen.getByRole("heading", { name: t.shippingAddress })).toBeInTheDocument();
    expect(screen.queryByText(t.shippingAddressFlow.home)).not.toBeInTheDocument();
    expect(screen.getByText("Home Recipient").tagName).toBe("STRONG");
    expect(screen.queryByText("Work")).not.toBeInTheDocument();
    expect(screen.getByText("Work Recipient")).toBeInTheDocument();
    expect(screen.getByText(t.savedAddresses.default)).toBeInTheDocument();
    expect(screen.getByText(t.shippingAddressFlow.selected)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: `${t.edit} Home Recipient — +85512345678` })).toHaveAttribute("href", "/telegram-app/addresses/3/edit");
    expect(screen.getByRole("link", { name: t.shippingAddressFlow.create })).toHaveAttribute("href", "/telegram-app/addresses/new");
    expect(screen.getAllByText(addressLabels(addresses[0], code).join(" · ")).length).toBeGreaterThan(0);
  }
  expect([api.get.mock.calls.length, api.post.mock.calls.length]).toEqual(counts);
});

it("clears the matching rejected address-selector session and preserves the customer's draft and preferences", async () => {
  localStorage.setItem("lang", "CN");
  localStorage.setItem("bbs.theme", "dark");
  const { api, webApp } = setup({ draft: choices, get: vi.fn().mockRejectedValue({ response: { status: 401 } }) });
  await screen.findByText("Please sign in to BBS again.");
  expect(localStorage.getItem("token")).toBeNull();
  expect(localStorage.getItem("user")).toBeNull();
  expect(axios.defaults.headers.common.Authorization).toBeUndefined();
  expect(getTelegramSessionUser()).toBeNull();
  expect(readTelegramCheckoutDraft()).toBeNull();
  expect(JSON.parse(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY))).toEqual({ ...choices, customerId: customer.id });
  expect(localStorage.getItem("lang")).toBe("CN");
  expect(localStorage.getItem("bbs.theme")).toBe("dark");
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  assertOnlyReadRequests(api);
  localStorage.setItem("token", "renewed-token");
  primeTelegramSessionBinding({ token: "renewed-token", initData: webApp.initData, account: customer, user: customer });
  expect(readTelegramCheckoutDraft()).toEqual({ ...choices, customerId: customer.id });
});

it.each([undefined, 403, 404, 500, 502, 503])("retains address-selector auth after non-401 failure %s", async status => {
  const { api } = setup({ draft: choices, get: vi.fn().mockRejectedValue(status ? { response: { status } } : new Error("offline")) });
  await screen.findByText(status === 403 ? "Please sign in to BBS again." : "Unable to load shipping addresses. Please try again.");
  expect(localStorage.getItem("token")).toBe("shipping-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(customer);
  expect(getTelegramSessionUser()).toEqual(customer);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer shipping-token");
  expect(readTelegramCheckoutDraft()).toEqual({ ...choices, customerId: customer.id });
  assertOnlyReadRequests(api);
});

it("ignores an old address-selector 401 after a newer login even when its listener already hid the old page", async () => {
  let reject;
  const get = vi.fn(() => new Promise((_, fail) => { reject = fail; }));
  const { api, webApp } = setup({ draft: choices, get });
  await waitFor(() => expect(get).toHaveBeenCalledOnce());
  const newer = { ...customer, id: 99, email: "newer@example.test" };
  localStorage.setItem("token", "newer-token");
  localStorage.setItem("user", JSON.stringify(newer));
  axios.defaults.headers.common.Authorization = "Bearer newer-token";
  primeTelegramSessionBinding({ token: "newer-token", initData: webApp.initData, account: newer, user: newer });
  const draft = saveTelegramCheckoutDraft({ deliveryNote: "New customer's note" });
  act(() => window.dispatchEvent(new Event("userChanged")));
  await act(async () => reject({ response: { status: 401 } }));
  expect(localStorage.getItem("token")).toBe("newer-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(newer);
  expect(getTelegramSessionUser()).toEqual(newer);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer newer-token");
  expect(readTelegramCheckoutDraft()).toEqual(draft);
  assertOnlyReadRequests(api);
});


it("scopes underline removal to page actions and removes the inherited viewport minimum", async () => {
  const styles = document.createElement("style");
  const shellStyles = readFileSync("src/pages/telegram-mini-app.css", "utf8");
  const pageStyles = readFileSync("src/pages/telegram-checkout-shipping-address.css", "utf8");
  styles.textContent = `a { text-decoration: underline; } ${shellStyles} ${pageStyles}`;
  document.head.append(styles);
  const outsideLink = document.createElement("a");
  outsideLink.href = "/unrelated";
  document.body.append(outsideLink);
  try {
    setup(); await screen.findByText("Home Recipient");
    const page = screen.getByRole("main");
    for (const link of within(page).getAllByRole("link")) {
      expect(getComputedStyle(link).textDecoration).toBe("none");
      expect(getComputedStyle(link).minHeight).toBe("44px");
    }
    expect(getComputedStyle(outsideLink).textDecoration).toBe("underline");
    expect(getComputedStyle(page).minHeight).toBe("0px");
    expect(screen.getByRole("link", { name: /Back to Checkout/ }).querySelector(".bi-arrow-left")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("link", { name: "Create New Shipping Address" }).querySelector(".bi-plus-lg")).toHaveAttribute("aria-hidden", "true");
  } finally {
    styles.remove(); outsideLink.remove();
  }
});
