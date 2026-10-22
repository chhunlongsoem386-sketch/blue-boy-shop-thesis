// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, changeLanguage } from "../testUtils/telegramLanguage";
import langData from "../lang";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import axios from "axios";
import { readFileSync } from "node:fs";
import TelegramAddressCreate from "./TelegramAddressCreate";
import { chooseAddressLocation } from "../testUtils/addressForm";
import TelegramAddressEdit from "./TelegramAddressEdit";
import TelegramCheckoutShippingAddress from "./TelegramCheckoutShippingAddress";
import { clearTelegramSessionBinding, getTelegramSessionUser, primeTelegramSessionBinding } from "../utils/telegramSession";
import { TELEGRAM_CHECKOUT_DRAFT_KEY, clearTelegramCheckoutDraft, readTelegramCheckoutDraft, saveTelegramCheckoutDraft } from "../utils/telegramCheckoutDraft";
import { addressLabels, addressOptions, emptyAddress, locationFields } from "../utils/customerAddresses";
import { getLocationLabel } from "../data/cambodiaLocations";

vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn() } }));
afterEach(() => {
  cleanup(); clearTelegramCheckoutDraft(); clearTelegramSessionBinding(); localStorage.clear(); sessionStorage.clear(); delete window.Telegram;
  delete axios.defaults.headers.common.Authorization; vi.clearAllMocks();
});
const user = { id: 28, email: "customer@example.test", role: "customer" };
const choices = { selectedAddressId: 4, shippingMethod: "J&T Express", deliveryLocation: "Kept branch", deliveryNote: "Call first", paymentMethod: "ABA" };
const home = { id: 3, label: "Home", recipient_name: "Recipient", phone: "+85512345678", telegram_facebook: "@contact",
  province_code: "01", district_code: "0102", commune_code: "010201", village_code: "01020101", address_detail: "House 3", is_default: false };
