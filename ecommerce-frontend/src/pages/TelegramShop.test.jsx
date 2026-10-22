// @vitest-environment jsdom
import { selectTelegramLanguage } from "../testUtils/telegramLanguage";
import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import langData from "../lang";
import { act, cleanup, waitFor, fireEvent, render as testingRender, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import axios from "axios";
import { clearTelegramSessionBinding, getTelegramSessionGeneration, getTelegramSessionUser, primeTelegramSessionBinding, invalidateTelegramSessionIfCurrent, trackTelegramMutation, beginTelegramAccountTransition } from "../utils/telegramSession";
import { clearTelegramCheckoutDraft, readTelegramCheckoutDraft, saveTelegramCheckoutDraft, TELEGRAM_CHECKOUT_DRAFT_KEY } from "../utils/telegramCheckoutDraft";
import { MemoryRouter, Routes, Route, useLocation, useNavigationType } from "react-router-dom";
import TelegramActivationLayout from "../components/TelegramActivationLayout";

function MiniAppLayout() {
  const [lang, setLang] = useState("EN");
  return <TelegramActivationLayout lang={lang} setLang={setLang} />;
}
function EntryDestination() {
  const location = useLocation();
  const navigation = useNavigationType();
  return <><p>Telegram entry destination</p><p data-testid="logout-outcome">{location.state?.telegramLogout}</p><p data-testid="navigation-kind">{navigation}</p></>;
}
function CurrentRoute() {
  const location = useLocation();
  return <span data-testid="current-route">{location.pathname}</span>;
}
const render = (ui) => {
  if (!localStorage.getItem("lang")) localStorage.setItem("lang", "EN");
  return testingRender(<MemoryRouter initialEntries={["/telegram-app/shop"]}><Routes><Route element={<MiniAppLayout />}>
  <Route path="/telegram-app" element={<EntryDestination />} /><Route path="/telegram-app/shop" element={ui} />
  <Route path="/telegram-app/payment/:merchantTranId" element={<p>Telegram payment destination</p>} /><Route path="/telegram-app/cart" element={<p>Telegram cart destination</p>} />
  <Route path="/telegram-app/orders" element={<p>Telegram orders destination</p>} /><Route path="/telegram-app/product/:id" element={<p>Telegram detail destination</p>} />
</Route></Routes><CurrentRoute /></MemoryRouter>);
};
import TelegramShop from "./TelegramShop";

vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn(), post: vi.fn() } }));
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function showModal() { this.setAttribute("open", ""); });
  HTMLDialogElement.prototype.close = vi.fn(function close() { this.removeAttribute("open"); });
});
afterEach(() => { cleanup(); clearTelegramCheckoutDraft(); clearTelegramSessionBinding(); localStorage.clear(); sessionStorage.clear(); delete axios.defaults.headers.common.Authorization; vi.clearAllMocks(); delete window.Telegram; });
const products = [
  { id: 1, name: "Blue Shoe", category_id: 1, is_active: true, selling_price: 20, original_price: 25, image_url: "/storage/shoe.jpg" },
  { id: 2, name: "Red Shoe", category_id: 1, is_active: true, selling_price: 10 },
  { id: 3, name: "Blue Hat", category_id: 2, is_active: true, selling_price: 5 },
  { id: 4, name: "Hidden", is_active: false, selling_price: 1 },
];
const categories = [{ id: 1, name: "Shoes" }, { id: 2, name: "Hats" }];
const grid = () => within(document.querySelector(".telegram-shop__grid") || document.createElement("div"));
const findGridProduct = name => waitFor(() => grid().getByText(name));
function mockCatalog(items = products) {
  const get = vi.fn((url) => Promise.resolve({ data: url === "/products" ? items : categories }));
  axios.create.mockReturnValue({ get });
  return get;
}
function accountButton(code = "EN", name = langData[code].account) {
  const sessionName = getTelegramSessionUser()?.name;
  const accessibleName = name === langData[code].account && sessionName ? sessionName : name;
  return screen.getByRole("button", { name: accessibleName });
}
function accountPanel(code = "EN") {
  const id = accountButton(code).getAttribute("aria-controls");
  expect(id).toBeTruthy();
  return document.getElementById(id);
}
function openAccount(code = "EN") {
  const button = accountButton(code);
  if (button.getAttribute("aria-expanded") !== "true") fireEvent.click(button);
  expect(button).toHaveAttribute("aria-expanded", "true");
  return accountPanel(code);
}
function getSignOut(code = "EN") {
  return within(openAccount(code)).getByRole("button", { name: langData[code].telegramSignOut });
}
async function findSignOut(code = "EN") {
  return within(openAccount(code)).findByRole("button", { name: langData[code].telegramSignOut });
}
it("loads public catalog, renders cards and excludes inactive/admin/cart actions", async () => {
  const get = mockCatalog();
  render(<TelegramShop />);
  expect(screen.getByText("Loading products...")).toBeInTheDocument();
  await findGridProduct("Blue Shoe");
  expect(grid().getByText("$20.00")).toBeInTheDocument();
  expect(grid().getByText("$25.00")).toBeInTheDocument();
  expect(grid().getByText("-20%")).toBeInTheDocument();
  expect(screen.queryByText("Hidden")).not.toBeInTheDocument();
  expect(screen.getAllByRole("article")).toHaveLength(3);
  expect(screen.queryByRole("button", { name: /cart|buy|edit|delete/i })).not.toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toEqual(["/products", "/categories"]);
  expect(axios.create).toHaveBeenCalledWith(expect.objectContaining({ headers: { Authorization: null } }));
  fireEvent.error(grid().getByAltText("Blue Shoe"));
  expect(screen.getAllByLabelText("No product image")).toHaveLength(3);
});
it("shows the localized Blue Boy brand in the shared header and updates when language changes", async () => {
  mockCatalog();
  render(<TelegramShop />);
  await findGridProduct("Blue Shoe");

  const header = document.querySelector(".telegram-mini-app-header");
  const language = within(header).getByRole("combobox");
  for (const [code, label] of [["EN", "Blue Boy"], ["KH", "ប៊្លូ ប៊យ"], ["CN", "Blue Boy"]]) {
    selectTelegramLanguage(code, language);
    const brand = within(header).getByRole("link", { name: langData[code].blueBoyShop });
    expect(brand.querySelector(".telegram-mini-app-header__mark .bi-shop")).toBeInTheDocument();
    expect(brand.querySelector(".telegram-mini-app-header__brand-name")).toHaveTextContent(label);
  }
});
it("combines trimmed case-insensitive search and categories without refetching", async () => {
  const get = mockCatalog();
  render(<TelegramShop />);
  await findGridProduct("Blue Shoe");
  fireEvent.change(screen.getByLabelText("Search Products"), { target: { value: "  BLUE  " } });
  expect(screen.queryByText("Red Shoe")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Hats" }));
  expect(grid().queryByText("Blue Shoe")).not.toBeInTheDocument();
  expect(screen.getByText("Blue Hat")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "All" }));
  expect(grid().getByText("Blue Shoe")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Search Products"), { target: { value: "missing" } });
  expect(screen.getByText(/No products found/)).toBeInTheDocument();
  expect(get).toHaveBeenCalledTimes(2);
});
it("shows errors and actually refetches on Retry", async () => {
  const get = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ data: categories })
    .mockResolvedValueOnce({ data: products }).mockResolvedValueOnce({ data: categories });
  axios.create.mockReturnValue({ get });
  render(<TelegramShop />);
  await screen.findByText(langData.EN.failedToLoadProducts);
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await findGridProduct("Blue Shoe");
  expect(get).toHaveBeenCalledTimes(4);
});
it("shows empty catalog state", async () => {
  mockCatalog([]);
  render(<TelegramShop />);
  expect(await screen.findByText("No products found.")).toBeInTheDocument();
});

