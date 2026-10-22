// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render } from "../testUtils/telegramLanguage";
import { StrictMode } from "react";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import axios from "axios";
import { clearTelegramSessionBinding, primeTelegramSessionBinding } from "../utils/telegramSession";
import { addressOptions, emptyAddress } from "../utils/customerAddresses";
import { readTelegramCheckoutDraft, saveTelegramCheckoutDraft } from "../utils/telegramCheckoutDraft";
import TelegramAddressCreate from "./TelegramAddressCreate";
import { chooseAddressLocation } from "../testUtils/addressForm";
import { getLocationLabel } from "../data/cambodiaLocations";

vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn() } }));
afterEach(() => {
  cleanup(); clearTelegramSessionBinding(); localStorage.clear(); sessionStorage.clear(); delete window.Telegram;
  delete axios.defaults.headers.common.Authorization; vi.clearAllMocks();
});
const restored = { data: { restored: true, user: { id: 28, email: "customer@example.test", name: "Customer", role: "customer" } } };
const addressList = { data: { addresses: [] } };
const savedAddress = (id, patch = {}) => ({
  id, label: "Home", recipient_name: "Test Customer", phone: "+85512345678", telegram_facebook: "@contact",
  province_code: "01", district_code: "0102", commune_code: "010201", village_code: "01020101",
  address_detail: "House 1", is_default: false, ...patch,
});
function CheckoutDestination({ selector = false }) {
  const location = useLocation();
  const navigationType = useNavigationType();
  return <><p>{selector ? "Shipping address destination" : "Checkout destination"}</p>
    <p>Route state: {JSON.stringify(location.state)}</p><p>Navigation: {navigationType}</p></>;
}
function setup({ token = true, telegram = true, restore, get, save, strict = false } = {}) {
  if (token) localStorage.setItem("token", "address-token");
  localStorage.setItem("user", JSON.stringify({ role: "admin", email: "untrusted@example.test" }));
  const listeners = new Map();
  const webApp = { platform: "ios", initData: "signed-address-launch", colorScheme: "dark", ready: vi.fn(),
    onEvent: vi.fn((name, callback) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(callback); }),
    offEvent: vi.fn((name, callback) => listeners.get(name)?.delete(callback)) };
  if (telegram) window.Telegram = { WebApp: webApp };
  const restoreRequest = restore || vi.fn().mockResolvedValue(restored);
  const saveRequest = save || vi.fn().mockResolvedValue({ status: 201, data: { addresses: [savedAddress(100, { is_default: true })] } });
  const api = { get: get || vi.fn().mockResolvedValue(addressList),
    post: vi.fn((url, ...args) => {
      if (url === "/telegram-mini-app/restore-session") return restoreRequest(...args);
      if (url === "/me/addresses") return saveRequest(...args);
      return Promise.reject(new Error("Unexpected mutation endpoint"));
    }), put: vi.fn(), patch: vi.fn(), delete: vi.fn() };
  axios.create.mockReturnValue(api);
  const ui = <MemoryRouter initialEntries={["/telegram-app/addresses/new"]}><Routes>
    <Route path="/telegram-app/addresses/new" element={<TelegramAddressCreate />} />
    <Route path="/telegram-app/checkout" element={<CheckoutDestination />} />
    <Route path="/telegram-app/checkout/shipping-address" element={<CheckoutDestination selector />} />
    <Route path="/telegram-app" element={<p>Mini App destination</p>} />
    <Route path="/login" element={<p>Website login forbidden</p>} />
  </Routes></MemoryRouter>;
  return { ...render(strict ? <StrictMode>{ui}</StrictMode> : ui), api, webApp, listeners, restoreRequest, saveRequest };
}
async function fillForm(phone = "012 345 678") {
  await screen.findByRole("button", { name: "Save Address" });
  fireEvent.change(screen.getByLabelText(/^Recipient Name/iu), { target: { value: "Test Customer" } });
  fireEvent.change(screen.getByLabelText(/^Phone/iu), { target: { value: phone } });
  fireEvent.change(screen.getByLabelText(/^Telegram\/Facebook/iu), { target: { value: "@contact" } });
  fireEvent.change(screen.getByLabelText(/^Address Detail/iu), { target: { value: "House 1" } });
  return chooseAddressLocation();
}
function submit() { fireEvent.click(screen.getByRole("button", { name: "Save Address" })); }
function assertOnlyAddressRequests(api) {
  expect(api.get.mock.calls.every(([url]) => url === "/me/addresses")).toBe(true);
  expect(api.post.mock.calls.every(([url]) => ["/telegram-mini-app/restore-session", "/me/addresses"].includes(url))).toBe(true);
  for (const method of ["put", "patch", "delete"]) expect(api[method]).not.toHaveBeenCalled();
}