const office = { ...home, id: 4, label: "Office", recipient_name: "Office Recipient", is_default: true };
const created = { ...home, id: 55, label: "New address" };
const response = (addresses, status = 200) => ({ status, data: { addresses } });
const error = status => ({ response: { status, data: { message: "Private exception detail" } } });
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
function Destination() {
  const location = useLocation(); const type = useNavigationType();
  return <><p>Destination: {location.pathname}</p><p>Navigation: {type}</p></>;
}
function setup({ create = false, addresses = [home, office], draft = choices, defaultRequest, get, save, selector = false } = {}) {
  localStorage.setItem("token", "default-token");
  const webApp = { platform: "ios", initData: "default-launch", colorScheme: "dark", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() };
  window.Telegram = { WebApp: webApp };
  primeTelegramSessionBinding({ token: "default-token", initData: webApp.initData, account: user, user });
  saveTelegramCheckoutDraft(draft); clearTelegramSessionBinding();
  const saved = create ? created : addresses.find(item => item.id === 3);
  const savedList = create ? [created, ...addresses] : addresses;
  const makeDefault = defaultRequest || vi.fn().mockResolvedValue(response(savedList.map(item => ({ ...item, is_default: item.id === saved.id }))));
  const saveRequest = save || vi.fn().mockResolvedValue(response(savedList, create ? 201 : 200));
  const api = {
    get: get || vi.fn().mockResolvedValue(response(addresses)),
    post: vi.fn((url, ...args) => {
      if (url === "/telegram-mini-app/restore-session") return Promise.resolve({ data: { restored: true, user } });
      if (url === "/me/addresses") return saveRequest(...args);
      if (url === `/me/addresses/${saved?.id}/default`) return makeDefault(...args);
      return Promise.reject(new Error("Unexpected POST"));
    }),
    patch: vi.fn((url, ...args) => url === "/me/addresses/3" ? saveRequest(...args) : Promise.reject(new Error("Unexpected PATCH"))),
    put: vi.fn(), delete: vi.fn(),
  };
  axios.create.mockReturnValue(api);
  const view = render(<MemoryRouter initialEntries={[create ? "/telegram-app/addresses/new" : "/telegram-app/addresses/3/edit"]}>
    <Routes>
      <Route path="/telegram-app/addresses/new" element={<TelegramAddressCreate />} />
      <Route path="/telegram-app/addresses/:id/edit" element={<TelegramAddressEdit />} />
      <Route path="/telegram-app/checkout" element={<Destination />} />
      <Route path="/telegram-app/checkout/shipping-address" element={selector ? <TelegramCheckoutShippingAddress /> : <Destination />} />
      <Route path="/telegram-app" element={<p>Mini App destination</p>} />
      <Route path="/login" element={<p>Website login forbidden</p>} />
    </Routes>
  </MemoryRouter>);
  return { ...view, api, webApp, makeDefault, saveRequest };
}
async function fill(create = false, checked = true) {
  await screen.findByRole("button", { name: create ? "Save Address" : "Save Changes" });
  if (create) {
    for (const [label, value] of [ ["Recipient Name", created.recipient_name], ["Phone", "012345678"], ["Telegram/Facebook (optional)", created.telegram_facebook], ["Address Detail", created.address_detail]]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    chooseAddressLocation(created);
  }
  const checkbox = screen.getByRole("checkbox", { name: "Set Default" });
  if (checked && !checkbox.checked) fireEvent.click(checkbox);
}
const submit = () => fireEvent.submit(screen.getByRole("form", { name: "Shipping Address" }));
function assertSafe(api) {
  expect(api.get.mock.calls.every(([url]) => url === "/me/addresses")).toBe(true);
  expect(api.post.mock.calls.every(([url]) => url === "/telegram-mini-app/restore-session" || url === "/me/addresses" || /^\/me\/addresses\/\d+\/default$/.test(url))).toBe(true);
  expect(api.patch.mock.calls.every(([url]) => url === "/me/addresses/3")).toBe(true);
  expect(api.put).not.toHaveBeenCalled(); expect(api.delete).not.toHaveBeenCalled();
  for (const [url, body, config] of api.post.mock.calls.filter(([url]) => url.endsWith("/default"))) {
    expect(url).toMatch(/\/default$/); expect(body).toEqual({});
    expect(config.headers.Authorization).toBe("Bearer default-token");
  }
}

it.each([true, false])("starts create=%s unchecked and sends no default request when not requested", async create => {
  const { api, makeDefault } = setup({ create }); await fill(create, false);
  expect(screen.getByRole("checkbox", { name: "Set Default" })).not.toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Set Default" })).toBeEnabled();
  submit(); await screen.findByText(/Destination:/);
  expect(makeDefault).not.toHaveBeenCalled(); assertSafe(api);
});

it("shows an already-default edit checked and disabled without a redundant default request", async () => {
  const { makeDefault, api } = setup({ addresses: [{ ...home, is_default: true }, { ...office, is_default: false }] });
  await fill(); const checkbox = screen.getByRole("checkbox", { name: "Set Default" });
  expect(checkbox).toBeChecked(); expect(checkbox).toBeDisabled();
  submit(); await screen.findByText(/Destination:/); expect(makeDefault).not.toHaveBeenCalled(); assertSafe(api);
});

it.each([true, false])("saves create=%s once before default, with only nine fields and empty default body", async create => {
  const pending = deferred(); const { api, saveRequest, makeDefault } = setup({ create, defaultRequest: vi.fn(() => pending.promise) });
  await fill(create); submit(); submit();
  await waitFor(() => expect(makeDefault).toHaveBeenCalledOnce());
  expect(screen.getByText("Setting default...")).toBeInTheDocument();
  expect(screen.getByLabelText("Recipient Name")).toBeDisabled();
  expect(screen.queryByRole("button", { name: /Save Address|Save Changes/ })).not.toBeInTheDocument();
  submit(); expect(saveRequest).toHaveBeenCalledOnce(); expect(makeDefault).toHaveBeenCalledOnce();
  expect(Object.keys(saveRequest.mock.calls[0][0]).sort()).toEqual(Object.keys(emptyAddress()).sort());
  expect(saveRequest.mock.invocationCallOrder[0]).toBeLessThan(makeDefault.mock.invocationCallOrder[0]);
  expect(makeDefault).toHaveBeenCalledWith({}, { headers: { Authorization: "Bearer default-token" } });
  const saved = create ? created : home;
  await act(async () => pending.resolve(response([{ ...saved, is_default: true }, { ...office, is_default: false }])));
  await screen.findByText(`Destination: /telegram-app/${create ? "checkout" : "checkout/shipping-address"}`);
  expect(screen.getByText("Navigation: REPLACE")).toBeInTheDocument();
  expect(readTelegramCheckoutDraft()).toEqual({ ...choices, customerId: 28, selectedAddressId: create ? created.id : choices.selectedAddressId });
  assertSafe(api);
});

it("does not request default when the first create response already marks it default", async () => {
  const { makeDefault, api } = setup({ create: true, addresses: [], save: vi.fn().mockResolvedValue(response([{ ...created, is_default: true }], 201)) });
  await fill(true); submit(); await screen.findByText("Destination: /telegram-app/checkout");
  expect(makeDefault).not.toHaveBeenCalled(); expect(readTelegramCheckoutDraft().selectedAddressId).toBe(created.id); assertSafe(api);
});

it("does not guess a newly created ID or set default on an ambiguous create response", async () => {
  const { makeDefault, saveRequest } = setup({ create: true, save: vi.fn().mockResolvedValue(response([created, { ...created, id: 56 }, home, office], 201)) });
  await fill(true); submit(); await screen.findByText("Destination: /telegram-app/checkout/shipping-address");
  expect(makeDefault).not.toHaveBeenCalled(); expect(saveRequest).toHaveBeenCalledOnce();
  expect(readTelegramCheckoutDraft().selectedAddressId).toBe(choices.selectedAddressId);
});

it.each([true, false])("retries only default after a definitive failure for create=%s", async create => {
  const saved = create ? created : home;
  const defaultRequest = vi.fn().mockRejectedValueOnce(error(422)).mockResolvedValueOnce(response([{ ...saved, is_default: true }]));
  const { api, saveRequest } = setup({ create, defaultRequest }); await fill(create); submit();
  await screen.findByText("Address saved, but setting it as default failed.");
  expect(screen.getByLabelText("Recipient Name")).toBeDisabled();
  submit(); expect(saveRequest).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Retry Set Default" }));
  await screen.findByText(/Destination:/);
  expect(saveRequest).toHaveBeenCalledOnce(); expect(defaultRequest).toHaveBeenCalledTimes(2);
  expect(api.get).toHaveBeenCalledOnce(); assertSafe(api);
});

it.each([undefined, 408, 500, 503])("reconciles uncertain status %s once and accepts a confirmed default", async status => {
  const get = vi.fn().mockResolvedValueOnce(response([home, office])).mockResolvedValueOnce(response([{ ...home, is_default: true }, { ...office, is_default: false }]));
  const { api, saveRequest, makeDefault } = setup({ get, draft: { ...choices, selectedAddressId: home.id }, defaultRequest: vi.fn().mockRejectedValue(status ? error(status) : new Error("timeout")) });
  await fill(); submit(); await screen.findByText("Destination: /telegram-app/checkout");
  expect(get).toHaveBeenCalledTimes(2); expect(makeDefault).toHaveBeenCalledOnce(); expect(saveRequest).toHaveBeenCalledOnce();
  expect(readTelegramCheckoutDraft()).toEqual({ ...choices, selectedAddressId: home.id, customerId: 28 }); assertSafe(api);
});

it("offers default-only retry after reconciliation confirms target is not default", async () => {
  const defaultRequest = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(response([{ ...home, is_default: true }, office]));
  const { api, saveRequest } = setup({ defaultRequest }); await fill(); submit();
  await screen.findByText("Address was saved, but default status could not be confirmed.");
  expect(defaultRequest).toHaveBeenCalledOnce(); expect(api.get).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button", { name: "Retry Set Default" })); await screen.findByText(/Destination:/);
  expect(defaultRequest).toHaveBeenCalledTimes(2); expect(saveRequest).toHaveBeenCalledOnce(); assertSafe(api);
});

it("keeps the saved stage through repeated reconciliation failures; Retry Check is GET only", async () => {
  const check = deferred();
  const get = vi.fn().mockResolvedValueOnce(response([home, office])).mockRejectedValueOnce(new Error("offline"))
    .mockImplementationOnce(() => check.promise).mockResolvedValueOnce(response([{ ...home, is_default: true }]));
  const { api, makeDefault, saveRequest } = setup({ get, defaultRequest: vi.fn().mockRejectedValue(error(500)) });
  await fill(); submit(); await screen.findByText("Unable to verify default status.");
  expect(localStorage.getItem("token")).toBe("default-token");
  expect(readTelegramCheckoutDraft()).toEqual({ ...choices, customerId: 28 });
  fireEvent.click(screen.getByRole("button", { name: "Retry Check" }));
  expect(screen.getByText("Checking default status...")).toBeInTheDocument();
  await act(async () => check.resolve(response({ malformed: true })));
  await screen.findByRole("button", { name: "Retry Check" });
  fireEvent.click(screen.getByRole("button", { name: "Retry Check" })); await screen.findByText(/Destination:/);
  expect(get).toHaveBeenCalledTimes(4); expect(makeDefault).toHaveBeenCalledOnce(); expect(saveRequest).toHaveBeenCalledOnce(); assertSafe(api);
});

it("shows unavailable when reconciliation no longer contains the saved address", async () => {
  const get = vi.fn().mockResolvedValueOnce(response([home, office])).mockResolvedValueOnce(response([office]));
  const { makeDefault, saveRequest } = setup({ get, defaultRequest: vi.fn().mockRejectedValue(new Error("offline")) });
  await fill(); submit(); await screen.findByText("This address is no longer available. Go back to choose another address.");
  expect(makeDefault).toHaveBeenCalledOnce(); expect(saveRequest).toHaveBeenCalledOnce();
});

it.each([401, 403, 404, 429])("handles default HTTP %s safely without reconciliation or resaving", async status => {
  const { api, saveRequest } = setup({ defaultRequest: vi.fn().mockRejectedValue(error(status)) }); await fill(); submit();
  await screen.findByText(status === 401 ? "Please sign in to BBS again." : status === 429 ? "Too many requests. Please try again shortly." : "This address is no longer available. Go back to choose another address.");
  expect(screen.queryByText("Private exception detail")).not.toBeInTheDocument();
  expect(screen.queryByText("Website login forbidden")).not.toBeInTheDocument();
  expect(api.get).toHaveBeenCalledOnce(); expect(saveRequest).toHaveBeenCalledOnce();
  if (status === 401) expect(screen.getByRole("link", { name: "Return to Mini App" })).toHaveAttribute("href", "/telegram-app");
  expect(localStorage.getItem("token")).toBe(status === 401 ? null : "default-token");
  expect(getTelegramSessionUser()).toEqual(status === 401 ? null : user);
  if (status === 429) expect(screen.getByRole("button", { name: "Retry Set Default" })).toBeInTheDocument();
  assertSafe(api);
});

it("refetches the selector default badge while keeping Office explicitly selected", async () => {
  const get = vi.fn().mockResolvedValueOnce(response([home, office])).mockResolvedValue(response([{ ...home, is_default: true }, { ...office, is_default: false }]));
  const { api } = setup({ get, selector: true }); await fill(); submit();
  const homeCard = await screen.findByRole("button", { name: /^Recipient/ });
  const officeCard = screen.getByRole("button", { name: /^Office Recipient/ });
  expect(within(homeCard).getByText("Default")).toBeInTheDocument();
  expect(homeCard).toHaveAttribute("aria-pressed", "false"); expect(officeCard).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByRole("button", { name: /Set Default|Delete|Continue/ })).not.toBeInTheDocument();
  expect(readTelegramCheckoutDraft()).toEqual({ ...choices, customerId: 28 }); assertSafe(api);
});

