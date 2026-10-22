// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, changeLanguage, selectTelegramLanguage } from "../testUtils/telegramLanguage";
import langData from "../lang";
import * as telegramLanguage from "../context/useTelegramLanguage";
import { act, cleanup, waitFor, fireEvent, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import axios from "axios";
import { clearTelegramSessionBinding, getTelegramSessionUser, primeTelegramSessionBinding } from "../utils/telegramSession";
import TelegramCheckout from "./TelegramCheckout";
import TelegramCheckoutShippingAddress from "./TelegramCheckoutShippingAddress";
import { playError, playPlaceOrderSuccess, playSelection } from "../utils/sounds";
import TelegramAddressCreate from "./TelegramAddressCreate";
import { chooseAddressLocation } from "../testUtils/addressForm";
import TelegramAddressEdit from "./TelegramAddressEdit";
import { TELEGRAM_CHECKOUT_DRAFT_KEY, clearTelegramCheckoutDraft, readTelegramCheckoutDraft, saveTelegramCheckoutDraft } from "../utils/telegramCheckoutDraft";
import { calculateCheckoutPreview, calculateShippingFee, formatDbCart, getRepeatCustomerOffer } from "../utils/checkout";
import { addressLabels } from "../utils/customerAddresses";
vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn() } }));
const { navigationAttempt } = vi.hoisted(() => ({ navigationAttempt: vi.fn() }));
vi.mock("react-router-dom", async importOriginal => {
  const router = await importOriginal();
  return { ...router, useNavigate: () => {
    const navigate = router.useNavigate();
    return (...args) => { navigationAttempt(...args); return navigate(...args); };
  } };
});
const home = { id: 1, label: "Home", recipient_name: "Recipient", phone: "+85512345678", province_code: "01", district_code: "0102", commune_code: "010201", village_code: "01020101", address_detail: "Near school", is_default: true };
const cartItems = [{ id: 9, product: { id: 101, name: "Shoes", selling_price: 99, category: { name: "Shoes" } }, variant: { id: 501, selling_price: 12, color: "Blue", size: "M" }, quantity: 2 }, { id: 10, product: { id: 102, name: "Hat", selling_price: 5 }, quantity: 3 }];
const office = { ...home, id: 2, label: "Office", recipient_name: "Office recipient", is_default: false };
afterEach(() => { cleanup(); clearTelegramCheckoutDraft(); clearTelegramSessionBinding(); localStorage.clear(); sessionStorage.clear(); delete window.Telegram; delete axios.defaults.headers.common.Authorization; vi.clearAllMocks(); });
vi.mock("../utils/sounds", () => ({ playError: vi.fn(), playPlaceOrderSuccess: vi.fn(), playSelection: vi.fn() }));
function setup(load = () => Promise.resolve({ data: { addresses: [home, office] } }), { token = true, mismatch = false, cart = cartItems, customerId = 28, restore, orders = [], loadOrders, profile } = {}) {
  if (token) localStorage.setItem("token", "customer-token");
  window.Telegram = { WebApp: { platform: "ios", initData: "launch", colorScheme: "dark", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  const get = vi.fn(url => {
    if (url === "/me") return Promise.resolve({ data: profile || { id: customerId, email: mismatch ? "other@test.com" : "customer@test.com", role: "customer" } });
    if (url === "/cart") return Promise.resolve({ data: cart });
    if (url === "/orders") return loadOrders ? loadOrders() : Promise.resolve({ data: orders });
    if (url === "/me/addresses") return load();
    throw new Error(`Unexpected GET: ${url}`);
  });
  const post = restore || vi.fn().mockResolvedValue({ data: { restored: !mismatch, user: { id: customerId, role: "customer", email: "customer@test.com" } } });
  const put = vi.fn(), remove = vi.fn(), patch = vi.fn();
  axios.create.mockReturnValue({ get, post, put, delete: remove, patch });
  const view = render(<MemoryRouter initialEntries={["/telegram-app/checkout"]}><Routes>
    <Route path="/telegram-app/checkout" element={<TelegramCheckout />} />
    <Route path="/telegram-app/checkout/shipping-address" element={<TelegramCheckoutShippingAddress />} />
    <Route path="/telegram-app/addresses/new" element={<TelegramAddressCreate />} />
    <Route path="/telegram-app/addresses/:id/edit" element={<TelegramAddressEdit />} />
    <Route path="/telegram-app/payment/:merchantTranId" element={<p>Telegram payment destination</p>} />
    <Route path="/telegram-app/cart" element={<p>Telegram cart destination</p>} />
    <Route path="/telegram-app" element={<p>Mini App destination</p>} />
  </Routes></MemoryRouter>);
  return { get, post, put, remove, patch, unmount: view.unmount };
}
function expectOrderAmount(label, amount) {
  const order = within(screen.getByRole("region", { name: "Your Order" }));
  const name = order.getByText(label, { exact: true });
  const value = name.tagName === "DT" ? name.nextElementSibling : name.parentElement;
  expect(value).toHaveTextContent(amount);
}
it("loads with verified bearer and displays only the selected address summary", async () => {
  const api = setup();
  expect(screen.getByText("Loading shipping addresses...")).toBeInTheDocument();
  const summary = await screen.findByRole("link", { name: /Recipient/ });
  expect(summary).toHaveAttribute("href", "/telegram-app/checkout/shipping-address");
  expect(screen.queryByText("Office")).not.toBeInTheDocument();
  expect(document.querySelectorAll('input[name="shipping-address"]')).toHaveLength(0);
  for (const value of ["Recipient", "+85512345678", "Near school", "Default", addressLabels(home, "EN").join(" · ")]) expect(within(summary).getByText(value)).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Add New Address" })).not.toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith("/me/addresses", expect.objectContaining({ headers: { Authorization: "Bearer customer-token" } }));
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "Branch near market" } });
  expect(screen.getByRole("button", { name: "Place Order" })).toBeEnabled();
  expect(api.get.mock.calls.map(([url]) => url).sort()).toEqual(["/cart", "/me", "/me/addresses", "/orders"]);
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session"]);
  for (const fn of [api.put, api.remove, api.patch]) expect(fn).not.toHaveBeenCalled();
});
it("falls back to the first usable address when the default is unusable", async () => {
  setup(() => Promise.resolve({ data: { addresses: [{ ...home, village_code: "invalid" }, office] } }));
  await screen.findByRole("link", { name: /Office/ });
  expect(screen.queryByText("Home")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "Branch" } });
  expect(screen.getByRole("button", { name: "Place Order" })).toBeEnabled();
});
it.each([{ addresses: [] }, { addresses: [{ ...home, village_code: "invalid" }] }])("no usable address displays only the Add Shipping Address card (%#)", async ({ addresses }) => {
  setup(() => Promise.resolve({ data: { addresses } }));
  const link = await screen.findByRole("link", { name: "+ Add Shipping Address" });
  expect(link).toHaveAttribute("href", "/telegram-app/checkout/shipping-address");
  expect(screen.getByRole("region", { name: "Your Order" })).toBeInTheDocument();
  expectOrderAmount("Shipping", "Select Shipping Address");
  expect(screen.queryByText(langData.EN.telegramCheckoutFreeShipping)).not.toBeInTheDocument();
  expect(screen.queryByText(langData.EN.freeDeliveryTwoPairsShoes)).not.toBeInTheDocument();
  expectOrderAmount("Total", "Calculated at checkout");
  expect(screen.getByRole("button", { name: "Place Order" })).toBeDisabled();
  fireEvent.click(link);
  await screen.findByRole("link", { name: "Create New Shipping Address" });
  expect(screen.queryByRole("button", { name: "Place Order" })).not.toBeInTheDocument();
});
it("preserves choices through the real selector, refetches details and immediately uses selection", async () => {
  let addresses = [home, office];
  const load = vi.fn(() => Promise.resolve({ data: { addresses } }));
  const api = setup(load);
  await screen.findByText("Recipient");
  fireEvent.click(screen.getByRole("radio", { name: "J&T Express" }));
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "Chosen branch" } });
  fireEvent.change(screen.getByLabelText("Delivery Note"), { target: { value: "Call before arriving.\nLeave at reception." } });
  fireEvent.click(screen.getByRole("radio", { name: "ABA" }));
  fireEvent.click(screen.getByRole("link", { name: /Recipient/ }));
  const choice = await screen.findByRole("button", { name: /Office/ });
  addresses = [home, { ...office, address_detail: "Fresh detail from server" }];
  fireEvent.click(choice);
  const summary = await screen.findByRole("link", { name: /Office/ });
  expect(within(summary).getByText("Fresh detail from server")).toBeInTheDocument();
  expect(screen.queryByText("Home")).not.toBeInTheDocument();
  expect(screen.getByRole("radio", { name: "J&T Express" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "ABA" })).toBeChecked();
  expect(screen.getByLabelText("Delivery Location")).toHaveValue("Chosen branch");
  expect(screen.getByLabelText("Delivery Note")).toHaveValue("Call before arriving.\nLeave at reception.");
  expect(readTelegramCheckoutDraft().deliveryNote).toBe("Call before arriving.\nLeave at reception.");
  expect(readTelegramCheckoutDraft().selectedAddressId).toBe(office.id);
  expect(load).toHaveBeenCalledTimes(3);
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session"]);
  for (const fn of [api.put, api.remove, api.patch]) expect(fn).not.toHaveBeenCalled();
});
it("preserves choices through selector and creation, then selects the actual new address", async () => {
  let addresses = [home, office];
  const api = setup(() => Promise.resolve({ data: { addresses } }));
  await screen.findByText("Recipient");
  fireEvent.click(screen.getByRole("radio", { name: "J&T Express" }));
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "Kept branch" } });
  fireEvent.change(screen.getByLabelText("Delivery Note"), { target: { value: "Keep this delivery note" } });
  fireEvent.click(screen.getByRole("radio", { name: "ACLEDA" }));
  fireEvent.click(screen.getByRole("link", { name: /Recipient/ }));
  fireEvent.click(await screen.findByRole("link", { name: "Create New Shipping Address" }));
  await screen.findByRole("button", { name: "Save Address" });
  fireEvent.change(screen.getByLabelText("Recipient Name"), { target: { value: "New recipient" } });
  fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "012345678" } });
  chooseAddressLocation(home);
  api.post.mockImplementation((url, payload) => {
    if (url !== "/me/addresses") throw new Error("Unexpected request");
    addresses = [office, home, { ...payload, id: 44, is_default: false }];
    return Promise.resolve({ status: 201, data: { addresses } });
  });
  fireEvent.click(screen.getByRole("button", { name: "Save Address" }));
  await screen.findByRole("link", { name: /New recipient/ });
  expect(screen.queryByText("Home")).not.toBeInTheDocument();
  expect(screen.getByRole("radio", { name: "J&T Express" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "ACLEDA" })).toBeChecked();
  expect(screen.getByLabelText("Delivery Location")).toHaveValue("Kept branch");
  expect(screen.getByLabelText("Delivery Note")).toHaveValue("Keep this delivery note");
  expect(readTelegramCheckoutDraft().deliveryNote).toBe("Keep this delivery note");
  expect(readTelegramCheckoutDraft().selectedAddressId).toBe(44);
  expect(screen.getByRole("button", { name: "Place Order" })).toBeEnabled();
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session", "/me/addresses"]);
});
it("removes deleted selection and resolves a fresh owned default", async () => {
  sessionStorage.setItem(TELEGRAM_CHECKOUT_DRAFT_KEY, JSON.stringify({ customerId: 28, selectedAddressId: 999, shippingMethod: "J&T Express", deliveryLocation: "Kept", paymentMethod: "ABA" }));
  setup(); await screen.findByRole("link", { name: /Recipient/ });
  expect(readTelegramCheckoutDraft().selectedAddressId).toBeNull();
  expect(screen.getByRole("radio", { name: "J&T Express" })).toBeChecked();
  expect(screen.getByLabelText("Delivery Location")).toHaveValue("Kept");
});