it("verifies the real Telegram customer session before loading the form", async () => {
  let resolve;
  const restore = vi.fn(() => new Promise(done => { resolve = done; }));
  const { api } = setup({ restore });
  expect(screen.queryByRole("button", { name: "Save Address" })).not.toBeInTheDocument();
  expect(api.get).not.toHaveBeenCalled();
  await act(async () => resolve(restored));
  await screen.findByRole("button", { name: "Save Address" });
  expect(api.post).toHaveBeenCalledExactlyOnceWith("/telegram-mini-app/restore-session", { init_data: "signed-address-launch" }, { headers: { Authorization: "Bearer address-token" } });
  expect(api.get).toHaveBeenCalledExactlyOnceWith("/me/addresses", expect.objectContaining({ headers: { Authorization: "Bearer address-token" }, signal: expect.any(AbortSignal) }));
  expect(axios.create).toHaveBeenCalledWith(expect.objectContaining({ headers: { Authorization: null } }));
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
  assertOnlyAddressRequests(api);
});

it("renders required fields, optional fields and existing backend length limits", async () => {
  setup(); await screen.findByRole("button", { name: "Save Address" });
  expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  expect(screen.queryByText("Address Label")).not.toBeInTheDocument();
  for (const label of [/^Recipient Name/iu, /^Phone/iu]) expect(screen.getByLabelText(label)).toBeRequired();
  expect(screen.getByLabelText(/^Recipient Name/iu)).toHaveAttribute("maxlength", "255");
  expect(screen.getByLabelText(/^Telegram\/Facebook/iu)).toHaveAttribute("maxlength", "50");
  expect(screen.getByLabelText(/^Address Detail/iu)).toHaveAttribute("maxlength", "2000");
  expect(screen.getByLabelText(/^Telegram\/Facebook/iu)).not.toBeRequired();
  expect(screen.getByLabelText(/^Address Detail/iu)).not.toBeRequired();
  expect(screen.getByText("+855")).toBeInTheDocument();
  // Browsers truncate a paste before onChange when maxLength is set. Let the
  // existing normalizer strip formatting before validating 8–9 national digits.
  expect(screen.getByLabelText(/^Phone/iu)).not.toHaveAttribute("maxlength");
  expect(within(screen.getByRole("form", { name: "Shipping Address" })).queryByRole("combobox")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Address Information/ })).toBeEnabled();
});

it("uses staged location data and clears dependent draft choices after a province change", async () => {
  setup(); await screen.findByRole("button", { name: "Save Address" });
  const selected = chooseAddressLocation();
  fireEvent.click(screen.getByRole("button", { name: /Address Information/ }));
  const dialog = within(screen.getByRole("dialog"));
  const other = addressOptions(emptyAddress())[0].find(option => option.code !== selected.province_code);
  fireEvent.click(dialog.getByRole("button", { name: getLocationLabel(other, "EN"), exact: true }));
  expect(dialog.getByRole("button", { name: "Commune/Sangkat", exact: true })).toBeDisabled();
  expect(dialog.getByRole("button", { name: "Village", exact: true })).toBeDisabled();
  const expected = addressOptions({ ...emptyAddress(), province_code: other.code })[1];
  for (const option of expected) expect(dialog.getByRole("button", { name: getLocationLabel(option, "EN"), exact: true })).toBeInTheDocument();
  fireEvent.click(dialog.getByRole("button", { name: "Close", exact: true }));
});