it.each(["before save", "after save"])("Back %s sends no further mutations", async stage => {
  const { api, saveRequest, makeDefault } = setup({ defaultRequest: vi.fn().mockRejectedValue(error(422)) }); await fill();
  if (stage === "after save") { submit(); await screen.findByRole("button", { name: "Retry Set Default" }); }
  fireEvent.click(screen.getByRole("link", { name: /Back to Shipping Address/ }));
  await screen.findByText("Destination: /telegram-app/checkout/shipping-address");
  expect(saveRequest).toHaveBeenCalledTimes(stage === "after save" ? 1 : 0); expect(makeDefault).toHaveBeenCalledTimes(stage === "after save" ? 1 : 0);
  expect(readTelegramCheckoutDraft()).toEqual({ ...choices, customerId: 28 }); assertSafe(api);
});

it("blocks default retry after a Telegram account switch", async () => {
  const { webApp, makeDefault, saveRequest } = setup({ defaultRequest: vi.fn().mockRejectedValue(error(422)) }); await fill(); submit();
  await screen.findByRole("button", { name: "Retry Set Default" });
  webApp.initData = "other-launch";
  fireEvent.click(screen.getByRole("button", { name: "Retry Set Default" }));
  await screen.findByText("Please sign in to BBS again.");
  expect(makeDefault).toHaveBeenCalledOnce(); expect(saveRequest).toHaveBeenCalledOnce();
});