it("product card links to Telegram detail", async () => {
  mockCatalog();
  render(<TelegramShop />);
  await findGridProduct("Blue Shoe");
  const link = grid().getByRole("link", { name: /Blue Shoe/ });
  expect(link).toHaveAttribute("href", "/telegram-app/product/1");
  fireEvent.click(link);
  expect(screen.getByText("Telegram detail destination")).toBeInTheDocument();
});

it("Cart entry opens Telegram cart", async () => {
  mockCatalog(); render(<TelegramShop />);
  await findGridProduct("Blue Shoe");
  fireEvent.click(screen.getByRole("link", { name: "Cart" }));
  expect(screen.getByText("Telegram cart destination")).toBeInTheDocument();
});

it("My Orders entry navigates within the Mini App without extra requests", async () => {
  const { get, post } = recoverySetup(null);
  await findGridProduct("Blue Shoe");
  await findSignOut();
  const requests = [get.mock.calls.length, post.mock.calls.length];
  const link = screen.getByRole("link", { name: "My Orders" });
  expect(link).toHaveAttribute("href", "/telegram-app/orders");
  fireEvent.click(link);
  expect(screen.getByText("Telegram orders destination")).toBeInTheDocument();
  expect([get.mock.calls.length, post.mock.calls.length]).toEqual(requests);
  expect(screen.getByTestId("current-route")).toHaveTextContent("/telegram-app/orders");
});

function recoverySetup(payment, { failure, mismatch = false, recovery, logout, cart = [], theme = "dark", verifiedUser } = {}) {
  localStorage.setItem("token", "shop-token");
  window.Telegram = { WebApp: { platform: "ios", initData: "launch", colorScheme: theme, ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  const get = vi.fn(url => {
    if (url === "/products") return Promise.resolve({ data: products });
    if (url === "/categories") return Promise.resolve({ data: categories });
    if (url === "/me") return Promise.resolve({ data: { email: mismatch ? "other@test.com" : "customer@test.com", role: "customer" } });
    if (url === "/cart") return typeof cart === "function" ? cart() : Promise.resolve({ data: cart });
    if (recovery) return recovery();
    if (failure) return Promise.reject(failure);
    return Promise.resolve({ data: { recoverable_payment: payment } });
  });
  const post = vi.fn(url => url === "/logout"
    ? logout ? logout() : Promise.resolve({ status: 200, data: { message: "Logged out" } })
    : Promise.resolve({ data: { restored: !mismatch, user: verifiedUser || { id: 28, name: "Customer BBS", role: "customer", email: "customer@test.com" } } }));
  const remove = vi.fn();
  axios.create.mockReturnValue({ get, post, delete: remove });
  const view = render(<TelegramShop />);
  return { get, post, remove, ...view };
}
const pending = { order_id: 134, merchant_tran_id: "BBS2609291016021TIPO", amount: "28.00", currency: "USD", status: "pending", expires_at: "2000-01-01T00:00:00Z" };
it.each([null, ...["pending", "processing", "expired", "declined", "cancelled", "failed"].map(status => ({ ...pending, status }))])("Shop never fetches or renders recoverable payment %j", async payment => {
  const { get, post, remove } = recoverySetup(payment);
  await findGridProduct("Blue Shoe"); await findSignOut();
  expect(document.querySelector(".telegram-shop__pending-payment")).toBeNull();
  expect(document.querySelector('a[href^="/telegram-app/payment/"]')).toBeNull();
  expect(screen.queryByText(/Order #134|Payment needs review|Pending Payment|Payment QR Expired/)).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "My Orders" })).toHaveAttribute("href", "/telegram-app/orders");
  expect(get.mock.calls.map(([url]) => url).sort()).toEqual(["/cart", "/categories", "/products"]);
  expect(post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session"]);
  expect(remove).not.toHaveBeenCalled();
  expect(screen.getByLabelText(langData.EN.searchProducts)).toBeInTheDocument();
  const header = document.querySelector(".telegram-mini-app-header");
  expect(header.nextElementSibling).not.toHaveClass("telegram-shop__pending-payment");
});

it("switches all browsing labels and known categories live without refetch or filter/theme reset", async () => {
  const known = ["Men's Clothes", "Men's Shoes", "Men's Accessories"];
  const get = vi.fn(url => Promise.resolve({ data: url === "/products" ? products : [
    ...known.map((name, i) => ({ id: i + 1, name })), { id: 99, name: "Custom DB category" },
  ] }));
  const post = vi.fn();
  axios.create.mockReturnValue({ get, post });
  window.Telegram = { WebApp: { platform: "ios", colorScheme: "dark", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  render(<TelegramShop />);
  await findGridProduct("Blue Shoe");
  fireEvent.change(screen.getByLabelText(langData.EN.searchProducts), { target: { value: "Blue" } });
  fireEvent.click(screen.getByRole("button", { name: langData.EN.categoryMensClothes }));
  const main = screen.getByRole("main");
  for (const code of ["EN", "KH", "CN"]) {
    selectTelegramLanguage(code, screen.getByRole("combobox"));
    const t = langData[code];
    expect(screen.getByLabelText(t.searchProducts)).toHaveValue("Blue");
    expect(accountButton(code)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: t.cart })).toHaveAttribute("href", "/telegram-app/cart");
    expect(screen.getByRole("button", { name: t.categoryMensClothes })).toHaveAttribute("aria-pressed", "true");
    for (const key of ["categoryMensShoes", "categoryMensAccessories", "all"]) expect(screen.getByRole("button", { name: t[key] })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Custom DB category" })).toBeInTheDocument();
    expect(grid().getByRole("heading", { name: "Blue Shoe" })).toBeInTheDocument();
    expect(screen.queryByText("Blue Hat")).not.toBeInTheDocument();
    expect(screen.getByRole("main")).toBe(main);
    expect(main).toHaveAttribute("data-telegram-theme", "dark");
  }
  expect(get).toHaveBeenCalledTimes(2); expect(post).not.toHaveBeenCalled();
  expect(window.Telegram.WebApp.ready).toHaveBeenCalledTimes(1);
});

it("omits historical notices in every language without refetching", async () => {
  const { get, post } = recoverySetup({ ...pending, expires_at: null });
  await findSignOut();
  await act(async () => {});
  const requests = [get.mock.calls.length, post.mock.calls.length];
  for (const code of ["EN", "KH", "CN"]) {
    selectTelegramLanguage(code, screen.getByRole("combobox"));
    expect(screen.queryByText(langData[code].historicalPaymentReview)).not.toBeInTheDocument();
    expect(screen.queryByText(langData[code].historicalPaymentNotice)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: langData[code].resumePayment })).not.toBeInTheDocument();
  }
  expect([get.mock.calls.length, post.mock.calls.length]).toEqual(requests);
});

it("shows public Account actions for public browsing and an unverified stored token", async () => {
  mockCatalog();
  const view = render(<TelegramShop />);
  await findGridProduct("Blue Shoe");
  openAccount();
  expect(screen.queryByRole("button", { name: langData.EN.telegramSignOut })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: langData.EN.telegramContinueToBbs })).toHaveAttribute("href", "/telegram-app");
  view.unmount();
  recoverySetup(pending, { mismatch: true });
  await findGridProduct("Blue Shoe"); await act(async () => {});
  openAccount();
  expect(screen.queryByRole("button", { name: langData.EN.telegramSignOut })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: langData.EN.telegramContinueToBbs })).toHaveAttribute("href", "/telegram-app");
});