it.each(["012 345 678", "+855 12-345-678", "85512345678", "(012) 345.678", "12345678", "0123456789", "+855 (12) 3456789"])("normalizes accepted phone %s and submits only allowed address fields", async phone => {
  const { api, saveRequest } = setup();
  const location = await fillForm(phone);
  submit(); await screen.findByText("Checkout destination");
  const normalized = ["0123456789", "+855 (12) 3456789"].includes(phone) ? "+855123456789" : "+85512345678";
  expect(saveRequest).toHaveBeenCalledExactlyOnceWith({
    label: "Home", recipient_name: "Test Customer", phone: normalized,
    telegram_facebook: "@contact", address_detail: "House 1", ...location,
  }, expect.objectContaining({ headers: { Authorization: "Bearer address-token" } }));
  expect(Object.keys(saveRequest.mock.calls[0][0]).sort()).toEqual(["label", "recipient_name", "phone", "telegram_facebook", "province_code", "district_code", "commune_code", "village_code", "address_detail"].sort());
  expect(api.post.mock.calls.filter(([url]) => url.includes("restore-session"))).toHaveLength(1);
  expect(screen.getByText("Route state: null")).toBeInTheDocument();
  expect(screen.getByText("Navigation: REPLACE")).toBeInTheDocument();
  expect(readTelegramCheckoutDraft()?.selectedAddressId).toBe(100);
  assertOnlyAddressRequests(api);
});

it("blocks duplicate saves, displays Saving, and returns without assuming response ordering", async () => {
  let resolve;
  const save = vi.fn(() => new Promise(done => { resolve = done; }));
  const { saveRequest, api } = setup({ save, get: vi.fn().mockResolvedValue({ data: { addresses: [savedAddress(1, { is_default: true })] } }) });
  await fillForm();
  const form = screen.getByRole("button", { name: "Save Address" }).closest("form");
  fireEvent.submit(form); fireEvent.submit(form);
  await waitFor(() => expect(saveRequest).toHaveBeenCalledOnce());
  expect(screen.getByRole("button", { name: "Saving..." })).toBeDisabled();
  fireEvent.submit(form); expect(saveRequest).toHaveBeenCalledOnce();
  expect(screen.queryByText("Checkout destination")).not.toBeInTheDocument();
  await act(async () => resolve({ status: 201, data: { addresses: [savedAddress(1, { is_default: true }), savedAddress(400)] } }));
  expect(screen.getByText("Checkout destination")).toBeInTheDocument();
  expect(screen.getByText("Route state: null")).toBeInTheDocument();
  expect(readTelegramCheckoutDraft()?.selectedAddressId).toBe(400);
  assertOnlyAddressRequests(api);
});

it("identifies a new address first in the response and preserves the existing checkout choices", async () => {
  const get = vi.fn().mockResolvedValue({ data: { addresses: [savedAddress(1), savedAddress(2)] } });
  const save = vi.fn().mockResolvedValue({ status: 201, data: { addresses: [savedAddress("0400"), savedAddress("2"), savedAddress("1", { is_default: true })] } });
  setup({ get, save }); await fillForm();
  saveTelegramCheckoutDraft({ selectedAddressId: 2, shippingMethod: "J&T Express", paymentMethod: "ABA", deliveryLocation: "Office gate", deliveryNote: "Call before arriving" });
  submit(); await screen.findByText("Checkout destination");
  expect(readTelegramCheckoutDraft()).toEqual({
    customerId: 28, selectedAddressId: 400, shippingMethod: "J&T Express", paymentMethod: "ABA", deliveryLocation: "Office gate", deliveryNote: "Call before arriving",
  });
  expect(screen.getByText("Navigation: REPLACE")).toBeInTheDocument();
  expect(get).toHaveBeenCalledOnce(); expect(save).toHaveBeenCalledOnce();
});