it("ignores a late default response after leaving the form", async () => {
  const pending = deferred(); const { makeDefault } = setup({ defaultRequest: vi.fn(() => pending.promise) }); await fill(); submit();
  await waitFor(() => expect(makeDefault).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByRole("link", { name: /Back to Shipping Address/ }));
  await act(async () => pending.resolve(response([{ ...home, is_default: true }])));
  expect(screen.getByText("Destination: /telegram-app/checkout/shipping-address")).toBeInTheDocument();
  expect(readTelegramCheckoutDraft()).toEqual({ ...choices, customerId: 28 });
});

it("creates with an internal compatibility label without exposing label controls", async () => {
  const { saveRequest, api } = setup({ create: true }); await fill(true, false);
  expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  expect(screen.queryByText("Address Label")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Recipient Name")).toBeRequired();
  submit(); await screen.findByText("Destination: /telegram-app/checkout");
  expect(saveRequest.mock.calls[0][0]).toMatchObject({ label: "Home", recipient_name: created.recipient_name });
  expect(Object.keys(saveRequest.mock.calls[0][0]).sort()).toEqual(Object.keys(emptyAddress()).sort()); assertSafe(api);
});

it.each(["Home", "Office", "Grandparents' house"])("preserves historical edit label %s without rendering it", async label => {
  const { api } = setup({ addresses: [{ ...home, label }, office] });
  await screen.findByRole("button", { name: "Save Changes" });
  expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Custom Label")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Recipient Name"), { target: { value: "Edited recipient" } });
  submit(); await screen.findByText("Destination: /telegram-app/checkout/shipping-address");
  expect(api.patch.mock.calls[0][1]).toMatchObject({ label, recipient_name: "Edited recipient" });
});