it.each([false, true])("refetches an edited selected address (make default=%s), preserving cart and checkout choices", async makeDefault => {
  let addresses = [home, office];
  const api = setup(() => Promise.resolve({ data: { addresses } }));
  await screen.findByRole("link", { name: /Recipient/ });
  fireEvent.click(screen.getByRole("radio", { name: "J&T Express" }));
  fireEvent.click(screen.getByRole("radio", { name: "ABA" }));
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "Kept branch" } });
  fireEvent.change(screen.getByLabelText("Delivery Note"), { target: { value: "Keep note" } });
  // Select explicitly through the existing selector, then edit that selection.
  fireEvent.click(screen.getByRole("link", { name: /Recipient/ }));
  fireEvent.click(await screen.findByRole("button", { name: /Office/ }));
  fireEvent.click(await screen.findByRole("link", { name: /Office/ }));
  fireEvent.click(await screen.findByRole("link", { name: /Edit Office recipient/ }));
  await screen.findByRole("button", { name: "Save Changes" });
  fireEvent.change(screen.getByLabelText("Address Detail"), { target: { value: "Edited office detail" } });
  if (makeDefault) fireEvent.click(screen.getByRole("checkbox", { name: "Set Default" }));
  api.patch.mockImplementation((url, payload) => {
    expect(url).toBe("/me/addresses/2");
    addresses = [home, { ...office, ...payload }];
    return Promise.resolve({ status: 200, data: { addresses } });
  });
  api.post.mockImplementation((url, payload) => {
    expect(url).toBe("/me/addresses/2/default");
    expect(payload).toEqual({});
    addresses = addresses.map(address => ({ ...address, is_default: address.id === 2 }));
    return Promise.resolve({ status: 200, data: { addresses } });
  });
  fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
  const summary = await screen.findByRole("link", { name: /Office/ });
  expect(within(summary).getByText("Edited office detail")).toBeInTheDocument();
  if (makeDefault) expect(within(summary).getByText("Default")).toBeInTheDocument();
  expect(readTelegramCheckoutDraft()).toMatchObject({ selectedAddressId: 2, shippingMethod: "J&T Express", deliveryLocation: "Kept branch", deliveryNote: "Keep note", paymentMethod: "ABA" });
  expect(screen.getByRole("radio", { name: "J&T Express" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "ABA" })).toBeChecked();
  expect(screen.getByLabelText("Delivery Location")).toHaveValue("Kept branch");
  expect(screen.getByLabelText("Delivery Note")).toHaveValue("Keep note");
  expect(screen.getByRole("region", { name: "Your Order" })).toHaveTextContent("Shoes");
  expect(screen.getByRole("region", { name: "Your Order" })).toHaveTextContent("Hat");
  expect(api.patch).toHaveBeenCalledOnce();
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session", ...(makeDefault ? ["/me/addresses/2/default"] : [])]);
  expect(api.put).not.toHaveBeenCalled(); expect(api.remove).not.toHaveBeenCalled();
});
it("ignores another verified customer's draft even when stored user JSON claims that identity", async () => {
  sessionStorage.setItem(TELEGRAM_CHECKOUT_DRAFT_KEY, JSON.stringify({ customerId: 99, selectedAddressId: office.id, shippingMethod: "J&T Express", deliveryLocation: "Private branch", deliveryNote: "Private note", paymentMethod: "ABA" }));
  localStorage.setItem("user", JSON.stringify({ id: 99, role: "customer" }));
  setup(); await screen.findByRole("link", { name: /Recipient/ });
  expect(screen.queryByText("Office")).not.toBeInTheDocument();
  expect(screen.getByRole("radio", { name: "VET" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "KHQR" })).toBeChecked();
  expect(screen.getByLabelText("Delivery Location")).toHaveValue("");
  expect(screen.getByLabelText("Delivery Note")).toHaveValue("");
});
it("retries failed address load", async () => {
  const load = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ data: { addresses: [home] } });
  setup(load);
  await screen.findByText("Unable to load saved addresses.");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText("Recipient"); expect(load).toHaveBeenCalledTimes(2);
});
it("retries a temporary bootstrap failure without losing the token or customer draft", async () => {
  sessionStorage.setItem(TELEGRAM_CHECKOUT_DRAFT_KEY, JSON.stringify({ customerId: 28, selectedAddressId: office.id, shippingMethod: "J&T Express", deliveryLocation: "Restored branch", paymentMethod: "ABA" }));
  const restore = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ data: { restored: true, user: { id: 28, email: "customer@test.com", role: "customer" } } });
  const { get } = setup(undefined, { restore });
  await screen.findByText("Unable to load saved addresses.");
  expect(localStorage.getItem("token")).toBe("customer-token");
  expect(JSON.parse(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).selectedAddressId).toBe(office.id);
  expect(get).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByRole("link", { name: /Office/ });
  expect(screen.getByLabelText("Delivery Location")).toHaveValue("Restored branch");
  expect(screen.getByRole("radio", { name: "ABA" })).toBeChecked();
  expect(restore.mock.calls.every(([url]) => url === "/telegram-mini-app/restore-session")).toBe(true);
});
it("hides the previous customer's summary when verified identity changes", async () => {
  setup(); await screen.findByRole("link", { name: /Recipient/ });
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "Previous customer branch" } });
  const other = { id: 99, email: "other@test.com", role: "customer" };
  act(() => {
    primeTelegramSessionBinding({ token: "customer-token", initData: "launch", account: other, user: other });
    window.dispatchEvent(new Event("userChanged"));
  });
  expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
  expect(screen.queryByText("Home")).not.toBeInTheDocument();
  expect(readTelegramCheckoutDraft().deliveryLocation).toBe("");
});
it("handles 401 within Mini App", async () => {
  setup(() => Promise.reject({ response: { status: 401 } }));
  await screen.findByText("Please sign in to BBS again.");
  expect(document.querySelector('a[href="/login"]')).toBeNull();
  fireEvent.click(screen.getByRole("link", { name: "Return to Mini App" }));
  expect(screen.getByText("Mini App destination")).toBeInTheDocument();
});
it.each([{ token: false }, { mismatch: true }])("blocks address requests for invalid session %j", async options => {
  const { get } = setup(undefined, options);
  await screen.findByText("Please sign in to BBS again.");
  expect(get.mock.calls.some(([url]) => url === "/me/addresses")).toBe(false);
});
it("rejects session changes before submission", async () => {
  setup(); await screen.findByText("Recipient"); localStorage.setItem("token", "different");
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "Branch near market" } });
  expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
  expect(screen.queryByText("Order Ready for Submission ✅")).not.toBeInTheDocument();
});
it("back navigation stays inside Telegram", async () => {
  setup(); await screen.findByText("Recipient");
  fireEvent.click(screen.getByRole("link", { name: /Back to Cart/ }));
  expect(screen.getByText("Telegram cart destination")).toBeInTheDocument();
});