it.each([
  ["no new address", [savedAddress(1)]],
  ["two new addresses", [savedAddress(1), savedAddress(2), savedAddress(3)]],
  ["duplicate new IDs", [savedAddress(1), savedAddress(2), savedAddress("2")]],
  ["an unusable new address", [savedAddress(1), savedAddress(2, { recipient_name: "" })]],
  ["a missing new hierarchy", [savedAddress(1), savedAddress(2, { village_code: "missing" })]],
  ["one usable and one unusable new address", [savedAddress(1), savedAddress(2), savedAddress(3, { phone: "" })]],
  ["an invalid new ID", [savedAddress(1), savedAddress(true)]],
  ["an unsafe new ID", [savedAddress(1), savedAddress(Number.MAX_SAFE_INTEGER + 1)]],
  ["a malformed new record", [savedAddress(1), null]],
  ["a missing address array", undefined],
  ["a malformed address array", {}],
])("returns to the selector after confirmed creation with %s without repeating the POST", async (_, addresses) => {
  const get = vi.fn().mockResolvedValue({ data: { addresses: [savedAddress(1)] } });
  const save = vi.fn().mockResolvedValue({ status: 201, data: { addresses } });
  const { api } = setup({ get, save }); await fillForm();
  saveTelegramCheckoutDraft({ selectedAddressId: 1, shippingMethod: "J&T Express", paymentMethod: "ACLEDA", deliveryLocation: "Office gate", deliveryNote: "Call before arriving" });
  const draft = readTelegramCheckoutDraft();
  submit(); await screen.findByText("Shipping address destination");
  expect(readTelegramCheckoutDraft()).toEqual(draft);
  expect(screen.getByText("Navigation: REPLACE")).toBeInTheDocument();
  expect(screen.queryByText("Checkout destination")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  expect(get).toHaveBeenCalledOnce(); expect(save).toHaveBeenCalledOnce();
  assertOnlyAddressRequests(api);
});

it.each([null, true, 0, -1, 1.5, "invalid", Number.MAX_SAFE_INTEGER + 1])("does not guess the new address when an earlier address ID is invalid (%s)", async id => {
  const get = vi.fn().mockResolvedValue({ data: { addresses: [savedAddress(id)] } });
  const save = vi.fn().mockResolvedValue({ status: 201, data: { addresses: [savedAddress(100)] } });
  setup({ get, save }); await fillForm(); submit();
  await screen.findByText("Shipping address destination");
  expect(readTelegramCheckoutDraft()?.selectedAddressId).toBeNull();
  expect(save).toHaveBeenCalledOnce();
});

it("invalidates another customer's draft when entering create directly after verification", async () => {
  const first = setup(); await screen.findByRole("button", { name: "Save Address" });
  saveTelegramCheckoutDraft({ selectedAddressId: 7, shippingMethod: "J&T Express", paymentMethod: "ABA", deliveryLocation: "Private location", deliveryNote: "Private customer note" });
  first.unmount(); clearTelegramSessionBinding();
  const restore = vi.fn().mockResolvedValue({ data: { restored: true, user: { ...restored.data.user, id: 29, email: "other@example.test" } } });
  setup({ restore }); await screen.findByRole("button", { name: "Save Address" });
  expect(readTelegramCheckoutDraft()).toEqual({
    customerId: 29, selectedAddressId: null, shippingMethod: "VET", paymentMethod: "KHQR", deliveryLocation: "", deliveryNote: "",
  });
});

it("Back to Shipping Address uses SPA navigation and preserves checkout choices without creating an address", async () => {
  const { saveRequest } = setup(); await screen.findByRole("button", { name: "Save Address" });
  saveTelegramCheckoutDraft({ selectedAddressId: 7, shippingMethod: "J&T Express", paymentMethod: "ACLEDA", deliveryLocation: "Office gate", deliveryNote: "Call before arriving" });
  const draft = readTelegramCheckoutDraft();
  const link = screen.getByRole("link", { name: /Back to Shipping Address/u });
  expect(link).toHaveAttribute("href", "/telegram-app/checkout/shipping-address");
  fireEvent.click(link); expect(screen.getByText("Shipping address destination")).toBeInTheDocument();
  expect(readTelegramCheckoutDraft()).toEqual(draft);
  expect(saveRequest).not.toHaveBeenCalled();
});

it.each([{ token: false }, { telegram: false }, { restore: vi.fn().mockRejectedValue({ response: { status: 401 } }) }])("invalid initial session stays in Telegram (%#)", async options => {
  const { api, saveRequest } = setup(options);
  await screen.findByText("Please sign in to BBS again.");
  expect(api.get).not.toHaveBeenCalled(); expect(saveRequest).not.toHaveBeenCalled();
  expect(screen.queryByText("Website login forbidden")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "Return to Mini App" }));
  expect(screen.getByText("Mini App destination")).toBeInTheDocument();
});