it.each(["empty", "offline", "pending"])("offers Sign Out in Account as soon as verified even when recovery is %s", async mode => {
  let resolve;
  const recovery = mode === "pending" ? () => new Promise(done => { resolve = done; }) : undefined;
  const api = recoverySetup(null, { recovery, failure: mode === "offline" ? new Error("offline") : undefined });
  expect(await findSignOut()).toBeEnabled();
  expect(getTelegramSessionUser()?.id).toBe(28);
  expect(grid().getByText("Blue Shoe")).toBeInTheDocument();
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session"]);
  if (resolve) await act(async () => resolve({ data: { recoverable_payment: null } }));
});

it.each(["EN", "KH", "CN"])("signs out from Shop in %s with one request, draft cleanup, preserved preferences, and replace navigation", async code => {
  let resolve;
  const api = recoverySetup(pending, { logout: () => new Promise(done => { resolve = done; }) });
  await findGridProduct("Blue Shoe"); await waitFor(() => expect(getTelegramSessionUser()?.id).toBe(28));
  localStorage.setItem("bbs.theme", "dark");
  localStorage.setItem("cart", JSON.stringify([{ id: 99, quantity: 2 }]));
  selectTelegramLanguage(code, screen.getByRole("combobox"));
  saveTelegramCheckoutDraft({ selectedAddressId: 12, shippingMethod: "J&T Express", deliveryLocation: "Private branch", deliveryNote: "Private note", paymentMethod: "ABA" });
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).not.toBeNull();
  fireEvent.click(getSignOut(code));
  const dialog = screen.getByRole("dialog", { name: langData[code].telegramLogoutConfirmTitle });
  expect(api.post.mock.calls.filter(([url]) => url === "/logout")).toHaveLength(0);
  const confirm = within(dialog).getByRole("button", { name: langData[code].telegramSignOut });
  fireEvent.click(confirm); fireEvent.click(confirm);
  await waitFor(() => expect(api.post.mock.calls.filter(([url]) => url === "/logout")).toHaveLength(1));
  expect(within(dialog).getByRole("button", { name: langData[code].telegramSigningOut })).toBeDisabled();
  expect(within(dialog).getByRole("button", { name: langData[code].cancel })).toBeDisabled();
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  expect(api.post).toHaveBeenCalledWith("/logout", {}, expect.objectContaining({ headers: { Authorization: "Bearer shop-token" } }));
  expect(axios.post).not.toHaveBeenCalled();
  await act(async () => resolve({ status: 200, data: { message: "Logged out" } }));
  expect(await screen.findByText("Telegram entry destination")).toBeInTheDocument();
  expect(screen.getByTestId("navigation-kind")).toHaveTextContent("REPLACE");
  expect(screen.getByTestId("logout-outcome")).toHaveTextContent("confirmed");
  expect(screen.queryByText("Order #134")).not.toBeInTheDocument();
  expect(localStorage.getItem("token")).toBeNull();
  expect(localStorage.getItem("user")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
  expect(readTelegramCheckoutDraft()).toBeNull();
  expect(localStorage.getItem("lang")).toBe(code);
  expect(localStorage.getItem("bbs.theme")).toBe("dark");
  expect(JSON.parse(localStorage.getItem("cart"))).toEqual([{ id: 99, quantity: 2 }]);
  expect(window.Telegram.WebApp.colorScheme).toBe("dark");
  expect(api.remove).not.toHaveBeenCalled();
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session", "/logout"]);
});

it.each([
  [401, "unusable"],
  [500, "unconfirmed"],
  [null, "unconfirmed"],
])("keeps Shop logout failure %s inside Telegram with outcome %s", async (status, outcome) => {
  const failure = status ? { response: { status } } : new Error("offline");
  const api = recoverySetup(null, { logout: () => Promise.reject(failure) });
  fireEvent.click(await findSignOut());
  fireEvent.click(within(screen.getByRole("dialog", { name: langData.EN.telegramLogoutConfirmTitle })).getByRole("button", { name: langData.EN.telegramSignOut }));
  expect(await screen.findByText("Telegram entry destination")).toBeInTheDocument();
  expect(screen.getByTestId("navigation-kind")).toHaveTextContent("REPLACE");
  expect(screen.getByTestId("logout-outcome")).toHaveTextContent(outcome);
  expect(localStorage.getItem("token")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(api.remove).not.toHaveBeenCalled();
  expect(axios.post).not.toHaveBeenCalled();
});

it.each(["userChanged", "storage", "focus", "visibilitychange"])("removes customer account actions on %s session mismatch while public browsing remains", async eventName => {
  const api = recoverySetup(pending);
  await findGridProduct("Blue Shoe"); await waitFor(() => expect(getTelegramSessionUser()?.id).toBe(28));
  const requests = api.get.mock.calls.length;
  localStorage.removeItem("token");
  clearTelegramSessionBinding();
  act(() => (eventName === "visibilitychange" ? document : window).dispatchEvent(new Event(eventName)));
  expect(screen.queryByText("Pending Payment")).not.toBeInTheDocument();
  expect(screen.queryByText("Order #134")).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: langData.EN.resumePayment })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: langData.EN.telegramSignOut })).not.toBeInTheDocument();
  expect(grid().getByText("Blue Shoe")).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledTimes(requests);
  expect(api.remove).not.toHaveBeenCalled();
});

it("a late logout response cannot navigate away from or clear a newer verified Shop session", async () => {
  let resolve;
  const api = recoverySetup(pending, { logout: () => new Promise(done => { resolve = done; }) });
  await findGridProduct("Blue Shoe"); await waitFor(() => expect(getTelegramSessionUser()?.id).toBe(28));
  fireEvent.click(getSignOut());
  fireEvent.click(within(screen.getByRole("dialog", { name: langData.EN.telegramLogoutConfirmTitle })).getByRole("button", { name: langData.EN.telegramSignOut }));
  await waitFor(() => expect(api.post.mock.calls.some(([url]) => url === "/logout")).toBe(true));
  const user = { id: 42, email: "new-customer@test.com", role: "customer" };
  localStorage.setItem("token", "new-token");
  localStorage.setItem("user", JSON.stringify(user));
  primeTelegramSessionBinding({ initData: "launch", token: "new-token", account: user, user });
  saveTelegramCheckoutDraft({ deliveryNote: "New customer's note" });
  act(() => window.dispatchEvent(new Event("userChanged")));
  await act(async () => resolve({ status: 200 }));
  expect(screen.queryByText("Telegram entry destination")).not.toBeInTheDocument();
  expect(screen.queryByText("Order #134")).not.toBeInTheDocument();
  expect(grid().getByText("Blue Shoe")).toBeInTheDocument();
  expect(localStorage.getItem("token")).toBe("new-token");
  expect(getTelegramSessionUser()?.id).toBe(42);
  expect(readTelegramCheckoutDraft()?.deliveryNote).toBe("New customer's note");
  expect(api.remove).not.toHaveBeenCalled();
});