it("uses VET default, clears location on method change, and keeps shipping selection exclusive", async () => {
  setup(); await screen.findByText("Recipient");
  expect(screen.getByLabelText("Delivery Location")).not.toHaveFocus();
  expect(screen.getByRole("radio", { name: "VET" })).toBeChecked();
  expect(screen.getByRole("button", { name: "Place Order" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "   " } });
  expect(screen.getByRole("button", { name: "Place Order" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "Old branch" } });
  fireEvent.click(screen.getByRole("radio", { name: "J&T Express" }));
  expect(screen.getByLabelText("Delivery Location")).toHaveFocus();
  expect(screen.getByRole("radio", { name: "VET" })).not.toBeChecked();
  expect(screen.getByRole("radio", { name: "VET" }).closest("label")).not.toHaveClass("is-selected");
  expect(screen.getByRole("radio", { name: "J&T Express" }).closest("label")).toHaveClass("is-selected");
  expect(screen.getByRole("radio", { name: "J&T Express" })).toBeChecked();
  expect(screen.getByLabelText("Delivery Location")).toHaveValue("");
  expect(screen.getByRole("button", { name: "Place Order" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "New branch" } });
  expect(screen.getByRole("button", { name: "Place Order" })).toBeEnabled();
  const fee = calculateShippingFee(formatDbCart([{ product: { category: { name: "Shoes" } }, quantity: 2 }]), "Banteay Meanchey");
  expectOrderAmount("Shipping", fee === 0 ? langData.EN.telegramCheckoutFreeShipping : `$${fee.toFixed(2)}`);
  fireEvent.click(screen.getByRole("radio", { name: "VET" }));
  expect(screen.getByLabelText("Delivery Location")).toHaveFocus();
  expect(screen.getByRole("radio", { name: "VET" })).toBeChecked();
  expect(screen.getByRole("button", { name: "Place Order" })).toBeDisabled();
  expect(screen.getByRole("region", { name: "Your Order" })).toBeInTheDocument();
  expect(playSelection).toHaveBeenCalledTimes(2);
});

it.each(["VET", "J&T Express"])("restores %s draft without autofocus or draft changes", async method => {
  sessionStorage.setItem(TELEGRAM_CHECKOUT_DRAFT_KEY, JSON.stringify({
    customerId: 28, selectedAddressId: office.id, shippingMethod: method,
    deliveryLocation: "Saved branch", deliveryNote: "Keep note", paymentMethod: "ABA",
  }));
  setup();
  expect(screen.queryByLabelText("Delivery Location")).not.toBeInTheDocument();
  const field = await screen.findByLabelText("Delivery Location");
  expect(field).not.toHaveFocus();
  expect(field).toHaveValue("Saved branch");
  expect(screen.getByRole("radio", { name: method })).toBeChecked();
  expect(readTelegramCheckoutDraft()).toMatchObject({
    customerId: 28, selectedAddressId: office.id, shippingMethod: method,
    deliveryLocation: "Saved branch", deliveryNote: "Keep note", paymentMethod: "ABA",
  });
});

it.each(["EN", "KH", "CN"])("focuses explicit carrier selection/reselection without extra API calls in %s", async lang => {
  const api = setup();
  await screen.findByText("Recipient");
  changeLanguage(lang);
  const t = langData[lang];
  const field = screen.getByLabelText(t.deliveryLocation);
  const vet = screen.getByRole("radio", { name: t.deliveryCompanyVet });
  const jnt = screen.getByRole("radio", { name: t.deliveryCompanyJnt });
  const calls = [api.get.mock.calls.length, api.post.mock.calls.length];
  expect(field).not.toHaveFocus();
  // Decorative carrier logos must not change radio names in any language.
  expect(vet.closest("label").querySelector("img")).toHaveAttribute("src", "/assets/brands/vet.png");
  expect(jnt.closest("label").querySelector("img")).toHaveAttribute("src", "/assets/brands/jt-express.png");
  for (const radio of [vet, jnt]) {
    expect(radio.closest("label").querySelector("img")).toHaveAttribute("alt", "");
    expect(radio.closest("label").querySelector("img")).toHaveAttribute("aria-hidden", "true");
  }
  const orderBefore = screen.getByRole("region", { name: t.yourOrder }).textContent;
  fireEvent.click(vet);
  expect(field).toHaveFocus();
  expect(field).toHaveAttribute("placeholder", t.enterVetLocation);
  fireEvent.change(field, { target: { value: "Keep branch" } });
  const draftBefore = readTelegramCheckoutDraft();
  field.setSelectionRange(3, 3);
  vet.focus();
  fireEvent.click(vet);
  expect(field).toHaveFocus();
  expect(field).toHaveValue("Keep branch");
  expect(field.selectionStart).toBe(3);
  expect(field.selectionEnd).toBe(3);
  expect(readTelegramCheckoutDraft()).toEqual(draftBefore);
  // Keyboard radio activation reaches the same change handler.
  jnt.focus();
  fireEvent.click(jnt);
  expect(jnt).toBeChecked();
  expect(field).toHaveFocus();
  expect(field).toHaveValue("");
  expect(field).toHaveAttribute("placeholder", t.enterJntLocation);
  expect(readTelegramCheckoutDraft()).toMatchObject({ ...draftBefore, shippingMethod: "J&T Express", deliveryLocation: "" });
  fireEvent.change(field, { target: { value: "J&T branch" } });
  fireEvent.click(jnt);
  expect(field).toHaveValue("J&T branch");
  fireEvent.click(vet);
  expect(vet).toBeChecked();
  expect(field).toHaveFocus();
  expect(field).toHaveValue("");
  expect(field).not.toHaveAttribute("aria-invalid", "true");
  expect(screen.getByRole("region", { name: t.yourOrder }).textContent).toBe(orderBefore);
  expect([api.get.mock.calls.length, api.post.mock.calls.length]).toEqual(calls);
  for (const fn of [api.put, api.remove, api.patch]) expect(fn).not.toHaveBeenCalled();
});
it("preserves Telegram theme updates", async () => {
  setup(); await screen.findByText("Recipient");
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  const app = window.Telegram.WebApp;
  app.colorScheme = "light";
  act(() => app.onEvent.mock.calls.find(([event]) => event === "themeChanged")[1]());
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "light");
});