it("only commits the fourth location step and PATCHes the exact selected codes", async () => {
  const { api } = setup(); await screen.findByRole("button", { name: "Save Changes" });
  const trigger = screen.getByRole("button", { name: /Address Information/ });
  const original = addressLabels(home, "EN").join(" / ");
  expect(trigger).toHaveTextContent(original);
  fireEvent.click(trigger);
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByRole("button", { name: getLocationLabel(addressOptions(home)[0].find(option => option.code === home.province_code), "EN"), exact: true })).toHaveAttribute("aria-pressed", "true");
  const codes = {};
  const stepNames = ["Province", "District/Khan", "Commune/Sangkat", "Village"];
  for (const [index, field] of locationFields.entries()) {
    expect(dialog.getByRole("heading", { name: stepNames[index] })).toBeInTheDocument();
    const options = addressOptions(codes)[index];
    const option = index === 0 ? options.find(item => item.code !== home.province_code) : options[0];
    codes[field] = option.code;
    fireEvent.click(dialog.getByRole("button", { name: getLocationLabel(option, "EN"), exact: true }));
    if (index < 3) expect(trigger).toHaveTextContent(original);
  }
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(trigger).toHaveTextContent(addressLabels(codes, "EN").join(" / "));
  submit(); await screen.findByText(/Destination:/);
  expect(api.patch.mock.calls[0][1]).toMatchObject(codes); assertSafe(api);
});

it.each([0, 1, 2])("changing location parent %s clears dependent draft steps; cancelling retains committed codes", async index => {
  const { api } = setup(); await screen.findByRole("button", { name: "Save Changes" });
  fireEvent.click(screen.getByRole("button", { name: /Address Information/ }));
  const dialog = within(screen.getByRole("dialog"));
  const steps = ["Province", "District/Khan", "Commune/Sangkat", "Village"];
  fireEvent.click(dialog.getByRole("button", { name: steps[index], exact: true }));
  const option = addressOptions(home)[index].find(item => item.code !== home[locationFields[index]]);
  fireEvent.click(dialog.getByRole("button", { name: getLocationLabel(option, "EN"), exact: true }));
  expect(dialog.getByRole("heading", { name: steps[index + 1] })).toBeInTheDocument();
  expect(screen.getByRole("dialog").querySelectorAll('.shipping-location-options [aria-pressed="true"]')).toHaveLength(0);
  for (const step of steps.slice(index + 2)) expect(dialog.getByRole("button", { name: step, exact: true })).toBeDisabled();
  fireEvent.click(dialog.getByRole("button", { name: "Close", exact: true }));
  expect(screen.getByRole("button", { name: /Address Information/ })).toHaveTextContent(addressLabels(home, "EN").join(" / "));
  submit(); await screen.findByText(/Destination:/);
  expect(api.patch.mock.calls[0][1]).toMatchObject(Object.fromEntries(locationFields.map(field => [field, home[field]])));
});

it("does not save an incomplete create location and exposes its validation error accessibly", async () => {
  const { saveRequest } = setup({ create: true }); await screen.findByRole("button", { name: "Save Address" });
  fireEvent.change(screen.getByLabelText("Recipient Name"), { target: { value: "Recipient" } });
  fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "012345678" } });
  const trigger = screen.getByRole("button", { name: /Address Information/ });
  expect(trigger).toHaveTextContent("Select Address"); fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("button", { name: "Banteay Meanchey Province", exact: true }));
  fireEvent.click(screen.getByRole("button", { name: "Close", exact: true })); submit();
  await screen.findByText("Choose a valid province, district, commune and village.");
  expect(trigger).toHaveAttribute("aria-invalid", "true"); expect(trigger).toHaveAttribute("aria-describedby", "saved-address-error");
  expect(saveRequest).not.toHaveBeenCalled();
});

it("keeps the portaled picker inside the live Telegram theme and cancels with Escape", async () => {
  const { webApp } = setup(); await screen.findByRole("button", { name: "Save Changes" });
  fireEvent.click(screen.getByRole("button", { name: /Address Information/ }));
  const modal = screen.getByRole("dialog");
  expect(modal.closest("main")).toBe(screen.getByRole("main"));
  expect(modal.closest("[data-telegram-theme]")).toHaveAttribute("data-telegram-theme", "dark");
  const changed = webApp.onEvent.mock.calls.find(([name]) => name === "themeChanged")[1];
  act(() => { webApp.colorScheme = "light"; changed(); });
  expect(modal.closest("[data-telegram-theme]")).toHaveAttribute("data-telegram-theme", "light");
  fireEvent(modal, new Event("cancel", { bubbles: false, cancelable: true }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Address Information/ })).toHaveTextContent(addressLabels(home, "EN").join(" / "));
});