it.each(["EN", "KH", "CN"].flatMap(code => ["light", "dark"].map(theme => [code, theme])))("opens and cancels Shop logout in %s/%s without changing the session, draft, route, or recovery", async (code, theme) => {
  const api = recoverySetup(pending, { theme });
  await findGridProduct("Blue Shoe"); await waitFor(() => expect(getTelegramSessionUser()?.id).toBe(28));
  selectTelegramLanguage(code, screen.getByRole("combobox"));
  localStorage.setItem("bbs.theme", theme);
  const draft = saveTelegramCheckoutDraft({ selectedAddressId: 12, shippingMethod: "J&T Express", deliveryLocation: "Private branch", deliveryNote: "Keep this note", paymentMethod: "ABA" });
  const storedDraft = sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY);
  const storedUser = localStorage.getItem("user");
  const boundUser = getTelegramSessionUser();
  const generation = getTelegramSessionGeneration();
  const requests = [api.get.mock.calls.length, api.post.mock.calls.length];
  const main = screen.getByRole("main");
  const logout = getSignOut(code);
  fireEvent.click(logout);
  const dialog = screen.getByRole("dialog", { name: langData[code].telegramLogoutConfirmTitle });
  expect(within(dialog).getByRole("button", { name: langData[code].telegramSignOut })).toBeEnabled();
  expect(within(dialog).getByRole("button", { name: langData[code].cancel })).toBeEnabled();
  expect(api.post.mock.calls.filter(([url]) => url === "/logout")).toHaveLength(0);
  expect(screen.getByTestId("current-route")).toHaveTextContent("/telegram-app/shop");
  expect(main).toHaveAttribute("data-telegram-theme", theme);
  fireEvent.click(within(dialog).getByRole("button", { name: langData[code].cancel }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(getSignOut(code)).toBeEnabled();
  expect([api.get.mock.calls.length, api.post.mock.calls.length]).toEqual(requests);
  expect(localStorage.getItem("token")).toBe("shop-token");
  expect(localStorage.getItem("user")).toBe(storedUser);
  expect(getTelegramSessionUser()).toEqual(boundUser);
  expect(getTelegramSessionGeneration()).toBe(generation);
  expect(readTelegramCheckoutDraft()).toEqual(draft);
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBe(storedDraft);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer shop-token");
  expect(screen.getByTestId("current-route")).toHaveTextContent("/telegram-app/shop");
  expect(screen.queryByText("Telegram entry destination")).not.toBeInTheDocument();
  expect(screen.queryByText(`${langData[code].orderNumber} #134`)).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: langData[code].resumePayment })).not.toBeInTheDocument();
  expect(grid().getByText("Blue Shoe")).toBeInTheDocument();
  expect(screen.getByRole("main")).toBe(main);
  expect(main).toHaveAttribute("data-telegram-theme", theme);
  expect(localStorage.getItem("lang")).toBe(code);
  expect(localStorage.getItem("bbs.theme")).toBe(theme);
  expect(window.Telegram.WebApp.colorScheme).toBe(theme);
  expect(api.remove).not.toHaveBeenCalled();
});

it("keeps the verified Account actions in a compact, initially closed header panel without extra account requests", async () => {
  const api = recoverySetup(pending);
  await findGridProduct("Blue Shoe"); await waitFor(() => expect(getTelegramSessionUser()?.id).toBe(28));
  const header = document.querySelector(".telegram-mini-app-header");
  const account = accountButton("EN", "Customer BBS");
  const panel = accountPanel();
  expect(within(header).getByRole("link", { name: langData.EN.blueBoyShop })).toHaveAttribute("href", "/telegram-app/shop");
  expect(within(header).getByRole("combobox")).toBeInTheDocument();
  expect(within(header).getByRole("link", { name: langData.EN.cart })).toHaveAttribute("href", "/telegram-app/cart");
  expect(within(header).getByRole("button", { name: "Customer BBS" })).toBe(account);
  const language = within(header).getByRole("combobox");
  expect(language.querySelector(".bi-globe2")).not.toBeInTheDocument();
  expect(language.querySelector(".telegram-language-selector__flag")).toBeInTheDocument();
  expect(language.textContent).toBe("EN");
  expect(within(header).getByRole("link", { name: langData.EN.cart }).querySelector(".bi-bag")).toHaveAttribute("aria-hidden", "true");
  expect(account.querySelector(".bi-person-circle")).not.toBeInTheDocument();
  expect(account.querySelector(".telegram-mini-app-header__customer-avatar .bi-person-fill")).toHaveAttribute("aria-hidden", "true");
  expect(account.querySelector(".telegram-mini-app-header__customer-name")).toHaveTextContent("Customer BBS");
  expect(account).toHaveAttribute("type", "button");
  expect(account).toHaveAttribute("aria-expanded", "false");
  expect(panel).toHaveAttribute("hidden");
  expect(screen.queryByRole("button", { name: langData.EN.logout })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: langData.EN.telegramSignOut })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: langData.EN.myOrders })).not.toBeInTheDocument();
  expect(within(panel).getByText("Customer BBS")).not.toBeVisible();
  expect(within(panel).getByText("customer@test.com")).not.toBeVisible();
  const requests = [api.get.mock.calls.length, api.post.mock.calls.length];
  expect(openAccount()).toBe(panel);
  expect(panel).not.toHaveAttribute("hidden");
  expect(within(panel).getByText("Customer BBS")).toBeVisible();
  expect(within(panel).getByText("customer@test.com")).toBeVisible();
  expect(within(panel).getByText("customer@test.com")).toHaveAttribute("title", "customer@test.com");
  const identity = panel.querySelector(".telegram-mini-app-header__identity");
  expect(within(identity).queryByRole("link")).not.toBeInTheDocument();
  expect(within(identity).queryByRole("button")).not.toBeInTheDocument();
  expect(identity.querySelector(".bi-person-circle")).toHaveAttribute("aria-hidden", "true");
  expect(within(panel).getByRole("link", { name: langData.EN.myOrders })).toHaveAttribute("href", "/telegram-app/orders");
  const signOut = within(panel).getByRole("button", { name: langData.EN.telegramSignOut });
  expect(signOut).toBeEnabled();
  expect(signOut).not.toHaveClass("telegram-mini-app__login-button");
  expect(screen.queryByText("shop-token")).not.toBeInTheDocument();
  expect(screen.queryByText("28")).not.toBeInTheDocument();
  expect(screen.queryByText("customer")).not.toBeInTheDocument();
  expect(api.get.mock.calls.some(([url]) => url === "/me")).toBe(false);
  expect([api.get.mock.calls.length, api.post.mock.calls.length]).toEqual(requests);
});

it("shows the verified customer photo and keeps the actual name across language changes", async () => {
  const api = recoverySetup(pending, { verifiedUser: {
    id: 28, name: "Soem Chhunlong", role: "customer", email: "customer@test.com", profile_photo_url: "/storage/customer.jpg",
  } });
  await findGridProduct("Blue Shoe");
  const header = document.querySelector(".telegram-mini-app-header");
  const account = accountButton("EN", "Soem Chhunlong");
  const avatar = account.querySelector(".telegram-mini-app-header__customer-avatar");
  expect(avatar).toBeInTheDocument();
  expect(avatar.querySelector("img")).toHaveAttribute("src", "http://localhost:3000/storage/customer.jpg");
  expect(avatar.querySelector("img")).toHaveAttribute("alt", "");
  expect(account.querySelector(".telegram-mini-app-header__customer-name")).toHaveAttribute("title", "Soem Chhunlong");
  expect(account).toHaveAttribute("aria-expanded", "false");

  for (const code of ["KH", "CN", "EN"]) {
    selectTelegramLanguage(code, within(header).getByRole("combobox"));
    expect(accountButton(code, "Soem Chhunlong")).toBe(account);
    expect(account.querySelector(".telegram-mini-app-header__customer-name")).toHaveTextContent("Soem Chhunlong");
  }
  expect(openAccount("EN")).toBeInTheDocument();
  expect(within(accountPanel("EN")).getByRole("link", { name: langData.EN.myOrders })).toHaveAttribute("href", "/telegram-app/orders");
  expect(api.get.mock.calls.some(([url]) => url === "/me")).toBe(false);
});