it("shows the website section order, optional note and current cart before payment without a review step", async () => {
  setup(); await screen.findByText("Recipient");
  const order = screen.getByRole("region", { name: "Your Order" });
  const sequence = [
    screen.getByRole("heading", { name: "Shipping Address" }),
    screen.getByText("Shipping Method", { selector: "legend" }),
    screen.getByLabelText("Delivery Location"),
    screen.getByLabelText("Delivery Note"),
    order,
    screen.getByText("Payment Method", { selector: "legend" }),
    screen.getByText(/Your personal data will be used to process your order/),
    screen.getByRole("button", { name: "Place Order" }),
  ];
  for (let index = 1; index < sequence.length; index++) {
    expect(sequence[index - 1].compareDocumentPosition(sequence[index]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
  expect(screen.getByLabelText("Delivery Note")).toHaveProperty("tagName", "TEXTAREA");
  expect(screen.getByLabelText("Delivery Note")).not.toBeRequired();
  expect(screen.getByRole("button", { name: "Place Order" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Review Order" })).not.toBeInTheDocument();
  expect(screen.queryByText("Order Ready for Submission ✅")).not.toBeInTheDocument();
  const shoes = within(within(order).getByRole("heading", { name: "Shoes" }).closest("article"));
  for (const value of ["Blue", "M", "2", "$12.00", "$24.00"]) expect(shoes.getByText(value)).toBeInTheDocument();
  const hat = within(within(order).getByRole("heading", { name: "Hat" }).closest("article"));
  for (const value of ["3", "$5.00", "$15.00"]) expect(hat.getByText(value)).toBeInTheDocument();
  expect(hat.queryByText("Color")).not.toBeInTheDocument();
  expect(hat.queryByText("Size")).not.toBeInTheDocument();
  expectOrderAmount("Subtotal", "$39.00");
  await waitFor(() => expectOrderAmount(langData.EN.repeatCustomerOffer, "$0.00"));
  expectOrderAmount("Shipping", langData.EN.telegramCheckoutFreeShipping);
  expectOrderAmount("Total", "$39.00");
});
it("uses KHQR default and enables all payment choices with valid current fields without confirmation", async () => {
  const api = setup(); await screen.findByText("Recipient");
  expect(screen.getByRole("radio", { name: "KHQR" })).toBeChecked();
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "Market" } });
  for (const method of ["ABA", "ACLEDA", "KHQR"]) {
    fireEvent.click(screen.getByRole("radio", { name: method }));
    const choices = screen.getAllByRole("radio").filter(input => input.name === "payment-method");
    expect(choices.filter(input => input.checked)).toHaveLength(1);
    expect(screen.getByRole("radio", { name: method })).toBeChecked();
    expect(screen.getByRole("radio", { name: method }).closest("label")).toHaveClass("is-selected");
    expect(screen.queryByText("Order Ready for Submission ✅")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Place Order" })).toBeEnabled();
  }
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "Changed" } });
  expect(screen.getByRole("button", { name: "Place Order" })).toBeEnabled();
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: " " } });
  expect(screen.getByRole("button", { name: "Place Order" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "Current branch" } });
  expect(screen.getByRole("button", { name: "Place Order" })).toBeEnabled();
  expect(screen.queryByText("Order Ready for Submission ✅")).not.toBeInTheDocument();
  expect(api.post.mock.calls.some(([url]) => url === "/checkout")).toBe(false);
});
it("blocks order placement for empty cart", async () => {
  setup(undefined, { cart: [] }); await screen.findByText("Recipient");
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "Market" } });
  expect(screen.getByRole("button", { name: "Place Order" })).toBeDisabled();
  expect(screen.getByText("Your cart is empty.")).toBeInTheDocument();
});
it("includes nonzero existing shipping preview in total", async () => {
  setup(undefined, { cart: [cartItems[1]] }); await screen.findByText("Recipient");
  expectOrderAmount("Subtotal", "$15.00");
  expectOrderAmount("Shipping", "$2.00");
  expectOrderAmount("Total", "$17.00");
  expect(screen.queryByText(langData.EN.telegramCheckoutFreeShipping)).not.toBeInTheDocument();
  expect(screen.queryByText(langData.EN.freeDeliveryTwoPairsShoes)).not.toBeInTheDocument();
});
it.each([0, 1, 2, 3, 4])("matches website discount and total for %i completed orders", async completed => {
  const orders = [
    ...Array.from({ length: completed }, (_, index) => ({ id: index + 1, status: "completed" })),
    { id: 20, status: "pending" }, { id: 21, status: "cancelled" }, { id: 22, status: "Completed" },
  ];
  const api = setup(undefined, { orders, cart: [cartItems[1]] });
  await screen.findByText("Recipient");
  const { repeatOfferAmount, grandTotal } = calculateCheckoutPreview(15, getRepeatCustomerOffer(completed + 1), 2);
  await waitFor(() => expectOrderAmount(langData.EN.repeatCustomerOffer, repeatOfferAmount > 0 ? `-$${repeatOfferAmount.toFixed(2)}` : "$0.00"));
  expectOrderAmount("Subtotal", "$15.00");
  expectOrderAmount("Shipping", "$2.00");
  expectOrderAmount("Total", `$${grandTotal.toFixed(2)}`);
  expect(api.get).toHaveBeenCalledWith("/orders", expect.objectContaining({ headers: { Authorization: "Bearer customer-token" } }));
  expect(api.get.mock.calls.filter(([url]) => url === "/orders")).toHaveLength(1);
  expect(api.get.mock.calls.some(([url]) => /products|catalog/.test(url))).toBe(false);
});
it("caps the website repeat-customer discount at subtotal without discounting shipping", async () => {
  setup(undefined, { cart: [{ ...cartItems[1], quantity: 1 }], orders: Array.from({ length: 4 }, () => ({ status: "completed" })) });
  await screen.findByText("Recipient");
  const { repeatOfferAmount, grandTotal } = calculateCheckoutPreview(5, getRepeatCustomerOffer(5), 2);
  await waitFor(() => expectOrderAmount(langData.EN.repeatCustomerOffer, `-$${repeatOfferAmount.toFixed(2)}`));
  expectOrderAmount("Subtotal", "$5.00");
  expectOrderAmount("Shipping", "$2.00");
  expectOrderAmount("Total", `$${grandTotal.toFixed(2)}`);
  expect(grandTotal).toBe(2);
});
it("keeps checkout usable while the discount preview loads", async () => {
  let resolveOrders;
  setup(undefined, { loadOrders: () => new Promise(resolve => { resolveOrders = resolve; }) });
  await screen.findByText("Recipient");
  expectOrderAmount(langData.EN.repeatCustomerOffer, "Calculated at checkout");
  expectOrderAmount("Total", "$39.00");
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "Market" } });
  expect(screen.getByRole("button", { name: "Place Order" })).toBeEnabled();
  await act(async () => resolveOrders({ data: [{ status: "completed" }] }));
  expectOrderAmount(langData.EN.repeatCustomerOffer, "-$2.00");
  expectOrderAmount("Total", "$37.00");
});
it.each([
  ["offline", () => Promise.reject(new Error("offline"))],
  ["malformed history", () => Promise.resolve({ data: { orders: [] } })],
  ["missing history", () => Promise.resolve({ data: null })],
  ["invalid order entry", () => Promise.resolve({ data: [null] })],
])("retains an unknown discount and valid checkout after %s", async (_, loadOrders) => {
  setup(undefined, { loadOrders });
  await screen.findByText("Recipient");
  expectOrderAmount(langData.EN.repeatCustomerOffer, "Calculated at checkout");
  expectOrderAmount("Subtotal", "$39.00");
  expectOrderAmount("Total", "$39.00");
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "Market" } });
  expect(screen.getByRole("button", { name: "Place Order" })).toBeEnabled();
  expect(screen.queryByText("Unable to load saved addresses.")).not.toBeInTheDocument();
});
it.each([
  { id: 28, role: "staff", email: "customer@test.com" },
  { id: 99, role: "customer", email: "customer@test.com" },
])("does not apply a discount from a profile outside the bound customer %j", async profile => {
  setup(undefined, { profile, orders: [{ status: "completed" }] });
  await screen.findByText("Recipient");
  expectOrderAmount(langData.EN.repeatCustomerOffer, "Calculated at checkout");
  expectOrderAmount("Total", "$39.00");
});
it.each([401, 403])("handles discount lookup authorization failure %i inside the Mini App", async status => {
  const api = setup(undefined, { loadOrders: () => Promise.reject({ response: { status } }) });
  await screen.findByText("Please sign in to BBS again.");
  expect(screen.queryByRole("region", { name: "Your Order" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Place Order" })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Return to Mini App" })).toHaveAttribute("href", "/telegram-app");
  expect(api.post.mock.calls.some(([url]) => url === "/checkout")).toBe(false);
});
it("ignores a late discount response after the verified customer changes", async () => {
  let resolveOrders;
  setup(undefined, { loadOrders: () => new Promise(resolve => { resolveOrders = resolve; }) });
  await screen.findByText("Recipient");
  const other = { id: 99, email: "other@test.com", role: "customer" };
  act(() => {
    primeTelegramSessionBinding({ token: "customer-token", initData: "launch", account: other, user: other });
    saveTelegramCheckoutDraft({ deliveryNote: "Other customer's note" });
    window.dispatchEvent(new Event("userChanged"));
  });
  await act(async () => resolveOrders({ data: Array.from({ length: 4 }, () => ({ status: "completed" })) }));
  expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Your Order" })).not.toBeInTheDocument();
  expect(readTelegramCheckoutDraft().deliveryNote).toBe("Other customer's note");
});