it.each([null, true, 0, "invalid"])("requires a verified customer ID instead of trusting local storage (%s)", async id => {
  const restore = vi.fn().mockResolvedValue({ data: { restored: true, user: { ...restored.data.user, id } } });
  const { api, saveRequest } = setup({ restore });
  localStorage.setItem("user", JSON.stringify({ ...restored.data.user, id: 999 }));
  await screen.findByText("Please sign in to BBS again.");
  expect(api.get).not.toHaveBeenCalled(); expect(saveRequest).not.toHaveBeenCalled();
  expect(sessionStorage.length).toBe(0);
});

it("a 401 saving shows Mini App sign-in guidance without website redirection", async () => {
  const { api } = setup({ save: vi.fn().mockRejectedValue({ response: { status: 401, data: { message: "Internal authentication details" } } }) });
  await fillForm(); submit();
  await screen.findByText("Please sign in to BBS again.");
  expect(screen.getByRole("link", { name: "Return to Mini App" })).toHaveAttribute("href", "/telegram-app");
  expect(screen.queryByText("Internal authentication details")).not.toBeInTheDocument();
  expect(screen.queryByText("Website login forbidden")).not.toBeInTheDocument();
  assertOnlyAddressRequests(api);
});

it.each([
  ["invalid", 422, "Check the highlighted fields and enter a valid Cambodian phone number."],
  ["hierarchy", 422, "Choose a valid province, district, commune and village."],
  ["limit", 422, "You can save up to 10 addresses."],
  ["limited", 429, "Too many requests. Please try again shortly."],
])("maps backend %s to a safe error", async (code, status, message) => {
  const { saveRequest } = setup({ save: vi.fn().mockRejectedValue({ response: { status, data: { code, fields: ["province_code", "unknown_secret"], message: "Internal exception details" } } }) });
  await fillForm(); submit(); await screen.findByText(message);
  expect(screen.queryByText("Internal exception details")).not.toBeInTheDocument();
  expect(screen.queryByText("unknown_secret")).not.toBeInTheDocument();
  expect(screen.queryByText("Checkout destination")).not.toBeInTheDocument();
  expect(localStorage.getItem("token")).toBe("address-token");
  expect(saveRequest).toHaveBeenCalledOnce();
});

it("does not submit when the authenticated customer already has ten addresses", async () => {
  const { saveRequest } = setup({ get: vi.fn().mockResolvedValue({ data: { addresses: Array.from({ length: 10 }, (_, index) => savedAddress(index + 1)) } }) });
  await screen.findByText("You can save up to 10 addresses.");
  const save = screen.queryByRole("button", { name: "Save Address" });
  if (save) expect(save).toBeDisabled();
  expect(saveRequest).not.toHaveBeenCalled();
});