it("keeps long verified customer names on one line with a bounded truncation element", async () => {
  recoverySetup(pending, { verifiedUser: {
    id: 28, name: "A Very Long Customer Name That Must Not Expand The Navbar", role: "customer", email: "customer@test.com",
  } });
  await findGridProduct("Blue Shoe");
  const account = accountButton("EN", "A Very Long Customer Name That Must Not Expand The Navbar");
  const name = account.querySelector(".telegram-mini-app-header__customer-name");
  expect(name).toHaveAttribute("title", "A Very Long Customer Name That Must Not Expand The Navbar");
  expect(name).toHaveClass("telegram-mini-app-header__customer-name");
  expect(account.querySelector(".telegram-mini-app-header__customer-avatar .bi-person-fill")).toBeInTheDocument();
});

it("retains the complete Khmer customer name in the compact profile control", async () => {
  const name = "សុខ ចាន់ឡុង";
  recoverySetup(pending, { verifiedUser: { id: 28, name, role: "customer", email: "customer@test.com" } });
  await findGridProduct("Blue Shoe");

  const account = accountButton("EN", name);
  const profileName = account.querySelector(".telegram-mini-app-header__customer-name");
  expect(profileName).toHaveTextContent(name);
  expect(profileName).toHaveAttribute("title", name);
});

it("never displays a cached local user while awaiting secure Shop restoration", async () => {
  localStorage.setItem("token", "unverified-token");
  localStorage.setItem("user", JSON.stringify({ id: 900, name: "Cached stranger", email: "stranger@test.com", role: "customer" }));
  window.Telegram = { WebApp: { platform: "ios", initData: "launch", colorScheme: "dark", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  let resolveRestore;
  const post = vi.fn(() => new Promise(resolve => { resolveRestore = resolve; }));
  const get = vi.fn(url => Promise.resolve({ data: url === "/products" ? products : url === "/categories" ? categories : { recoverable_payment: null } }));
  axios.create.mockReturnValue({ post, get });
  render(<TelegramShop />);
  await findGridProduct("Blue Shoe");
  const panel = openAccount();
  expect(within(panel).getByRole("link", { name: langData.EN.telegramContinueToBbs })).toHaveAttribute("href", "/telegram-app");
  expect(screen.queryByText("Cached stranger")).not.toBeInTheDocument();
  expect(screen.queryByText("stranger@test.com")).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: langData.EN.myOrders })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: langData.EN.telegramSignOut })).not.toBeInTheDocument();
  await act(async () => resolveRestore({ data: { restored: true, user: { id: 28, name: "Customer BBS", email: "customer@test.com", role: "customer" } } }));
  expect(await within(panel).findByText("Customer BBS")).toBeVisible();
  expect(within(panel).getByText("customer@test.com")).toBeVisible();
  expect(accountButton()).toHaveAttribute("aria-expanded", "true");
  expect(post).toHaveBeenCalledExactlyOnceWith("/telegram-mini-app/restore-session", { init_data: "launch" }, { headers: { Authorization: "Bearer unverified-token" } });
  expect(get.mock.calls.map(([url]) => url)).toEqual(["/products", "/categories", "/cart"]);
});

it.each(["toggle", "outside", "Escape", "focus"])("closes the Account disclosure on %s while retaining its mounted panel and session", async method => {
  const api = recoverySetup(null);
  await findSignOut();
  const account = accountButton();
  const panel = accountPanel();
  const generation = getTelegramSessionGeneration();
  const requests = [api.get.mock.calls.length, api.post.mock.calls.length];
  if (method === "toggle") fireEvent.click(account);
  if (method === "outside") fireEvent.pointerDown(screen.getByLabelText(langData.EN.searchProducts));
  if (method === "Escape") {
    act(() => within(panel).getByRole("link", { name: langData.EN.myOrders }).focus());
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
  }
  if (method === "focus") {
    act(() => within(panel).getByRole("link", { name: langData.EN.myOrders }).focus());
    act(() => screen.getByLabelText(langData.EN.searchProducts).focus());
  }
  expect(account).toHaveAttribute("aria-expanded", "false");
  expect(panel).toHaveAttribute("hidden");
  expect(panel).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: langData.EN.myOrders })).not.toBeInTheDocument();
  if (method === "Escape") expect(account).toHaveFocus();
  expect(localStorage.getItem("token")).toBe("shop-token");
  expect(getTelegramSessionUser()?.name).toBe("Customer BBS");
  expect(getTelegramSessionGeneration()).toBe(generation);
  expect([api.get.mock.calls.length, api.post.mock.calls.length]).toEqual(requests);
  expect(openAccount()).toBe(panel);
});

it("keeps the Account panel open with translated actions and unchanged session, filters and theme", async () => {
  const api = recoverySetup(pending);
  await findGridProduct("Blue Shoe"); await waitFor(() => expect(getTelegramSessionUser()?.id).toBe(28));
  const panel = openAccount();
  fireEvent.change(screen.getByLabelText(langData.EN.searchProducts), { target: { value: "Blue" } });
  fireEvent.click(screen.getByRole("button", { name: "Hats" }));
  const requests = [api.get.mock.calls.length, api.post.mock.calls.length];
  const generation = getTelegramSessionGeneration();
  const draft = saveTelegramCheckoutDraft({ deliveryNote: "Keep my account choices" });
  const listeners = window.Telegram.WebApp.onEvent.mock.calls.filter(([event]) => event === "themeChanged").map(([, callback]) => callback);
  for (const code of ["EN", "KH", "CN"]) {
    selectTelegramLanguage(code, screen.getByRole("combobox"));
    const t = langData[code];
    expect(accountButton(code)).toHaveAttribute("aria-expanded", "true");
    expect(accountPanel(code)).toBe(panel);
    for (const [key, icon, route] of [
      ["myOrders", "bag-check", "orders"],
      ["telegramAccountsTitle", "gear", "accounts"],
    ]) {
      const action = within(panel).getByRole("link", { name: t[key] });
      expect(action).toHaveAttribute("href", `/telegram-app/${route}`);
      expect(action.querySelector(`.bi-${icon}`)).toHaveAttribute("aria-hidden", "true");
      expect(action.querySelector(".bi-chevron-right")).toHaveAttribute("aria-hidden", "true");
    }
    expect(within(panel).queryByRole("link", { name: t.telegramAddAccount })).not.toBeInTheDocument();
    expect(within(panel).queryByRole("link", { name: t.telegramManageTitle })).not.toBeInTheDocument();
    expect(within(panel).getAllByRole("link").map(link => link.textContent)).toEqual([t.myOrders, t.telegramAccountsTitle]);
    expect(within(panel).queryByRole("link", { name: t.telegramSwitchAccount })).not.toBeInTheDocument();
    const signOut = within(panel).getByRole("button", { name: t.telegramSignOut });
    expect(signOut.querySelector(".bi-box-arrow-right")).toHaveAttribute("aria-hidden", "true");
    expect(signOut.querySelector(".bi-chevron-right")).toBeNull();
    expect(within(panel).getByText("Customer BBS")).toBeVisible();
    expect(within(panel).getByText("customer@test.com")).toBeVisible();
    expect(within(panel).getByRole("link", { name: t.myOrders })).toHaveAttribute("href", "/telegram-app/orders");
    expect(within(panel).getByRole("button", { name: t.telegramSignOut })).toBeEnabled();
    expect(screen.getByRole("link", { name: t.cart })).toHaveAttribute("href", "/telegram-app/cart");
    expect(screen.getByLabelText(t.searchProducts)).toHaveValue("Blue");
    expect(screen.getByText("Blue Hat")).toBeInTheDocument();
    expect(grid().queryByText("Blue Shoe")).not.toBeInTheDocument();
    expect(screen.getByTestId("current-route")).toHaveTextContent("/telegram-app/shop");
    expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
    expect(localStorage.getItem("lang")).toBe(code);
  }
  act(() => { window.Telegram.WebApp.colorScheme = "light"; listeners.forEach(listener => listener()); });
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "light");
  expect(accountButton("CN")).toHaveAttribute("aria-expanded", "true");
  expect(getTelegramSessionGeneration()).toBe(generation);
  expect(getTelegramSessionUser()?.name).toBe("Customer BBS");
  expect(readTelegramCheckoutDraft()).toEqual(draft);
  expect([api.get.mock.calls.length, api.post.mock.calls.length]).toEqual(requests);
});