async function prepareForSubmission(options) {
  const api = setup(undefined, options);
  await screen.findByText("Recipient");
  expect(screen.getByRole("button", { name: "Place Order" })).toBeDisabled();
  fireEvent.click(screen.getByRole("radio", { name: "ABA" }));
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "  Market branch  " } });
  expect(screen.getByRole("button", { name: "Place Order" })).toBeEnabled();
  return api;
}
const created = { order: { id: 77 }, payment_transaction: { merchant_tran_id: "merchant-77" }, payment_gateway: { provider: "aba_payway", mode: "generate_qr", qr_string: "private-qr" }, payment_simulator: null };
function checkoutResponse(api, respond) {
  api.post.mockImplementation((url) => url === "/checkout" ? respond() : Promise.resolve({ data: { restored: true, user: { id: 28, role: "customer", email: "customer@test.com" } } }));
}
it("submits mapped payload once, preserves committed references and clears once", async () => {
  const api = await prepareForSubmission();
  const deliveryNote = "  Call before arriving.\nLeave at reception.  ";
  fireEvent.change(screen.getByLabelText("Delivery Note"), { target: { value: deliveryNote } });
  localStorage.setItem("user", JSON.stringify({ email: "untrusted@test.com" }));
  localStorage.setItem("checkoutDraft", "unrelated");
  let resolve;
  checkoutResponse(api, () => new Promise(done => { resolve = done; }));
  const place = screen.getByRole("button", { name: "Place Order" });
  fireEvent.click(place); fireEvent.click(place);
  expect(screen.getByRole("button", { name: "Placing Order..." })).toBeDisabled();
  expect(screen.getByLabelText("Delivery Location")).toBeDisabled();
  expect(screen.getByLabelText("Delivery Note")).toBeDisabled();
  await waitFor(() => expect(api.post.mock.calls.filter(([url]) => url === "/checkout")).toHaveLength(1));
  const [, payload, config] = api.post.mock.calls.find(([url]) => url === "/checkout");
  expect(payload).toEqual({
    customer_name: "Recipient", customer_phone: "012345678", customer_email: "customer@test.com",
    telegram_number: "", address_detail: "Near school",
    province: addressLabels(home, "EN")[0], district_khan: addressLabels(home, "EN")[1],
    commune_sangkat: addressLabels(home, "EN")[2], village: addressLabels(home, "EN")[3],
    shipping_method: "VET", delivery_location: "Market branch", payment_method: "ABA", locale: "EN", delivery_note: deliveryNote,
    cart: [{ id: 101, product_variant_id: 501, quantity: 2, options: { color: "Blue", size: "M" } }, { id: 102, product_variant_id: null, quantity: 3, options: { color: "", size: "" } }],
  });
  expect(config).toEqual({ headers: { Authorization: "Bearer customer-token" } });
  await act(async () => resolve({ status: 201, data: created }));
  expect(playPlaceOrderSuccess).toHaveBeenCalledTimes(1);
  expect(playError).not.toHaveBeenCalled();
  expect(screen.getByText("Telegram payment destination")).toBeInTheDocument();
  expect(screen.queryByText("Order Created")).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Continue to Payment" })).not.toBeInTheDocument();
  expect(navigationAttempt).toHaveBeenCalledExactlyOnceWith("/telegram-app/payment/merchant-77", { replace: true });
  expect(screen.queryByText("private-qr")).not.toBeInTheDocument();
  expect(api.remove).toHaveBeenCalledExactlyOnceWith("/cart", config);
  expect(screen.queryByRole("button", { name: "Place Order" })).not.toBeInTheDocument();
  expect(localStorage.getItem("checkoutDraft")).toBe("unrelated");
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session", "/checkout"]);
  expect(api.get.mock.calls.every(([url]) => ["/me", "/cart", "/me/addresses", "/orders"].includes(url))).toBe(true);
  expect(document.querySelector('a[href^="/aba-payment"]')).toBeNull();
});
it("cleanup failure preserves committed order without resubmitting", async () => {
  const api = await prepareForSubmission();
  checkoutResponse(api, () => Promise.resolve({ status: 201, data: created }));
  api.remove.mockRejectedValue(new Error("offline"));
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
  await screen.findByText(/Your order is saved, but the cart could not be cleared/);
  expect(screen.getByText("Order ID: 77")).toBeInTheDocument();
  expect(api.post.mock.calls.filter(([url]) => url === "/checkout")).toHaveLength(1);
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
});
it.each([401, 403])("a late preview authorization failure %i preserves commit protection", async status => {
  let rejectOrders;
  const api = await prepareForSubmission({ loadOrders: () => new Promise((_, reject) => { rejectOrders = reject; }) });
  let finishCleanup;
  api.remove.mockImplementation(() => new Promise(resolve => { finishCleanup = resolve; }));
  checkoutResponse(api, () => Promise.resolve({ status: 201, data: created }));
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
  await screen.findByText("Placing Order...");
  await waitFor(() => expect(api.remove).toHaveBeenCalledTimes(1));
  await act(async () => rejectOrders({ response: { status } }));
  await act(async () => finishCleanup());
  if (status === 401) {
    expect(screen.getByText("Order Created")).toBeInTheDocument();
    expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
    expect(screen.queryByText("Order ID: 77")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Continue to Payment" })).not.toBeInTheDocument();
    expect(localStorage.getItem("token")).toBeNull();
    expect(getTelegramSessionUser()).toBeNull();
  } else {
    expect(screen.getByText("Telegram payment destination")).toBeInTheDocument();
    expect(screen.queryByText("Please sign in to BBS again.")).not.toBeInTheDocument();
    expect(localStorage.getItem("token")).toBe("customer-token");
  }
  expect(screen.queryByRole("button", { name: "Place Order" })).not.toBeInTheDocument();
  expect(api.post.mock.calls.filter(([url]) => url === "/checkout")).toHaveLength(1);
  expect(api.remove).toHaveBeenCalledTimes(1);
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
});
it("does not change the preview after submission starts while its lookup is pending", async () => {
  let resolveOrders, resolveCheckout;
  const api = await prepareForSubmission({ loadOrders: () => new Promise(resolve => { resolveOrders = resolve; }) });
  checkoutResponse(api, () => new Promise(resolve => { resolveCheckout = resolve; }));
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
  await waitFor(() => expect(api.post.mock.calls.filter(([url]) => url === "/checkout")).toHaveLength(1));
  await act(async () => resolveOrders({ data: [{ status: "completed" }] }));
  expect(screen.getByRole("button", { name: "Placing Order..." })).toBeDisabled();
  expectOrderAmount(langData.EN.repeatCustomerOffer, "Calculated at checkout");
  expectOrderAmount("Total", "$39.00");
  await act(async () => resolveCheckout({ status: 201, data: created }));
  expect(screen.getByText("Telegram payment destination")).toBeInTheDocument();
  expect(api.post.mock.calls.filter(([url]) => url === "/checkout")).toHaveLength(1);
  expect(api.remove).toHaveBeenCalledTimes(1);
});
it("recognizes committed QR failure and clears cart without payment retry", async () => {
  const api = await prepareForSubmission();
  fireEvent.change(screen.getByLabelText("Delivery Note"), { target: { value: "Clear only after saved order" } });
  checkoutResponse(api, () => Promise.reject({ response: { status: 422, data: { ...created, error_code: "payway_qr_failed" } } }));
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
  await screen.findByText("Order Created — Payment Setup Needs Recovery");
  expect(playError).toHaveBeenCalledTimes(1);
  expect(playPlaceOrderSuccess).not.toHaveBeenCalled();
  expect(screen.getByText("Order ID: 77")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Resume Payment" })).toHaveAttribute("href", "/telegram-app/payment/merchant-77");
  expect(screen.getByRole("link", { name: "View Order Detail" })).toHaveAttribute("href", "/telegram-app/orders/77");
  expect(navigationAttempt).not.toHaveBeenCalled();
  expect(api.remove).toHaveBeenCalledTimes(1);
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
  expect(api.post.mock.calls.filter(([url]) => url !== "/telegram-mini-app/restore-session").map(([url]) => url)).toEqual(["/checkout"]);
  expect(screen.queryByRole("button", { name: "Place Order" })).not.toBeInTheDocument();
});
it("allows corrections only for explicit field validation errors", async () => {
  const api = await prepareForSubmission();
  fireEvent.change(screen.getByLabelText("Delivery Note"), { target: { value: "Retain note after validation" } });
  checkoutResponse(api, () => Promise.reject({ response: { status: 422, data: { errors: { delivery_location: ["private detail"] } } } }));
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
  await screen.findByText("Please check your checkout details and try again.");
  expect(playError).toHaveBeenCalledTimes(1);
  expect(playPlaceOrderSuccess).not.toHaveBeenCalled();
  expect(api.remove).not.toHaveBeenCalled();
  expect(screen.queryByText("private detail")).not.toBeInTheDocument();
  expect(readTelegramCheckoutDraft().deliveryLocation).toBe("  Market branch  ");
  expect(readTelegramCheckoutDraft().deliveryNote).toBe("Retain note after validation");
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "Updated branch" } });
  expect(screen.getByRole("button", { name: "Place Order" })).toBeEnabled();
});
it.each([new Error("timeout"), ...[403, 404, 500, 503].map(status => ({ response: { status } })), { response: { status: 422, data: { error: "unknown exception" } } }])("locks uncertain results without clearing or retrying %j", async failure => {
  const api = await prepareForSubmission();
  fireEvent.change(screen.getByLabelText("Delivery Note"), { target: { value: "Retain note after uncertainty" } });
  checkoutResponse(api, () => Promise.reject(failure));
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
  await screen.findByText("We could not confirm whether the order was created. Please do not submit again yet.");
  expect(api.remove).not.toHaveBeenCalled();
  expect(api.post.mock.calls.filter(([url]) => url === "/checkout")).toHaveLength(1);
  expect(readTelegramCheckoutDraft().deliveryLocation).toBe("  Market branch  ");
  expect(readTelegramCheckoutDraft().deliveryNote).toBe("Retain note after uncertainty");
  expect(localStorage.getItem("token")).toBe("customer-token");
  expect(getTelegramSessionUser()).toEqual(checkoutCustomer);
  expect(screen.queryByRole("button", { name: "Place Order" })).not.toBeInTheDocument();
});
it("failed revalidation blocks checkout", async () => {
  const api = await prepareForSubmission();
  localStorage.removeItem("token");
  api.post.mockRejectedValue({ response: { status: 401 } });
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
  await screen.findByText("Please sign in to BBS again.");
  expect(api.post.mock.calls.some(([url]) => url === "/checkout")).toBe(false);
  expect(api.remove).not.toHaveBeenCalled();
});
it("does not submit an old checkout after the verified customer changes", async () => {
  const api = await prepareForSubmission();
  const other = { id: 99, email: "other@test.com", role: "customer" };
  primeTelegramSessionBinding({ token: "customer-token", initData: "launch", account: other, user: other });
  saveTelegramCheckoutDraft({ deliveryLocation: "Other customer's branch" });
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
  await screen.findByText("Please sign in to BBS again.");
  expect(api.post.mock.calls.some(([url]) => url === "/checkout")).toBe(false);
  expect(readTelegramCheckoutDraft().deliveryLocation).toBe("Other customer's branch");
});
it("a late committed response cannot clear another customer's draft or cart", async () => {
  const api = await prepareForSubmission();
  let resolve;
  checkoutResponse(api, () => new Promise(done => { resolve = done; }));
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
  await waitFor(() => expect(api.post.mock.calls.some(([url]) => url === "/checkout")).toBe(true));
  const other = { id: 99, email: "other@test.com", role: "customer" };
  primeTelegramSessionBinding({ token: "customer-token", initData: "launch", account: other, user: other });
  saveTelegramCheckoutDraft({ deliveryLocation: "Other customer's branch" });
  await act(async () => resolve({ status: 201, data: created }));
  expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
  expect(readTelegramCheckoutDraft().deliveryLocation).toBe("Other customer's branch");
  expect(api.remove).not.toHaveBeenCalled();
});