it.each([true, false])("keeps create=%s form fields, canonical labels and location codes through language changes", async create => {
  const { api, saveRequest } = setup({ create });
  await fill(create, false);
  const originalDraft = readTelegramCheckoutDraft();
  const main = screen.getByRole("main");
  const requests = [api.get.mock.calls.length, api.post.mock.calls.length, api.patch.mock.calls.length];
  for (const code of ["EN", "KH", "CN"]) {
    changeLanguage(code); const t = langData[code];
    expect(screen.getByRole("heading", { name: create ? t.addressPolish.create : t.shippingAddressFlow.edit })).toBeInTheDocument();
    expect(screen.queryByText(t.savedAddresses.label)).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.getByLabelText(t.savedAddresses.recipient_name)).toHaveValue(home.recipient_name);
    expect(screen.getByLabelText(t.phone)).toHaveValue("12345678");
    expect(screen.getByLabelText(t.savedAddresses.telegram_facebook)).toHaveValue(home.telegram_facebook);
    expect(screen.getByLabelText(t.addressDetail)).toHaveValue(home.address_detail);
    expect(screen.getByRole("checkbox", { name: t.savedAddresses.setDefault })).not.toBeChecked();
    expect(screen.getByRole("button", { name: new RegExp(t.shippingAddressFlow.addressInformation) })).toHaveTextContent(addressLabels(home, code).join(" / "));
    expect(screen.getByRole("main")).toBe(main); expect(main).toHaveAttribute("data-telegram-theme", "dark");
    expect(readTelegramCheckoutDraft()).toEqual(originalDraft);
  }
  expect([api.get.mock.calls.length, api.post.mock.calls.length, api.patch.mock.calls.length]).toEqual(requests);
  fireEvent.submit(screen.getByRole("form", { name: langData.CN.shippingAddress }));
  await screen.findByText(/Destination:/);
  expect(saveRequest).toHaveBeenCalledTimes(1);
  expect(saveRequest.mock.calls[0][0]).toEqual({ label: "Home", recipient_name: home.recipient_name, phone: home.phone,
    telegram_facebook: home.telegram_facebook, address_detail: home.address_detail,
    province_code: home.province_code, district_code: home.district_code, commune_code: home.commune_code, village_code: home.village_code });
});

it.each(["EN", "KH", "CN"].flatMap(lang => ["Home", "Office"].flatMap(label => [true, false].map(create => ({ lang, label, create })))))("submits canonical $label for create=$create in $lang", async ({ lang, label, create }) => {
    const { saveRequest } = setup({ create, addresses: [{ ...home, label }, office] }); await fill(create, false);
    changeLanguage(lang); const t = langData[lang];
    expect(screen.queryByText(t.savedAddresses.label)).not.toBeInTheDocument();
    fireEvent.submit(screen.getByRole("form", { name: t.shippingAddress }));
    await screen.findByText(/Destination:/);
    expect(saveRequest).toHaveBeenCalledTimes(1);
    expect(saveRequest.mock.calls[0][0]).toMatchObject({ label: create ? "Home" : label, province_code: "01", district_code: "0102", commune_code: "010201", village_code: "01020101" });
  });

it("translates the open location picker without resetting its draft choices or closing it", async () => {
  setup(); await fill(false, false);
  fireEvent.click(screen.getByRole("button", { name: /Address Information/ }));
  const element = screen.getByRole("dialog");
  const province = addressOptions(home)[0].find(option => option.code !== home.province_code);
  fireEvent.click(within(element).getByRole("button", { name: getLocationLabel(province, "EN"), exact: true }));
  const draft = { ...emptyAddress(), province_code: province.code };
  const district = addressOptions(draft)[1][0];
  for (const code of ["KH", "CN"]) {
    changeLanguage(code); const t = langData[code];
    expect(screen.getByRole("dialog")).toBe(element);
    expect(within(element).getByRole("heading", { name: t.districtKhan })).toBeInTheDocument();
    expect(within(element).getByRole("button", { name: getLocationLabel(district, code), exact: true })).toBeInTheDocument();
    expect(within(element).getByRole("button", { name: t.close })).toBeInTheDocument();
  }
  fireEvent.click(within(element).getByRole("button", { name: getLocationLabel(district, "CN"), exact: true }));
  draft.district_code = district.code;
  for (const index of [2, 3]) {
    const option = addressOptions(draft)[index][0];
    fireEvent.click(within(element).getByRole("button", { name: getLocationLabel(option, "CN"), exact: true }));
    draft[locationFields[index]] = option.code;
  }
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: new RegExp(langData.CN.shippingAddressFlow.addressInformation) })).toHaveTextContent(addressLabels(draft, "CN").join(" / "));
});