it("public Account translates its sign-in link and navigates to Telegram entry without issuing a token", async () => {
  const get = mockCatalog();
  render(<TelegramShop />);
  await findGridProduct("Blue Shoe");
  const panel = openAccount();
  for (const code of ["EN", "KH", "CN"]) {
    selectTelegramLanguage(code, screen.getByRole("combobox"));
    const t = langData[code];
    expect(accountButton(code)).toHaveAttribute("aria-expanded", "true");
    expect(within(panel).getByRole("link", { name: t.telegramContinueToBbs })).toHaveAttribute("href", "/telegram-app");
    expect(screen.queryByRole("link", { name: t.myOrders })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t.telegramSignOut })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: t.cart })).toHaveAttribute("href", "/telegram-app/cart");
    expect(grid().getByText("Blue Shoe")).toBeInTheDocument();
  }
  fireEvent.click(within(panel).getByRole("link", { name: langData.CN.telegramContinueToBbs }));
  expect(await screen.findByText("Telegram entry destination")).toBeInTheDocument();
  expect(screen.getByTestId("current-route")).toHaveTextContent("/telegram-app");
  expect(screen.getByTestId("navigation-kind")).toHaveTextContent("PUSH");
  expect(localStorage.getItem("token")).toBeNull();
  expect(get.mock.calls.map(([url]) => url)).toEqual(["/products", "/categories"]);
  expect(axios.post).not.toHaveBeenCalled();
});

it.each([true, false])("removes stale Account identity on shared expiration while its panel is open=%s", async initiallyOpen => {
  const api = recoverySetup(pending);
  await findGridProduct("Blue Shoe"); await waitFor(() => expect(getTelegramSessionUser()?.id).toBe(28));
  if (initiallyOpen) openAccount();
  const panel = accountPanel();
  const draft = saveTelegramCheckoutDraft({ deliveryNote: "Keep expiration draft" });
  const requests = [api.get.mock.calls.length, api.post.mock.calls.length];
  act(() => invalidateTelegramSessionIfCurrent("shop-token"));
  expect(screen.queryByText("Customer BBS")).not.toBeInTheDocument();
  expect(screen.queryByText("customer@test.com")).not.toBeInTheDocument();
  expect(screen.queryByText("Order #134")).not.toBeInTheDocument();
  expect(screen.queryByText("Pending Payment")).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: langData.EN.myOrders })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: langData.EN.telegramSignOut })).not.toBeInTheDocument();
  openAccount();
  expect(within(panel).getByRole("link", { name: langData.EN.telegramContinueToBbs })).toBeVisible();
  expect(grid().getByText("Blue Shoe")).toBeInTheDocument();
  expect(screen.getByTestId("current-route")).toHaveTextContent("/telegram-app/shop");
  expect(localStorage.getItem("token")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(readTelegramCheckoutDraft()).toBeNull();
  expect(JSON.parse(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY))).toEqual(draft);
  expect([api.get.mock.calls.length, api.post.mock.calls.length]).toEqual(requests);
  expect(api.remove).not.toHaveBeenCalled();
});

it.each(["outside", "toggle"])("keeps logout confirmation visible after closing Account by %s and restores focus on cancel", async method => {
  const api = recoverySetup(pending);
  await findGridProduct("Blue Shoe"); await waitFor(() => expect(getTelegramSessionUser()?.id).toBe(28));
  const account = accountButton();
  const panel = openAccount();
  const draft = saveTelegramCheckoutDraft({ deliveryNote: "Keep after cancel" });
  const generation = getTelegramSessionGeneration();
  const requests = [api.get.mock.calls.length, api.post.mock.calls.length];
  fireEvent.click(getSignOut());
  const dialog = screen.getByRole("dialog", { name: langData.EN.telegramLogoutConfirmTitle });
  expect(dialog).toBeVisible();
  expect(document.body).toContainElement(dialog);
  expect(document.querySelector(".telegram-mini-app-shell")).not.toContainElement(dialog);
  expect(panel).not.toContainElement(dialog);
  if (method === "outside") fireEvent.pointerDown(screen.getByLabelText(langData.EN.searchProducts));
  else fireEvent.click(account);
  expect(account).toHaveAttribute("aria-expanded", "false");
  expect(panel).toHaveAttribute("hidden");
  expect(dialog).toBeVisible();
  expect(within(dialog).getByRole("button", { name: langData.EN.cancel })).toBeEnabled();
  expect(within(dialog).getByRole("button", { name: langData.EN.telegramSignOut })).toBeEnabled();
  fireEvent.click(within(dialog).getByRole("button", { name: langData.EN.cancel }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(account).toHaveFocus();
  expect(localStorage.getItem("token")).toBe("shop-token");
  expect(getTelegramSessionGeneration()).toBe(generation);
  expect(readTelegramCheckoutDraft()).toEqual(draft);
  expect(screen.queryByText("Order #134")).not.toBeInTheDocument();
  expect([api.get.mock.calls.length, api.post.mock.calls.length]).toEqual(requests);
  expect(api.remove).not.toHaveBeenCalled();
});

it("keeps a pending logout mounted with a closed Account menu across language/theme changes and completes one secure logout", async () => {
  let resolveLogout;
  const api = recoverySetup(pending, { logout: () => new Promise(resolve => { resolveLogout = resolve; }) });
  await findGridProduct("Blue Shoe"); await waitFor(() => expect(getTelegramSessionUser()?.id).toBe(28));
  saveTelegramCheckoutDraft({ deliveryNote: "Clear only on logout" });
  localStorage.setItem("cart", JSON.stringify([{ id: 99, quantity: 2 }]));
  localStorage.setItem("bbs.theme", "dark");
  fireEvent.click(getSignOut());
  const dialog = screen.getByRole("dialog", { name: langData.EN.telegramLogoutConfirmTitle });
  const confirm = within(dialog).getByRole("button", { name: langData.EN.telegramSignOut });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await waitFor(() => expect(api.post.mock.calls.filter(([url]) => url === "/logout")).toHaveLength(1));
  fireEvent.pointerDown(screen.getByLabelText(langData.EN.searchProducts));
  expect(accountButton()).toHaveAttribute("aria-expanded", "false");
  expect(accountPanel()).toHaveAttribute("hidden");
  const listeners = window.Telegram.WebApp.onEvent.mock.calls.filter(([event]) => event === "themeChanged").map(([, callback]) => callback);
  for (const code of ["EN", "KH", "CN"]) {
    selectTelegramLanguage(code, screen.getByRole("combobox"));
    const t = langData[code];
    expect(screen.getByRole("dialog", { name: t.telegramLogoutConfirmTitle })).toBe(dialog);
    expect(dialog).toBeVisible();
    expect(accountButton(code)).toHaveAttribute("aria-expanded", "false");
    expect(within(dialog).getByRole("button", { name: t.telegramSigningOut })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: t.cancel })).toBeDisabled();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(dialog).toBeVisible();
    expect(api.post.mock.calls.filter(([url]) => url === "/logout")).toHaveLength(1);
  }
  act(() => { window.Telegram.WebApp.colorScheme = "light"; listeners.forEach(listener => listener()); });
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "light");
  expect(document.body).toContainElement(dialog);
  expect(document.querySelector(".telegram-mini-app-shell")).not.toContainElement(dialog);
  expect(localStorage.getItem("token")).toBe("shop-token");
  await act(async () => resolveLogout({ status: 200 }));
  expect(await screen.findByText("Telegram entry destination")).toBeInTheDocument();
  expect(screen.getByTestId("navigation-kind")).toHaveTextContent("REPLACE");
  expect(screen.getByTestId("logout-outcome")).toHaveTextContent("confirmed");
  expect(localStorage.getItem("token")).toBeNull();
  expect(localStorage.getItem("user")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull();
  expect(localStorage.getItem("lang")).toBe("CN");
  expect(localStorage.getItem("bbs.theme")).toBe("dark");
  expect(JSON.parse(localStorage.getItem("cart"))).toEqual([{ id: 99, quantity: 2 }]);
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session", "/logout"]);
  expect(api.remove).not.toHaveBeenCalled();
  expect(axios.post).not.toHaveBeenCalled();
});