it("confirmed ABA creation navigates directly with replace only after cleanup", async () => {
  const api = await prepareForSubmission();
  let finishCleanup;
  api.remove.mockImplementation(() => new Promise(resolve => { finishCleanup = resolve; }));
  checkoutResponse(api, () => Promise.resolve({ status: 201, data: created }));
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
  await waitFor(() => expect(api.remove).toHaveBeenCalledTimes(1));
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
  expect(screen.getByText("Placing Order...")).toBeInTheDocument();
  expect(screen.queryByText("Order Created")).not.toBeInTheDocument();
  expect(navigationAttempt).not.toHaveBeenCalled();
  await act(async () => finishCleanup());
  expect(screen.getByText("Telegram payment destination")).toBeInTheDocument();
  expect(navigationAttempt).toHaveBeenCalledExactlyOnceWith("/telegram-app/payment/merchant-77", { replace: true });
  expect(api.post.mock.calls.find(([url]) => url === "/checkout")[1].delivery_note).toBe("");
  expect(api.post.mock.calls.filter(([url]) => url === "/checkout")).toHaveLength(1);
});

it.each(["ABA", "ACLEDA", "KHQR"].flatMap(payment => ["VET", "J&T Express"].map(shipping => ({ payment, shipping }))))("keeps canonical $payment/$shipping checkout payload and drafts while translating live", async ({ payment, shipping }) => {
  const api = await prepareForSubmission();
  fireEvent.click(screen.getByRole("radio", { name: shipping }));
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "Customer branch" } });
  fireEvent.change(screen.getByLabelText("Delivery Note"), { target: { value: "Customer note" } });
  fireEvent.click(screen.getByRole("radio", { name: payment }));
  const draft = readTelegramCheckoutDraft();
  const main = screen.getByRole("main");
  const counts = [api.get.mock.calls.length, api.post.mock.calls.length];
  for (const code of ["EN", "KH", "CN"]) {
    changeLanguage(code); const t = langData[code];
    for (const key of ["checkout", "shippingAddress", "yourOrder"]) expect(screen.getByRole("heading", { name: t[key] })).toBeInTheDocument();
    for (const key of ["subtotal", "repeatCustomerOffer", "shipping", "total"]) expect(screen.getByText(t[key])).toBeInTheDocument();
    expect(screen.queryByText(t.checkoutPreviewNotice)).not.toBeInTheDocument();
    expect(screen.getByLabelText(t.deliveryLocation)).toHaveValue("Customer branch");
    expect(screen.getByLabelText(t.deliveryNote)).toHaveValue("Customer note");
    expect(screen.getByRole("radio", { name: shipping === "VET" ? t.deliveryCompanyVet : t.deliveryCompanyJnt })).toBeChecked();
    expect(screen.getByRole("radio", { name: payment })).toBeChecked();
    expect(screen.getByText("Shoes")).toBeInTheDocument();
    expect(screen.getByText("Blue")).toBeInTheDocument();
    expect(screen.getByText("M")).toBeInTheDocument();
    expect(screen.getByText(addressLabels(home, code).join(" · "))).toBeInTheDocument();
    expect(readTelegramCheckoutDraft()).toEqual(draft);
    expect(screen.getByRole("main")).toBe(main); expect(main).toHaveAttribute("data-telegram-theme", "dark");
  }
  expect([api.get.mock.calls.length, api.post.mock.calls.length]).toEqual(counts);
  checkoutResponse(api, () => Promise.resolve({ status: 201, data: created }));
  fireEvent.click(screen.getByRole("button", { name: langData.CN.placeOrder }));
  await screen.findByText(payment === "ABA" ? "Telegram payment destination" : langData.CN.orderCreated);
  expect(api.post).toHaveBeenCalledWith("/checkout", {
    customer_name: home.recipient_name, customer_phone: "012345678", customer_email: "customer@test.com",
    telegram_number: "", address_detail: home.address_detail,
    province: addressLabels(home, "CN")[0], district_khan: addressLabels(home, "CN")[1], commune_sangkat: addressLabels(home, "CN")[2], village: addressLabels(home, "CN")[3],
    shipping_method: shipping, payment_method: payment, delivery_location: "Customer branch", delivery_note: "Customer note", locale: "CN",
    cart: [{ id: 101, product_variant_id: 501, quantity: 2, options: { color: "Blue", size: "M" } }, { id: 102, product_variant_id: null, quantity: 3, options: { color: "", size: "" } }],
  }, expect.any(Object));
  changeLanguage("KH");
  expect(screen.getByText(payment === "ABA" ? "Telegram payment destination" : langData.KH.orderCreated)).toBeInTheDocument();
  expect(api.post.mock.calls.filter(([url]) => url === "/checkout")).toHaveLength(1);
});

it.each(["uncertain", "qr-failed"])("translates %s outcome without releasing submission guard", async outcome => {
  const api = await prepareForSubmission();
  checkoutResponse(api, () => Promise.reject(outcome === "uncertain" ? new Error("timeout") : { response: { status: 422, data: { ...created, error_code: "payway_qr_failed" } } }));
  fireEvent.click(screen.getByRole("button", { name: langData.EN.placeOrder }));
  const key = outcome === "uncertain" ? "orderResultUncertain" : "orderQrFailed";
  await screen.findByText(langData.EN[key]);
  for (const code of ["KH", "CN"]) {
    changeLanguage(code); expect(screen.getByText(langData[code][key])).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: langData[code].placeOrder })).not.toBeInTheDocument();
  }
  expect(api.post.mock.calls.filter(([url]) => url === "/checkout")).toHaveLength(1);
});

it("keeps submission locked and draft fields intact when language changes during POST", async () => {
  const api = await prepareForSubmission();
  let resolve;
  checkoutResponse(api, () => new Promise(done => { resolve = done; }));
  const draft = readTelegramCheckoutDraft();
  fireEvent.click(screen.getByRole("button", { name: langData.EN.placeOrder }));
  await waitFor(() => expect(api.post.mock.calls.filter(([url]) => url === "/checkout")).toHaveLength(1));
  for (const code of ["KH", "CN"]) {
    changeLanguage(code); const t = langData[code];
    const button = screen.getByRole("button", { name: t.placingOrder });
    expect(button).toBeDisabled(); fireEvent.click(button);
    expect(screen.getByLabelText(t.deliveryLocation)).toBeDisabled();
    expect(readTelegramCheckoutDraft()).toEqual(draft);
  }
  await act(async () => resolve({ status: 201, data: created }));
  await screen.findByText("Telegram payment destination");
  expect(api.post.mock.calls.filter(([url]) => url === "/checkout")).toHaveLength(1);
});

it.each(["EN", "KH", "CN"])("submits the current shared locale %s without reading raw storage or resetting checkout", async locale => {
  const api = await prepareForSubmission();
  const draft = readTelegramCheckoutDraft();
  const counts = [api.get.mock.calls.length, api.post.mock.calls.length];
  changeLanguage(locale);
  // The request must use the shared language, not arbitrary storage text.
  localStorage.setItem("lang", "unsupported-locale");
  expect(readTelegramCheckoutDraft()).toEqual(draft);
  expect([api.get.mock.calls.length, api.post.mock.calls.length]).toEqual(counts);
  checkoutResponse(api, () => Promise.resolve({ status: 201, data: created }));
  fireEvent.click(screen.getByRole("button", { name: langData[locale].placeOrder }));
  await screen.findByText("Telegram payment destination");
  const requests = api.post.mock.calls.filter(([url]) => url === "/checkout");
  expect(requests).toHaveLength(1);
  expect(requests[0][1]).toEqual({
    customer_name: "Recipient", customer_phone: "012345678", customer_email: "customer@test.com",
    telegram_number: "", address_detail: "Near school",
    province: addressLabels(home, locale)[0], district_khan: addressLabels(home, locale)[1],
    commune_sangkat: addressLabels(home, locale)[2], village: addressLabels(home, locale)[3],
    shipping_method: "VET", delivery_location: "Market branch", payment_method: "ABA", locale, delivery_note: "",
    cart: [{ id: 101, product_variant_id: 501, quantity: 2, options: { color: "Blue", size: "M" } }, { id: 102, product_variant_id: null, quantity: 3, options: { color: "", size: "" } }],
  });
});

it.each([
  ["EN", ["Phnom Penh Capital", "Saensokh Khan", "Krang Thnong Sangkat", "Prey Khla"]],
  ["KH", ["រាជធានីភ្នំពេញ", "ខណ្ឌសែនសុខ", "សង្កាត់ក្រាំងធ្នង់", "ព្រៃខ្លា"]],
  ["CN", ["金边", "Saensokh Khan", "Krang Thnong Sangkat", "Prey Khla"]],
])("saves the selected hierarchy in %s while preserving address codes and checkout choices", async (locale, labels) => {
  const address = Object.freeze({ ...home, province_code: "12", district_code: "1208", commune_code: "120807", village_code: "12080705" });
  const api = setup(() => Promise.resolve({ data: { addresses: [address] } }));
  await screen.findByText("Recipient");
  fireEvent.click(screen.getByRole("radio", { name: "ABA" }));
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "Market branch" } });
  fireEvent.change(screen.getByLabelText("Delivery Note"), { target: { value: "Call first" } });
  const draft = readTelegramCheckoutDraft();
  const counts = [api.get.mock.calls.length, api.post.mock.calls.length];
  changeLanguage("KH");
  changeLanguage(locale);
  expect(readTelegramCheckoutDraft()).toEqual(draft);
  expect([api.get.mock.calls.length, api.post.mock.calls.length]).toEqual(counts);
  checkoutResponse(api, () => Promise.resolve({ status: 201, data: created }));
  fireEvent.click(screen.getByRole("button", { name: langData[locale].placeOrder }));
  await screen.findByText("Telegram payment destination");
  const requests = api.post.mock.calls.filter(([url]) => url === "/checkout");
  expect(requests).toHaveLength(1);
  expect(requests[0][1]).toMatchObject({
    locale, province: labels[0], district_khan: labels[1], commune_sangkat: labels[2], village: labels[3],
    shipping_method: "VET", delivery_location: "Market branch", delivery_note: "Call first", payment_method: "ABA",
  });
  expect(address).toEqual({ ...home, province_code: "12", district_code: "1208", commune_code: "120807", village_code: "12080705" });
  expect(api.put).not.toHaveBeenCalled();
  expect(api.patch).not.toHaveBeenCalled();
});