it("preserves completed save and default-only recovery while translating pending and error outcomes", async () => {
  const pending = deferred();
  const makeDefault = vi.fn().mockRejectedValueOnce(error(422)).mockImplementationOnce(() => pending.promise);
  const { api, saveRequest } = setup({ defaultRequest: makeDefault });
  await fill(); submit();
  await screen.findByText(langData.EN.addressDefaultFailed);
  const counts = [api.get.mock.calls.length, api.post.mock.calls.length, api.patch.mock.calls.length];
  for (const code of ["KH", "CN"]) {
    changeLanguage(code); const t = langData[code];
    expect(screen.getByText(t.addressDefaultFailed)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t.retrySetDefault })).toBeEnabled();
    expect(screen.getByLabelText(t.savedAddresses.recipient_name)).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: t.savedAddresses.setDefault })).toBeChecked();
  }
  expect([api.get.mock.calls.length, api.post.mock.calls.length, api.patch.mock.calls.length]).toEqual(counts);
  fireEvent.click(screen.getByRole("button", { name: langData.CN.retrySetDefault }));
  await screen.findByText(langData.CN.settingDefault);
  changeLanguage("KH"); expect(screen.getByText(langData.KH.settingDefault)).toBeInTheDocument();
  expect(saveRequest).toHaveBeenCalledTimes(1); expect(makeDefault).toHaveBeenCalledTimes(2);
  await act(async () => pending.resolve(response([{ ...home, is_default: true }, { ...office, is_default: false }])));
  await screen.findByText(/Destination:/);
  expect(saveRequest).toHaveBeenCalledTimes(1); assertSafe(api);
});

function setupAddressFailureStage(stage, failure) {
  const get = stage === "load" ? vi.fn(() => failure())
    : stage === "default-check" ? vi.fn().mockResolvedValueOnce(response([home, office])).mockImplementationOnce(() => failure()) : undefined;
  const save = ["create", "edit"].includes(stage) ? vi.fn(() => failure()) : undefined;
  const defaultRequest = stage === "default" ? vi.fn(() => failure())
    : stage === "default-check" ? vi.fn().mockRejectedValue(error(503)) : undefined;
  return setup({ create: stage === "create", get, save, defaultRequest });
}

