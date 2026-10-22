// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render } from "../testUtils/telegramLanguage";
import { StrictMode } from "react";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import axios from "axios";
import TelegramAddressEdit from "./TelegramAddressEdit";
import "../testUtils/addressForm";
import { getLocationLabel } from "../data/cambodiaLocations";
import { clearTelegramSessionBinding, primeTelegramSessionBinding } from "../utils/telegramSession";
import { readTelegramCheckoutDraft, saveTelegramCheckoutDraft } from "../utils/telegramCheckoutDraft";
import { addressLabels, addressOptions, emptyAddress } from "../utils/customerAddresses";

vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn() } }));
afterEach(() => {
  cleanup(); clearTelegramSessionBinding(); localStorage.clear(); sessionStorage.clear(); delete window.Telegram;
  delete axios.defaults.headers.common.Authorization; vi.clearAllMocks();
});
const customer = { id: 28, email: "customer@example.test", role: "customer" };
const choices = { selectedAddressId: 3, shippingMethod: "J&T Express", deliveryLocation: "Kept branch", deliveryNote: "Call first\nThank you", paymentMethod: "ABA" };
const address = (id = 3) => ({ id, label: "Home", recipient_name: "Saved Recipient", phone: "+85512345678",
  telegram_facebook: "@saved", address_detail: "Saved house", province_code: "01", district_code: "0102",
  commune_code: "010201", village_code: "01020101", is_default: true, customer_id: 88 });
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
function Destination() {
  const location = useLocation(); const type = useNavigationType();
  return <><p>Destination: {location.pathname}</p><p>Navigation: {type}</p></>;
}
function setup({ id = "3", addresses = [address()], draft = choices, token = true, restore, get, patch, strict = false } = {}) {
  if (token) localStorage.setItem("token", "edit-token");
  const listeners = new Map();
  const webApp = { platform: "ios", initData: "edit-launch", colorScheme: "dark", ready: vi.fn(),
    onEvent: vi.fn((name, handler) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(handler); }),
    offEvent: vi.fn((name, handler) => listeners.get(name)?.delete(handler)) };
  window.Telegram = { WebApp: webApp };
  if (token) {
    primeTelegramSessionBinding({ token: "edit-token", initData: webApp.initData, account: customer, user: customer });
    saveTelegramCheckoutDraft(draft); clearTelegramSessionBinding();
  }
  const restoreRequest = restore || vi.fn().mockResolvedValue({ data: { restored: true, user: customer } });
  const api = {
    get: get || vi.fn().mockResolvedValue({ data: { addresses } }),
    patch: patch || vi.fn().mockResolvedValue({ status: 200, data: { addresses } }),
    post: vi.fn((url, ...args) => url === "/telegram-mini-app/restore-session" ? restoreRequest(...args) : Promise.reject(new Error("Unexpected POST"))),
    put: vi.fn(), delete: vi.fn(),
  };
  axios.create.mockReturnValue(api);
  const ui = <MemoryRouter initialEntries={[{ pathname: `/telegram-app/addresses/${id}/edit`, state: { address: { ...address(), recipient_name: "Untrusted recipient" } } }]}>
    <Link to="/telegram-app/addresses/4/edit">Open another address</Link>
    <Routes>
      <Route path="/telegram-app/addresses/:id/edit" element={<TelegramAddressEdit />} />
      <Route path="/telegram-app/checkout" element={<Destination />} />
      <Route path="/telegram-app/checkout/shipping-address" element={<Destination />} />
      <Route path="/telegram-app" element={<p>Mini App destination</p>} />
      <Route path="/login" element={<p>Website login forbidden</p>} />
    </Routes>
  </MemoryRouter>;
  return { ...render(strict ? <StrictMode>{ui}</StrictMode> : ui), api, webApp, listeners, restoreRequest };
}
const ready = () => screen.findByRole("button", { name: "Save Changes" });
const submit = () => fireEvent.submit(screen.getByRole("form", { name: "Shipping Address" }));
function noOtherMutations(api) {
  expect(api.post.mock.calls.every(([url]) => url === "/telegram-mini-app/restore-session")).toBe(true);
  expect(api.get.mock.calls.every(([url]) => url === "/me/addresses")).toBe(true);
  expect(api.patch.mock.calls.every(([url]) => /^\/me\/addresses\/[1-9][0-9]*$/.test(url))).toBe(true);
  expect(api.put).not.toHaveBeenCalled(); expect(api.delete).not.toHaveBeenCalled();
}