it("updates Account for a replacement verified customer and removes it after that session expires with recovery already cleared", async () => {
  const api = recoverySetup(pending);
  await findGridProduct("Blue Shoe"); await waitFor(() => expect(getTelegramSessionUser()?.id).toBe(28));
  const panel = openAccount();
  expect(within(panel).getByText("Customer BBS")).toBeVisible();
  const requests = [api.get.mock.calls.length, api.post.mock.calls.length];
  const nextUser = { id: 42, name: "Second verified customer", email: "second-customer@test.com", role: "customer" };
  localStorage.setItem("token", "second-token");
  localStorage.setItem("user", JSON.stringify(nextUser));
  primeTelegramSessionBinding({ initData: "launch", token: "second-token", account: nextUser, user: nextUser });
  act(() => window.dispatchEvent(new Event("userChanged")));
  expect(screen.queryByText("Customer BBS")).not.toBeInTheDocument();
  expect(screen.queryByText("customer@test.com")).not.toBeInTheDocument();
  expect(within(panel).getByText(nextUser.name)).toBeVisible();
  expect(within(panel).getByText(nextUser.email)).toBeVisible();
  expect(within(panel).getByRole("link", { name: langData.EN.myOrders })).toBeVisible();
  expect(within(panel).getByRole("button", { name: langData.EN.telegramSignOut })).toBeVisible();
  expect(screen.queryByText("Pending Payment")).not.toBeInTheDocument();
  expect(screen.queryByText("Order #134")).not.toBeInTheDocument();
  act(() => invalidateTelegramSessionIfCurrent("second-token"));
  expect(screen.queryByText(nextUser.name)).not.toBeInTheDocument();
  expect(screen.queryByText(nextUser.email)).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: langData.EN.myOrders })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: langData.EN.telegramSignOut })).not.toBeInTheDocument();
  expect(within(panel).getByRole("link", { name: langData.EN.telegramContinueToBbs })).toBeVisible();
  expect(getTelegramSessionUser()).toBeNull();
  expect(localStorage.getItem("token")).toBeNull();
  expect(grid().getByText("Blue Shoe")).toBeInTheDocument();
  expect(screen.getByTestId("current-route")).toHaveTextContent("/telegram-app/shop");
  expect([api.get.mock.calls.length, api.post.mock.calls.length]).toEqual(requests);
  expect(api.remove).not.toHaveBeenCalled();
});

const cartBadge = () => document.querySelector(".telegram-mini-app-header__cart-count");
const cartReads = api => api.get.mock.calls.filter(([url]) => url === "/cart");

it.each([
  [[], null], [[{ quantity: 1 }], "1"], [[{ quantity: 2 }, { quantity: "3" }], "5"],
  [[{ quantity: 99 }], "99"], [[{ quantity: 100 }], "99+"], [[{ quantity: 105 }], "99+"],
])("counts total authenticated cart quantities %j as %s", async (cart, label) => {
  const api = recoverySetup(null, { cart });
  await findSignOut(); await act(async () => {});
  if (label) expect(cartBadge()).toHaveTextContent(label);
  else expect(cartBadge()).toBeNull();
  expect(cartReads(api)).toHaveLength(1);
  expect(cartReads(api)[0][1]).toEqual(expect.objectContaining({ headers: { Authorization: "Bearer shop-token" } }));
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session"]);
  expect(api.remove).not.toHaveBeenCalled();
});

it("hides unknown counts while loading and on a network failure, without affecting browsing/session", async () => {
  let reject;
  const api = recoverySetup(null, { cart: () => new Promise((_, fail) => { reject = fail; }) });
  await waitFor(() => expect(cartReads(api)).toHaveLength(1));
  expect(cartBadge()).toBeNull();
  await act(async () => reject(new Error("offline")));
  expect(cartBadge()).toBeNull();
  expect(grid().getByText("Blue Shoe")).toBeInTheDocument();
  expect(localStorage.getItem("token")).toBe("shop-token");
});

it("refreshes after existing add/update/remove/clear mutation notifications, with no new auth or mutation requests", async () => {
  let cart = [{ quantity: 2 }];
  const api = recoverySetup(null, { cart: () => Promise.resolve({ data: cart }) });
  await waitFor(() => expect(cartBadge()).toHaveTextContent("2"));
  for (const [next, expected] of [
    [[{ quantity: 2 }, { quantity: 1 }], "3"], // add
    [[{ quantity: 4 }, { quantity: 1 }], "5"], // quantity update
    [[{ quantity: 4 }], "4"], // remove
    [[], null], // checkout's existing cart clear
  ]) {
    await act(async () => trackTelegramMutation(async () => { cart = next; }));
    if (expected) await waitFor(() => expect(cartBadge()).toHaveTextContent(expected));
    else await waitFor(() => expect(cartBadge()).toBeNull());
  }
  expect(cartReads(api)).toHaveLength(5);
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session"]);
  expect(api.remove).not.toHaveBeenCalled();
});

it("coalesces paired events and ignores a read overtaken by a cart mutation", async () => {
  const resolves = [];
  const api = recoverySetup(null, { cart: () => new Promise(resolve => resolves.push(resolve)) });
  await waitFor(() => expect(cartReads(api)).toHaveLength(1));
  act(() => {
    window.dispatchEvent(new Event("userChanged"));
    window.dispatchEvent(new Event("cartUpdated"));
  });
  expect(cartReads(api)).toHaveLength(1);
  await act(async () => resolves[0]({ data: [{ quantity: 99 }] }));
  expect(cartBadge()).toBeNull();
  expect(cartReads(api)).toHaveLength(2);
  await act(async () => resolves[1]({ data: [{ quantity: 3 }] }));
  expect(cartBadge()).toHaveTextContent("3");
});