it("falls back to EN for both locale and address labels if the shared language is unsupported", async () => {
  const hook = vi.spyOn(telegramLanguage, "useTelegramLanguage").mockReturnValue({ lang: "unsupported-locale", t: langData.EN });
  try {
    const api = await prepareForSubmission();
    checkoutResponse(api, () => Promise.resolve({ status: 201, data: created }));
    fireEvent.click(screen.getByRole("button", { name: langData.EN.placeOrder }));
    await screen.findByText("Telegram payment destination");
    expect(api.post.mock.calls.find(([url]) => url === "/checkout")[1]).toMatchObject({
      locale: "EN",
      province: addressLabels(home, "EN")[0], district_khan: addressLabels(home, "EN")[1],
      commune_sangkat: addressLabels(home, "EN")[2], village: addressLabels(home, "EN")[3],
    });
  } finally {
    hook.mockRestore();
  }
});

const expirationDraft = { customerId: 28, selectedAddressId: 2, shippingMethod: "J&T Express", deliveryLocation: "Saved branch", deliveryNote: "Private saved note", paymentMethod: "ABA" };
const checkoutCustomer = { id: 28, role: "customer", email: "customer@test.com" };

it.each(["/me/addresses", "/cart", "/me", "/orders"])("invalidates a matching checkout session after protected GET %s returns 401 while preserving its draft", async endpoint => {
  sessionStorage.setItem(TELEGRAM_CHECKOUT_DRAFT_KEY, JSON.stringify(expirationDraft));
  localStorage.setItem("lang", "KH");
  localStorage.setItem("bbs.theme", "dark");
  const api = setup();
  const original = api.get.getMockImplementation();
  api.get.mockImplementation((url, config) => url === endpoint ? Promise.reject({ response: { status: 401 } }) : original(url, config));
  await screen.findByText("Please sign in to BBS again.");
  expect(api.get).toHaveBeenCalledWith(endpoint, expect.objectContaining({ headers: { Authorization: "Bearer customer-token" } }));
  expect(localStorage.getItem("token")).toBeNull();
  expect(localStorage.getItem("user")).toBeNull();
  expect(axios.defaults.headers.common.Authorization).toBeUndefined();
  expect(getTelegramSessionUser()).toBeNull();
  expect(readTelegramCheckoutDraft()).toBeNull();
  expect(JSON.parse(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY))).toEqual(expirationDraft);
  expect(localStorage.getItem("lang")).toBe("KH");
  expect(localStorage.getItem("bbs.theme")).toBe("dark");
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  expect(screen.queryByText("Office recipient")).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Your Order" })).not.toBeInTheDocument();
  expect(api.remove).not.toHaveBeenCalled();
  expect(api.post.mock.calls.some(([url]) => url === "/checkout" || url === "/logout")).toBe(false);
  localStorage.setItem("token", "renewed-token");
  primeTelegramSessionBinding({ token: "renewed-token", initData: "launch", account: checkoutCustomer, user: checkoutCustomer });
  expect(readTelegramCheckoutDraft()).toEqual(expirationDraft);
});

it.each([undefined, 403, 404, 500, 502, 503])("retains checkout auth and draft for address load failure %s", async status => {
  sessionStorage.setItem(TELEGRAM_CHECKOUT_DRAFT_KEY, JSON.stringify(expirationDraft));
  const api = setup(() => Promise.reject(status ? { response: { status } } : new Error("offline")));
  await screen.findByText(status === 403 ? "Please sign in to BBS again." : "Unable to load saved addresses.");
  expect(localStorage.getItem("token")).toBe("customer-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(checkoutCustomer);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer customer-token");
  expect(getTelegramSessionUser()).toEqual(checkoutCustomer);
  expect(readTelegramCheckoutDraft()).toEqual(expirationDraft);
  expect(api.remove).not.toHaveBeenCalled();
});

it.each(["/me/addresses", "/cart", "/me", "/orders"])("does not clear a newer session when old checkout GET %s returns 401", async endpoint => {
  let reject;
  const api = setup();
  const original = api.get.getMockImplementation();
  api.get.mockImplementation((url, config) => url === endpoint ? new Promise((_, fail) => { reject = fail; }) : original(url, config));
  await waitFor(() => expect(api.get).toHaveBeenCalledWith(endpoint, expect.objectContaining({ headers: { Authorization: "Bearer customer-token" } })));
  const newer = { id: 99, role: "customer", email: "newer@test.com" };
  localStorage.setItem("token", "newer-token");
  localStorage.setItem("user", JSON.stringify(newer));
  axios.defaults.headers.common.Authorization = "Bearer newer-token";
  primeTelegramSessionBinding({ token: "newer-token", initData: "launch", account: newer, user: newer });
  const draft = saveTelegramCheckoutDraft({ deliveryNote: "Newer customer's note" });
  act(() => window.dispatchEvent(new Event("userChanged")));
  await act(async () => reject({ response: { status: 401 } }));
  expect(localStorage.getItem("token")).toBe("newer-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(newer);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer newer-token");
  expect(getTelegramSessionUser()).toEqual(newer);
  expect(readTelegramCheckoutDraft()).toEqual(draft);
  expect(api.remove).not.toHaveBeenCalled();
});

it("handles a later parallel 401 even when the first checkout read already failed", async () => {
  let rejectCart;
  const api = setup(() => Promise.reject({ response: { status: 503 } }));
  const original = api.get.getMockImplementation();
  api.get.mockImplementation((url, config) => url === "/cart" ? new Promise((_, reject) => { rejectCart = reject; }) : original(url, config));
  await screen.findByText("Unable to load saved addresses.");
  expect(localStorage.getItem("token")).toBe("customer-token");
  await act(async () => rejectCart({ response: { status: 401 } }));
  expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
  expect(localStorage.getItem("token")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(api.remove).not.toHaveBeenCalled();
});

it.each(["profile", "checkout"])("invalidates a matching 401 from submission %s without deleting the cart or draft", async stage => {
  const api = await prepareForSubmission();
  const draft = readTelegramCheckoutDraft();
  if (stage === "profile") api.get.mockRejectedValueOnce({ response: { status: 401 } });
  else checkoutResponse(api, () => Promise.reject({ response: { status: 401 } }));
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
  await screen.findByText("Please sign in to BBS again.");
  expect(localStorage.getItem("token")).toBeNull();
  expect(localStorage.getItem("user")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(axios.defaults.headers.common.Authorization).toBeUndefined();
  expect(JSON.parse(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY))).toEqual(draft);
  expect(api.remove).not.toHaveBeenCalled();
  expect(api.post.mock.calls.filter(([url]) => url === "/checkout")).toHaveLength(stage === "checkout" ? 1 : 0);
});

it("invalidates a cart-cleanup 401 while keeping the committed order guard and generic saved notice", async () => {
  const api = await prepareForSubmission();
  checkoutResponse(api, () => Promise.resolve({ status: 201, data: created }));
  api.remove.mockRejectedValue({ response: { status: 401 } });
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
  await screen.findByText("Please sign in to BBS again.");
  expect(screen.getByText("Order Created")).toBeInTheDocument();
  expect(screen.queryByText("Order ID: 77")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Place Order" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Continue to Payment" })).not.toBeInTheDocument();
  expect(localStorage.getItem("token")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(api.post.mock.calls.filter(([url]) => url === "/checkout")).toHaveLength(1);
  // This is the existing post-commit cleanup request; the 401 triggers no new delete.
  expect(api.remove).toHaveBeenCalledExactlyOnceWith("/cart", { headers: { Authorization: "Bearer customer-token" } });
});