it("verifies before loading owned persisted values, ignores router state and uses national phone/location helpers", async () => {
  const pending = deferred(); const { api } = setup({ restore: vi.fn(() => pending.promise) });
  expect(api.get).not.toHaveBeenCalled();
  expect(screen.getByText("Loading address form...")).toBeInTheDocument();
  await act(async () => pending.resolve({ data: { restored: true, user: customer } }));
  await ready();
  expect(api.get).toHaveBeenCalledExactlyOnceWith("/me/addresses", expect.objectContaining({ headers: { Authorization: "Bearer edit-token" } }));
  expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Recipient Name")).toHaveValue("Saved Recipient");
  expect(screen.getByLabelText("Phone")).toHaveValue("12345678");
  expect(screen.getByLabelText("Telegram/Facebook (optional)")).toHaveValue("@saved");
  expect(screen.getByLabelText("Address Detail")).toHaveValue("Saved house");
  const location = screen.getByRole("button", { name: /Address Information/ });
  expect(location).toHaveTextContent(addressLabels(address(), "EN").join(" / "));
  fireEvent.click(location);
  const other = addressOptions(emptyAddress())[0].find(option => option.code !== address().province_code);
  fireEvent.click(screen.getByRole("button", { name: getLocationLabel(other, "EN"), exact: true }));
  fireEvent.click(screen.getByRole("button", { name: "Close", exact: true }));
  expect(location).toHaveTextContent(addressLabels(address(), "EN").join(" / "));
  expect(api.patch).not.toHaveBeenCalled(); noOtherMutations(api);
});

it.each([3, 4, null])("PATCHes only nine editable fields, preserving draft selection %s and all other choices", async selectedAddressId => {
  const draft = { ...choices, selectedAddressId }; const { api } = setup({ draft }); await ready();
  fireEvent.change(screen.getByLabelText("Recipient Name"), { target: { value: "  Edited Recipient  " } });
  fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "(012) 345-678" } });
  submit();
  await screen.findByText(`Destination: /telegram-app/${selectedAddressId === 3 ? "checkout" : "checkout/shipping-address"}`);
  expect(screen.getByText("Navigation: REPLACE")).toBeInTheDocument();
  const expected = Object.fromEntries(Object.keys(emptyAddress()).map(key => [key, address()[key]]));
  expect(api.patch).toHaveBeenCalledExactlyOnceWith("/me/addresses/3", { ...expected, recipient_name: "Edited Recipient" }, { headers: { Authorization: "Bearer edit-token" } });
  expect(readTelegramCheckoutDraft()).toEqual({ ...draft, customerId: customer.id });
  noOtherMutations(api);
});

it("blocks duplicate submissions while Saving and does not impose the create-only ten-address limit", async () => {
  const pending = deferred(); const { api } = setup({ addresses: Array.from({ length: 10 }, (_, i) => address(i + 1)), patch: vi.fn(() => pending.promise) });
  await ready(); submit(); submit();
  await waitFor(() => expect(api.patch).toHaveBeenCalledOnce());
  expect(screen.getByRole("button", { name: "Saving..." })).toBeDisabled();
  submit(); expect(api.patch).toHaveBeenCalledOnce();
  await act(async () => pending.resolve({ status: 200, data: { addresses: [address()] } }));
  await screen.findByText("Destination: /telegram-app/checkout"); noOtherMutations(api);
});

it("Back discards unsaved edits without changing selection or checkout draft", async () => {
  const { api } = setup(); await ready();
  fireEvent.change(screen.getByLabelText("Recipient Name"), { target: { value: "Unsaved recipient" } });
  fireEvent.click(screen.getByRole("link", { name: /Back to Shipping Address/ }));
  expect(screen.getByText("Destination: /telegram-app/checkout/shipping-address")).toBeInTheDocument();
  expect(readTelegramCheckoutDraft()).toEqual({ ...choices, customerId: customer.id });
  expect(api.patch).not.toHaveBeenCalled(); noOtherMutations(api);
});

it.each(["abc", "-1", "0", "1.5", "9007199254740992", "04"])("rejects malformed route %s without reading private addresses", async id => {
  const { api } = setup({ id }); await screen.findByText("This address is no longer available. Go back to choose another address.");
  expect(api.get).not.toHaveBeenCalled(); expect(api.patch).not.toHaveBeenCalled();
});
it.each([{ addresses: [] }, { addresses: [address(4)] }])("missing or foreign address is unavailable despite supplied router state (%#)", async ({ addresses }) => {
  const { api } = setup({ addresses }); await screen.findByText("This address is no longer available. Go back to choose another address.");
  expect(screen.queryByRole("form")).not.toBeInTheDocument(); expect(api.patch).not.toHaveBeenCalled();
});