it("clears A during switching, loads B, and ignores a late A cart response", async () => {
  const resolves = [];
  const api = recoverySetup(null, { cart: () => new Promise(resolve => resolves.push(resolve)) });
  await waitFor(() => expect(resolves).toHaveLength(1));
  await act(async () => resolves[0]({ data: [{ quantity: 7 }] }));
  expect(cartBadge()).toHaveTextContent("7");
  act(() => window.dispatchEvent(new Event("cartUpdated")));
  await waitFor(() => expect(resolves).toHaveLength(2));
  let finish;
  act(() => { finish = beginTelegramAccountTransition(); });
  expect(cartBadge()).toBeNull();
  const user = { id: 42, role: "customer", email: "second@test.com", name: "Second" };
  act(() => {
    clearTelegramSessionBinding();
    localStorage.setItem("token", "second-token");
    primeTelegramSessionBinding({ initData: "launch", token: "second-token", account: user, user });
    finish();
  });
  expect(cartBadge()).toBeNull();
  await waitFor(() => expect(resolves).toHaveLength(3));
  expect(cartReads(api)[2][1].headers.Authorization).toBe("Bearer second-token");
  await act(async () => resolves[2]({ data: [{ quantity: 2 }] }));
  expect(cartBadge()).toHaveTextContent("2");
  await act(async () => resolves[1]({ data: [{ quantity: 88 }] }));
  expect(cartBadge()).toHaveTextContent("2");
  expect(localStorage.getItem("token")).toBe("second-token");
});

it("clears the badge on session expiry and never revives it from a late response", async () => {
  let resolve;
  let delayed = false;
  const api = recoverySetup(null, { cart: () => delayed ? new Promise(done => { resolve = done; }) : Promise.resolve({ data: [{ quantity: 3 }] }) });
  await waitFor(() => expect(cartBadge()).toHaveTextContent("3"));
  delayed = true;
  act(() => window.dispatchEvent(new Event("cartUpdated")));
  await waitFor(() => expect(cartReads(api)).toHaveLength(2));
  act(() => invalidateTelegramSessionIfCurrent("shop-token"));
  expect(cartBadge()).toBeNull();
  await act(async () => resolve({ data: [{ quantity: 9 }] }));
  expect(cartBadge()).toBeNull();
  expect(screen.getByRole("link", { name: "Cart" })).toHaveAttribute("href", "/telegram-app/cart");
});

it("handles cart 401 inside the Mini App and clears stale auth/count", async () => {
  recoverySetup(null, { cart: () => Promise.reject({ response: { status: 401 } }) });
  await waitFor(() => expect(localStorage.getItem("token")).toBeNull());
  expect(cartBadge()).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(screen.getByTestId("current-route")).toHaveTextContent("/telegram-app/shop");
  expect(document.querySelector('a[href="/login"]')).toBeNull();
});

it("keeps the real count accessible in EN/KH/CN without additional requests or theme changes", async () => {
  const api = recoverySetup(null, { cart: [{ quantity: 101 }] });
  await waitFor(() => expect(cartBadge()).toHaveTextContent("99+"));
  for (const code of ["EN", "KH", "CN"]) {
    selectTelegramLanguage(code, screen.getByRole("combobox"));
    const t = langData[code];
    expect(screen.getByRole("link", { name: `${t.cart}, ${t.quantity}: 101` })).toHaveAttribute("href", "/telegram-app/cart");
    expect(cartBadge()).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  }
  expect(cartReads(api)).toHaveLength(1);
});

it("does not read a guest cart or keep listeners after unmount", async () => {
  localStorage.setItem("cart", JSON.stringify([{ quantity: 9 }]));
  const get = mockCatalog();
  const view = render(<TelegramShop />);
  await findGridProduct("Blue Shoe");
  expect(cartBadge()).toBeNull();
  expect(get.mock.calls.map(([url]) => url)).toEqual(["/products", "/categories"]);
  view.unmount();
  act(() => window.dispatchEvent(new Event("cartUpdated")));
  expect(get).toHaveBeenCalledTimes(2);
});

it("successful logout removes a resolved cart count without touching the cart", async () => {
  const api = recoverySetup(null, { cart: [{ quantity: 6 }] });
  await waitFor(() => expect(cartBadge()).toHaveTextContent("6"));
  fireEvent.click(getSignOut());
  const dialog = screen.getByRole("dialog", { name: langData.EN.telegramLogoutConfirmTitle });
  fireEvent.click(within(dialog).getByRole("button", { name: langData.EN.telegramSignOut }));
  await screen.findByText("Telegram entry destination");
  expect(cartBadge()).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(api.remove).not.toHaveBeenCalled();
});

it("a late 401 for A cannot invalidate B's session or count", async () => {
  let rejectA;
  let reads = 0;
  recoverySetup(null, { cart: () => ++reads === 1
    ? new Promise((_, reject) => { rejectA = reject; })
    : Promise.resolve({ data: [{ quantity: 4 }] }) });
  await waitFor(() => expect(reads).toBe(1));
  const user = { id: 42, role: "customer", email: "second@test.com", name: "Second" };
  act(() => {
    clearTelegramSessionBinding();
    localStorage.setItem("token", "second-token");
    primeTelegramSessionBinding({ initData: "launch", token: "second-token", account: user, user });
    window.dispatchEvent(new Event("userChanged"));
  });
  await waitFor(() => expect(cartBadge()).toHaveTextContent("4"));
  await act(async () => rejectA({ response: { status: 401 } }));
  expect(cartBadge()).toHaveTextContent("4");
  expect(getTelegramSessionUser()).toEqual(user);
  expect(localStorage.getItem("token")).toBe("second-token");
});


it("inserts the featured carousel before search without changing grid/filter data or adding requests", async () => {
  const get = mockCatalog();
  render(<TelegramShop />);
  await findGridProduct("Blue Shoe");
  const carousel = screen.getByRole("region", { name: langData.EN.homeSlideshow });
  expect(carousel.nextElementSibling).toBe(screen.getByText(langData.EN.searchProducts));
  expect(document.querySelector(".telegram-mini-app-header").compareDocumentPosition(carousel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(grid().getAllByRole("article")).toHaveLength(3);
  expect(within(carousel).getByRole("link", { name: `${langData.EN.shopNow}: Blue Shoe` })).toHaveAttribute("href", "/telegram-app/product/1");
  fireEvent.change(screen.getByLabelText(langData.EN.searchProducts), { target: { value: "missing" } });
  expect(screen.getByRole("region", { name: langData.EN.homeSlideshow })).toBe(carousel);
  expect(within(carousel).getByText("Blue Shoe")).toBeInTheDocument();
  expect(screen.getByText(/No products found/)).toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toEqual(["/products", "/categories"]);
});

it("leaves no carousel shell when catalog products have no eligible images", async () => {
  mockCatalog(products.map(product => ({ ...product, image_url: null })));
  render(<TelegramShop />);
  await findGridProduct("Blue Shoe");
  expect(screen.queryByRole("region", { name: langData.EN.homeSlideshow })).not.toBeInTheDocument();
  expect(grid().getAllByRole("article")).toHaveLength(3);
});