it.each(["restore", "addresses"])("temporary %s failure keeps the valid token and allows a read-only Retry", async stage => {
  const restore = stage === "restore" ? vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(restored) : undefined;
  const get = stage === "addresses" ? vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(addressList) : undefined;
  const { saveRequest } = setup({ restore, get });
  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
  await screen.findByRole("button", { name: "Save Address" });
  expect(localStorage.getItem("token")).toBe("address-token");
  expect(saveRequest).not.toHaveBeenCalled();
  expect(screen.queryByText("Please sign in to BBS again.")).not.toBeInTheDocument();
});

it("an uncertain save preserves the session and Retry only checks addresses before returning to the selector", async () => {
  const save = vi.fn().mockRejectedValue(new Error("Network request failed after send"));
  const get = vi.fn().mockResolvedValueOnce(addressList).mockResolvedValueOnce({ data: { addresses: [savedAddress(100, { is_default: true })] } });
  const { api } = setup({ save, get }); await fillForm();
  saveTelegramCheckoutDraft({ selectedAddressId: 5, shippingMethod: "J&T Express", paymentMethod: "ABA", deliveryLocation: "Office gate", deliveryNote: "Call before arriving" });
  const draft = readTelegramCheckoutDraft();
  submit();
  await screen.findByText("Unable to confirm address creation. Retry to check your saved addresses.");
  expect(localStorage.getItem("token")).toBe("address-token");
  expect(screen.queryByText("Please sign in to BBS again.")).not.toBeInTheDocument();
  expect(screen.queryByText("Checkout destination")).not.toBeInTheDocument();
  const saveButton = screen.queryByRole("button", { name: "Save Address" });
  if (saveButton) expect(saveButton).toBeDisabled();
  expect(save).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText("Shipping address destination");
  expect(get).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenCalledOnce();
  expect(screen.getByText("Route state: null")).toBeInTheDocument();
  expect(screen.getByText("Navigation: REPLACE")).toBeInTheDocument();
  expect(readTelegramCheckoutDraft()).toEqual(draft);
  assertOnlyAddressRequests(api);
});

it.each(["token", "launch"])("does not submit a form for a changed %s", async change => {
  const { webApp, saveRequest } = setup(); await fillForm();
  if (change === "token") localStorage.setItem("token", "other-token");
  else webApp.initData = "other-launch";
  submit(); await screen.findByText("Please sign in to BBS again.");
  expect(saveRequest).not.toHaveBeenCalled();
});

it.each(["token", "launch", "customer", "unmount"])("ignores a late create response after %s changes", async change => {
  let resolve;
  const save = vi.fn(() => new Promise(done => { resolve = done; }));
  const { webApp, unmount } = setup({ save }); await fillForm(); submit();
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  if (change === "token") localStorage.setItem("token", "other-token");
  if (change === "launch") webApp.initData = "other-launch";
  if (change === "customer") {
    const user = { ...restored.data.user, id: 29, email: "other@example.test" };
    primeTelegramSessionBinding({ initData: webApp.initData, token: "address-token", account: user, user });
  }
  if (change === "unmount") unmount();
  await act(async () => resolve({ status: 201, data: { addresses: [savedAddress(100)] } }));
  expect(screen.queryByText("Checkout destination")).not.toBeInTheDocument();
  expect(screen.queryByText("Shipping address destination")).not.toBeInTheDocument();
  expect(sessionStorage.length).toBe(0);
  if (change !== "unmount") expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
});

it("uses Telegram themes and cleans listeners under StrictMode", async () => {
  const { webApp, listeners, unmount, api } = setup({ strict: true });
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  await screen.findByRole("button", { name: "Save Address" });
  expect(listeners.get("themeChanged").size).toBe(1);
  for (const theme of ["light", "dark"]) {
    act(() => { webApp.colorScheme = theme; listeners.get("themeChanged").forEach(callback => callback()); });
    expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", theme);
  }
  assertOnlyAddressRequests(api);
  unmount(); expect(listeners.get("themeChanged").size).toBe(0);
});