it.each([
  [422, { code: "invalid", fields: ["recipient_name", "private"] }, "Check the highlighted fields and enter a valid Cambodian phone number."],
  [422, { code: "hierarchy", fields: ["village_code"] }, "Choose a valid province, district, commune and village."],
  [429, {}, "Too many requests. Please try again shortly."],
  [403, {}, "This address is no longer available. Go back to choose another address."], [404, {}, "This address is no longer available. Go back to choose another address."],
  [500, {}, "Unable to update addresses. Please try again."],
])("handles PATCH %s safely (%#), preserving token and draft", async (status, data, message) => {
  const { api } = setup({ patch: vi.fn().mockRejectedValue({ response: { status, data: { ...data, message: "Private server exception" } } }) });
  await ready(); submit(); await screen.findByText(message);
  expect(screen.queryByText("Private server exception")).not.toBeInTheDocument();
  expect(localStorage.getItem("token")).toBe("edit-token");
  expect(readTelegramCheckoutDraft()).toEqual({ ...choices, customerId: customer.id }); noOtherMutations(api);
});

it("keeps edits, token and draft after a network error and retries only on explicit save", async () => {
  const patch = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ status: 200, data: { addresses: [address()] } });
  setup({ patch }); await ready();
  fireEvent.change(screen.getByLabelText("Address Detail"), { target: { value: "Edited house" } });
  submit(); await screen.findByText("Unable to update addresses. Please try again.");
  expect(screen.getByLabelText("Address Detail")).toHaveValue("Edited house");
  expect(patch).toHaveBeenCalledOnce(); expect(localStorage.getItem("token")).toBe("edit-token");
  expect(readTelegramCheckoutDraft()).toEqual({ ...choices, customerId: customer.id });
  submit(); await screen.findByText("Destination: /telegram-app/checkout"); expect(patch).toHaveBeenCalledTimes(2);
});

it("retries a temporary GET failure without sending an update", async () => {
  const get = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ data: { addresses: [address()] } });
  const { api } = setup({ get }); await screen.findByText("Unable to load address form. Please try again.");
  fireEvent.click(screen.getByRole("button", { name: "Retry" })); await ready();
  expect(get).toHaveBeenCalledTimes(2); expect(api.patch).not.toHaveBeenCalled();
});

it.each(["missing token", "GET 401", "PATCH 401"])("keeps %s within Telegram", async failure => {
  const unauthorized = { response: { status: 401 } };
  const { api } = setup({ token: failure !== "missing token", ...(failure === "GET 401" ? { get: vi.fn().mockRejectedValue(unauthorized) } : {}),
    ...(failure === "PATCH 401" ? { patch: vi.fn().mockRejectedValue(unauthorized) } : {}) });
  if (failure === "PATCH 401") { await ready(); submit(); }
  await screen.findByText("Please sign in to BBS again.");
  expect(screen.getByRole("link", { name: "Return to Mini App" })).toHaveAttribute("href", "/telegram-app");
  expect(screen.queryByText("Website login forbidden")).not.toBeInTheDocument(); noOtherMutations(api);
});

it.each(["token", "launch", "customer"])("blocks saving when the verified %s changes", async change => {
  const { api, webApp } = setup(); await ready();
  if (change === "token") localStorage.setItem("token", "other-token");
  else if (change === "launch") webApp.initData = "another-launch";
  else {
    const other = { ...customer, id: 29, email: "other@example.test" };
    primeTelegramSessionBinding({ token: "edit-token", initData: webApp.initData, account: other, user: other });
  }
  submit(); await screen.findByText("Please sign in to BBS again."); expect(api.patch).not.toHaveBeenCalled();
});

it("discards a late save from a previous address route", async () => {
  const pending = deferred(); const { api } = setup({ addresses: [address(), { ...address(4), label: "Office", recipient_name: "Other Recipient" }], patch: vi.fn(() => pending.promise) });
  await ready(); submit(); await waitFor(() => expect(api.patch).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByRole("link", { name: "Open another address" })); await ready();
  expect(screen.getByLabelText("Recipient Name")).toHaveValue("Other Recipient");
  await act(async () => pending.resolve({ status: 200, data: { addresses: [address()] } }));
  expect(screen.getByLabelText("Recipient Name")).toHaveValue("Other Recipient");
  expect(readTelegramCheckoutDraft()).toEqual({ ...choices, customerId: customer.id });
});

it("uses existing theme events and cleans up listeners under StrictMode", async () => {
  const { webApp, listeners, unmount } = setup({ strict: true }); await ready();
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  expect(listeners.get("themeChanged").size).toBe(1); expect(listeners.get("activated").size).toBe(1);
  act(() => { webApp.colorScheme = "light"; listeners.get("themeChanged").forEach(handler => handler()); });
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "light");
  unmount(); expect(listeners.get("themeChanged").size).toBe(0); expect(listeners.get("activated").size).toBe(0);
});