it.each(["load", "create", "edit", "default", "default-check"])("invalidates matching address-form 401 at %s while retaining the scoped checkout draft", async stage => {
  localStorage.setItem("lang", "KH");
  localStorage.setItem("bbs.theme", "dark");
  const { api, webApp, saveRequest } = setupAddressFailureStage(stage, () => Promise.reject(error(401)));
  if (stage !== "load") { await fill(stage === "create"); submit(); }
  await screen.findByText("Please sign in to BBS again.");
  expect(localStorage.getItem("token")).toBeNull();
  expect(localStorage.getItem("user")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(axios.defaults.headers.common.Authorization).toBeUndefined();
  expect(readTelegramCheckoutDraft()).toBeNull();
  expect(JSON.parse(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY))).toEqual({ ...choices, customerId: user.id });
  expect(screen.queryByRole("form", { name: "Shipping Address" })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Return to Mini App" })).toHaveAttribute("href", "/telegram-app");
  expect(localStorage.getItem("lang")).toBe("KH");
  expect(localStorage.getItem("bbs.theme")).toBe("dark");
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  expect(saveRequest).toHaveBeenCalledTimes(stage === "load" ? 0 : 1);
  assertSafe(api);
  localStorage.setItem("token", "renewed-token");
  primeTelegramSessionBinding({ token: "renewed-token", initData: webApp.initData, account: user, user });
  expect(readTelegramCheckoutDraft()).toEqual({ ...choices, customerId: user.id });
});

it.each([undefined, 403, 404, 500, 502, 503])("retains address-form auth when editing fails with non-401 %s", async status => {
  const { api } = setup({ save: vi.fn().mockRejectedValue(status ? error(status) : new Error("offline")) });
  await fill(); submit();
  await screen.findByText([403, 404].includes(status) ? "This address is no longer available. Go back to choose another address." : "Unable to update addresses. Please try again.");
  expect(localStorage.getItem("token")).toBe("default-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(user);
  expect(getTelegramSessionUser()).toEqual(user);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer default-token");
  expect(readTelegramCheckoutDraft()).toEqual({ ...choices, customerId: user.id });
  assertSafe(api);
});

it.each(["load", "create", "edit", "default", "default-check"])("does not clear a newer session after an old address-form %s 401", async stage => {
  let reject;
  const { api, webApp, saveRequest, makeDefault } = setupAddressFailureStage(stage, () => new Promise((_, fail) => { reject = fail; }));
  if (stage !== "load") {
    await fill(stage === "create"); submit();
    await waitFor(() => expect(saveRequest).toHaveBeenCalledOnce());
    if (["default", "default-check"].includes(stage)) await waitFor(() => expect(makeDefault).toHaveBeenCalledOnce());
    if (stage === "default-check") await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
  } else await waitFor(() => expect(api.get).toHaveBeenCalledOnce());
  const newer = { ...user, id: 99, email: "newer@example.test" };
  localStorage.setItem("token", "newer-token");
  localStorage.setItem("user", JSON.stringify(newer));
  axios.defaults.headers.common.Authorization = "Bearer newer-token";
  primeTelegramSessionBinding({ token: "newer-token", initData: webApp.initData, account: newer, user: newer });
  const draft = saveTelegramCheckoutDraft({ deliveryNote: "New customer's note" });
  act(() => window.dispatchEvent(new Event("userChanged")));
  await act(async () => reject(error(401)));
  expect(localStorage.getItem("token")).toBe("newer-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(newer);
  expect(getTelegramSessionUser()).toEqual(newer);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer newer-token");
  expect(readTelegramCheckoutDraft()).toEqual(draft);
  assertSafe(api);
});


it.each([true, false])("keeps create=%s compact phone prefix and shared accessible sections across languages", async create => {
  const styles = document.createElement("style");
  styles.textContent = readFileSync("src/pages/telegram-mini-app.css", "utf8")
    + readFileSync("src/pages/telegram-address-create.css", "utf8");
  document.head.append(styles);
  try {
    const { api } = setup({ create }); await fill(create, false);
    const page = screen.getByRole("main");
    page.style.width = "320px";
    for (const lang of ["EN", "KH", "CN"]) {
      changeLanguage(lang); const t = langData[lang];
      const form = screen.getByRole("form", { name: t.shippingAddress });
      expect(within(form).getAllByRole("group")).toHaveLength(2);
      expect(within(form).getByRole("group", { name: t.addressInformation })).toBeInTheDocument();
      expect(within(form).getByRole("group", { name: t.shippingAddressFlow.recipientInformation })).toBeInTheDocument();
      expect(screen.queryByText(t.savedAddresses.label)).not.toBeInTheDocument();
      expect(screen.getByLabelText(t.savedAddresses.recipient_name)).toBeRequired();
      const phone = screen.getByLabelText(t.phone);
      const prefix = phone.previousElementSibling;
      expect(prefix).toHaveTextContent(/^\+855$/);
      expect(getComputedStyle(prefix).whiteSpace).toBe("nowrap");
      expect(getComputedStyle(prefix).flexShrink).toBe("0");
      expect(getComputedStyle(phone.parentElement).flexWrap).toBe("nowrap");
      expect(getComputedStyle(phone).minWidth).toBe("0px");
      expect(phone).toHaveAttribute("type", "tel");
      expect(phone).toHaveAttribute("inputmode", "numeric");
      fireEvent.change(phone, { target: { value: "098765432" } });
      expect(phone).toHaveValue("98765432");
      expect(screen.getByLabelText(t.addressDetail)).toHaveAttribute("rows", "2");
      expect(getComputedStyle(screen.getByLabelText(t.addressDetail)).resize).toBe("vertical");
      expect(getComputedStyle(screen.getByRole("checkbox")).width).toBe("18px");
      const back = screen.getByRole("link", { name: t.backToShippingAddress });
      expect(back).toHaveAttribute("href", "/telegram-app/checkout/shipping-address");
      expect(getComputedStyle(back).textDecoration).toBe("none");
      expect(getComputedStyle(back).minHeight).toBe("44px");
      const save = screen.getByRole("button", { name: create ? t.savedAddresses.save : t.addressPolish.saveChanges });
      expect(getComputedStyle(save).minHeight).toBe("48px");
      expect(save.querySelector(".bi-check2")).toHaveAttribute("aria-hidden", "true");
    }
    expect(getComputedStyle(page).minHeight).toBe("0px");
    fireEvent.click(screen.getByRole("link", { name: langData.CN.backToShippingAddress }));
    expect(screen.getByText("Destination: /telegram-app/checkout/shipping-address")).toBeInTheDocument();
    expect(api.patch).not.toHaveBeenCalled();
    expect(api.post.mock.calls.some(([url]) => url === "/me/addresses")).toBe(false);
  } finally { styles.remove(); }
});