it.each(["profile", "checkout"])("keeps a newer verified session when an old submission %s request returns 401", async stage => {
  let reject;
  const api = await prepareForSubmission();
  if (stage === "profile") api.get.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
  else checkoutResponse(api, () => new Promise((_, fail) => { reject = fail; }));
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
  await waitFor(() => expect(reject).toEqual(expect.any(Function)));
  const newer = { id: 99, role: "customer", email: "newer@test.com" };
  localStorage.setItem("token", "newer-token");
  localStorage.setItem("user", JSON.stringify(newer));
  axios.defaults.headers.common.Authorization = "Bearer newer-token";
  primeTelegramSessionBinding({ token: "newer-token", initData: "launch", account: newer, user: newer });
  const draft = saveTelegramCheckoutDraft({ deliveryNote: "Newer customer's note" });
  act(() => window.dispatchEvent(new Event("userChanged")));
  await act(async () => reject({ response: { status: 401 } }));
  expect(localStorage.getItem("token")).toBe("newer-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(newer);
  expect(getTelegramSessionUser()).toEqual(newer);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer newer-token");
  expect(readTelegramCheckoutDraft()).toEqual(draft);
  expect(api.remove).not.toHaveBeenCalled();
  expect(api.post.mock.calls.filter(([url]) => url === "/checkout")).toHaveLength(stage === "checkout" ? 1 : 0);
});


it("shows persisted product thumbnails with an accessible fallback without extra API requests", async () => {
  const cart = cartItems.map((item, index) => index === 0 ? { ...item, product: { ...item.product, image_url: "https://images.example.test/shoes.jpg" } } : item);
  const api = setup(undefined, { cart });
  const image = await screen.findByRole("img", { name: "Shoes" });
  expect(image).toHaveAttribute("src", "https://images.example.test/shoes.jpg");
  expect(screen.getByRole("img", { name: langData.EN.noProductImage })).toBeInTheDocument();
  fireEvent.error(image);
  expect(screen.getAllByRole("img", { name: langData.EN.noProductImage })).toHaveLength(2);
  expect(screen.getByRole("button", { name: "Place Order" }).querySelector(".bi-bag-check")).toHaveAttribute("aria-hidden", "true");
  expect(api.get.mock.calls.map(([url]) => url).sort()).toEqual(["/cart", "/me", "/me/addresses", "/orders"]);
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session"]);
  expect(api.remove).not.toHaveBeenCalled();
});

it.each(["EN", "KH", "CN"])("explains the repeat-customer offer and calculated free shipping in %s without changing totals", async code => {
  const cart = [{ ...cartItems[0], variant: { ...cartItems[0].variant, selling_price: 61 } }];
  const api = setup(undefined, { cart, orders: Array.from({ length: 3 }, () => ({ status: "completed" })) });
  await waitFor(() => expectOrderAmount(langData.EN.repeatCustomerOffer, "-$4.00"));
  const calls = [api.get.mock.calls.length, api.post.mock.calls.length];
  changeLanguage(code);
  const t = langData[code];
  const order = within(screen.getByRole("region", { name: t.yourOrder }));
  const discount = order.getByText(t.repeatCustomerOffer).closest("div");
  expect(discount.querySelector("dd")).toHaveTextContent("-$4.00");
  expect(discount.querySelector(".bi-tag")).toHaveAttribute("aria-hidden", "true");
  expect(discount.querySelector("dd")).toHaveClass("telegram-checkout__savings");
  const shipping = order.getByText(t.shipping).closest("div");
  expect(shipping.querySelector("dd")).toHaveTextContent(t.telegramCheckoutFreeShipping);
  expect(within(shipping).getByText(t.freeDeliveryTwoPairsShoes)).toBeInTheDocument();
  expect(within(shipping).getByText(t.deliveryCompanyVet)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("radio", { name: t.deliveryCompanyJnt }));
  expect(within(shipping).getByText(t.deliveryCompanyJnt)).toBeInTheDocument();
  expect(shipping.querySelector("dd")).toHaveTextContent(t.telegramCheckoutFreeShipping);
  expect(order.getByText(t.subtotal).nextElementSibling).toHaveTextContent("$122.00");
  expect(order.getByText(t.total).nextElementSibling).toHaveTextContent("$118.00");
  expect([api.get.mock.calls.length, api.post.mock.calls.length]).toEqual(calls);
  expect(api.remove).not.toHaveBeenCalled();
});


it("uses shared language selection and existing bank logos without resetting checkout or making requests", async () => {
  const api = setup(); await screen.findByText("Recipient");
  fireEvent.click(screen.getByRole("radio", { name: "J&T Express" }));
  fireEvent.change(screen.getByLabelText("Delivery Location"), { target: { value: "Saved branch" } });
  fireEvent.change(screen.getByLabelText("Delivery Note"), { target: { value: "Saved note" } });
  fireEvent.click(screen.getByRole("radio", { name: "ABA" }));
  const draft = readTelegramCheckoutDraft();
  const calls = [api.get.mock.calls.length, api.post.mock.calls.length];
  for (const method of ["ABA", "ACLEDA", "KHQR"]) {
    expect(screen.getByRole("img", { name: method })).toHaveAttribute("src", `/assets/brands/${method.toLowerCase()}.png`);
    expect(screen.getByRole("radio", { name: method })).toHaveAttribute("value", method);
  }
  for (const lang of ["KH", "CN", "EN"]) {
    selectTelegramLanguage(lang, screen.getByRole("combobox", { name: new RegExp(langData[lang === "KH" ? "EN" : lang === "CN" ? "KH" : "CN"].language) }));
    expect(screen.getByRole("heading", { name: langData[lang].checkout })).toBeInTheDocument();
    expect(screen.getByLabelText(langData[lang].deliveryLocation)).toHaveValue("Saved branch");
    expect(screen.getByLabelText(langData[lang].deliveryNote)).toHaveValue("Saved note");
    expect(screen.getByRole("radio", { name: "ABA" })).toBeChecked();
    expect(readTelegramCheckoutDraft()).toEqual(draft);
  }
  fireEvent.error(screen.getByRole("img", { name: "ABA" }));
  expect(screen.queryByRole("img", { name: "ABA" })).not.toBeInTheDocument();
  expect(screen.getByRole("radio", { name: "ABA" })).toBeChecked();
  expect(screen.getByText("ABA")).toBeInTheDocument();
  expect([api.get.mock.calls.length, api.post.mock.calls.length]).toEqual(calls);
});

it("retains manual order/payment recovery when navigation throws, without retrying checkout", async () => {
  const api = await prepareForSubmission();
  checkoutResponse(api, () => Promise.resolve({ status: 201, data: created }));
  navigationAttempt.mockImplementationOnce(() => { throw new Error("Navigation unavailable"); });
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
  await screen.findByText("Order ID: 77");
  const resume = screen.getByRole("link", { name: "Continue to Payment" });
  expect(resume).toHaveAttribute("href", "/telegram-app/payment/merchant-77");
  expect(screen.getByRole("link", { name: "View Order Detail" })).toHaveAttribute("href", "/telegram-app/orders/77");
  expect(screen.queryByText("Merchant Transaction ID: merchant-77")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Place Order" })).not.toBeInTheDocument();
  fireEvent.click(resume);
  expect(screen.getByText("Telegram payment destination")).toBeInTheDocument();
  expect(api.post.mock.calls.filter(([url]) => url !== "/telegram-mini-app/restore-session").map(([url]) => url)).toEqual(["/checkout"]);
  expect(api.remove).toHaveBeenCalledTimes(1);
});

it.each([
  { label: "simulator", payment_gateway: null, payment_simulator: { redirect_url: "/payment-simulator/merchant-77" } },
  { label: "wrong provider", payment_gateway: { provider: "other", mode: "generate_qr" } },
  { label: "wrong mode", payment_gateway: { provider: "aba_payway", mode: "other" } },
  { label: "missing merchant", payment_transaction: {} },
  { label: "malformed merchant", payment_transaction: { merchant_tran_id: "../unrelated?query" } },
  { label: "wrong order", payment_transaction: { merchant_tran_id: "merchant-77", order_id: 99 } },
  { label: "mismatched gateway merchant", payment_gateway: { provider: "aba_payway", mode: "generate_qr", merchant_tran_id: "merchant-99" } },
  { label: "invalid order ID", order: { id: "invalid" } },
])("keeps a committed fallback instead of navigating for $label", async overrides => {
  const api = await prepareForSubmission();
  checkoutResponse(api, () => Promise.resolve({ status: 201, data: { ...created, ...overrides } }));
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
  await screen.findByText("Order Created");
  expect(navigationAttempt).not.toHaveBeenCalled();
  expect(screen.queryByRole("link", { name: "Continue to Payment" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Place Order" })).not.toBeInTheDocument();
  expect(api.post.mock.calls.filter(([url]) => url === "/checkout")).toHaveLength(1);
});

it.each(["ACLEDA", "KHQR"])("keeps %s fallback even if the response contains ABA-shaped data", async payment => {
  const api = await prepareForSubmission();
  fireEvent.click(screen.getByRole("radio", { name: payment }));
  checkoutResponse(api, () => Promise.resolve({ status: 201, data: created }));
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
  await screen.findByText("Order Created");
  expect(screen.getByText(`Payment Method: ${payment}`)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "View Order Detail" })).toHaveAttribute("href", "/telegram-app/orders/77");
  expect(screen.queryByRole("link", { name: "Continue to Payment" })).not.toBeInTheDocument();
  expect(navigationAttempt).not.toHaveBeenCalled();
});

it.each(["unmount", "customer", "launch", "generation"])("does not navigate a stale checkout after %s during cleanup", async change => {
  const api = await prepareForSubmission();
  let finishCleanup;
  api.remove.mockImplementation(() => new Promise(resolve => { finishCleanup = resolve; }));
  checkoutResponse(api, () => Promise.resolve({ status: 201, data: created }));
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
  await waitFor(() => expect(api.remove).toHaveBeenCalledTimes(1));
  if (change === "unmount") api.unmount();
  if (change === "customer") {
    const other = { id: 99, role: "customer", email: "other@test.com" };
    localStorage.setItem("token", "new-token");
    act(() => primeTelegramSessionBinding({ token: "new-token", initData: "launch", account: other, user: other }));
    saveTelegramCheckoutDraft({ deliveryLocation: "Other customer's branch" });
  }
  if (change === "launch") window.Telegram.WebApp.initData = "new-launch";
  if (change === "generation") {
    // Even if credentials are restored, the invalidated load generation is obsolete.
    localStorage.setItem("token", "other-token");
    fireEvent.focus(window);
    localStorage.setItem("token", "customer-token");
  }
  await act(async () => finishCleanup());
  expect(navigationAttempt).not.toHaveBeenCalled();
  expect(api.post.mock.calls.filter(([url]) => url === "/checkout")).toHaveLength(1);
  if (change === "customer") expect(readTelegramCheckoutDraft().deliveryLocation).toBe("Other customer's branch");
});
