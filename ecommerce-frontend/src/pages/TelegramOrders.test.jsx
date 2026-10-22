// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { StrictMode } from "react";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { render, changeLanguage } from "../testUtils/telegramLanguage";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import axios from "axios";
import { clearTelegramSessionBinding, getTelegramSessionUser, invalidateTelegramSessionIfCurrent, primeTelegramSessionBinding } from "../utils/telegramSession";
import { clearTelegramCheckoutDraft, readTelegramCheckoutDraft, saveTelegramCheckoutDraft, TELEGRAM_CHECKOUT_DRAFT_KEY } from "../utils/telegramCheckoutDraft";
import TelegramOrders from "./TelegramOrders";
import langData from "../lang";

vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn() } }));
afterEach(() => {
  cleanup(); clearTelegramSessionBinding(); clearTelegramCheckoutDraft(); localStorage.clear(); sessionStorage.clear(); delete window.Telegram;
  delete axios.defaults.headers.common.Authorization; vi.clearAllMocks();
});
const orders = [
  { id: 134, created_at: "2026-09-29T10:16:02.000000Z", status: "completed", payment_method: "ABA", total_amount: "28.00",
    subtotal_amount: "999.00", shipping_fee: "45.00", discount_amount: "18.00", customer_name: "Private Name", customer_phone: "private-phone",
    items: [{ price: 999, quantity: 500 }] },
  { id: 131, created_at: "2026-09-28T07:17:23.000000Z", status: "pending", payment_method: "KHQR", total_amount: "64.00" },
  { id: 129, created_at: "2026-09-27T07:17:23.000000Z", status: "cancelled", payment_method: "ACLEDA", total_amount: "19.25" },
];
const restored = { data: { restored: true, user: { id: 28, email: "customer@example.test", name: "Customer", role: "customer" } } };
function DetailDestination() {
  const { id } = useParams();
  return <p>Order detail destination #{id}</p>;
}
function setup({ token = true, telegram = true, post, get, strict = false } = {}) {
  if (token) localStorage.setItem("token", "orders-token");
  // Deliberately untrusted/stale: the actual helper must obtain a verified customer.
  localStorage.setItem("user", JSON.stringify({ role: "admin", email: "wrong@example.test" }));
  const listeners = new Map();
  const webApp = { platform: "ios", initData: "signed-launch", colorScheme: "dark", ready: vi.fn(),
    onEvent: vi.fn((name, callback) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(callback); }),
    offEvent: vi.fn((name, callback) => listeners.get(name)?.delete(callback)) };
  if (telegram) window.Telegram = { WebApp: webApp };
  const api = {
    post: post || vi.fn().mockResolvedValue(restored),
    get: get || vi.fn().mockResolvedValue({ data: orders }),
    put: vi.fn(), patch: vi.fn(), delete: vi.fn(),
  };
  axios.create.mockReturnValue(api);
  const ui = <MemoryRouter initialEntries={["/telegram-app/orders"]}><Routes>
    <Route path="/telegram-app/orders" element={<TelegramOrders />} />
    <Route path="/telegram-app/orders/:id" element={<DetailDestination />} />
    <Route path="/telegram-app/shop" element={<p>Shop destination</p>} />
    <Route path="/telegram-app" element={<p>Mini App destination</p>} />
    <Route path="/login" element={<p>Website login forbidden</p>} />
  </Routes></MemoryRouter>;
  return { ...render(strict ? <StrictMode>{ui}</StrictMode> : ui), api, webApp, listeners };
}

it("verifies before GET and renders only stored summaries in backend sequence", async () => {
  let restore;
  const post = vi.fn(() => new Promise(resolve => { restore = resolve; }));
  const { api } = setup({ post });
  expect(screen.getByText("Loading orders...")).toBeInTheDocument();
  expect(api.get).not.toHaveBeenCalled();
  await act(async () => restore(restored));
  await screen.findByText("Order #134");
  expect(post).toHaveBeenCalledExactlyOnceWith("/telegram-mini-app/restore-session", { init_data: "signed-launch" }, { headers: { Authorization: "Bearer orders-token" } });
  expect(api.get).toHaveBeenCalledExactlyOnceWith("/orders", expect.objectContaining({ headers: { Authorization: "Bearer orders-token" }, signal: expect.any(AbortSignal) }));
  expect(axios.create).toHaveBeenCalledWith(expect.objectContaining({ headers: { Authorization: null } }));
  expect(screen.getAllByRole("heading", { level: 2 }).map(node => node.textContent)).toEqual(["Order #134", "Order #131", "Order #129"]);
  const first = within(screen.getAllByRole("article")[0]);
  for (const label of ["Order Status: Completed", "ABA", "$28.00", new Date(orders[0].created_at).toLocaleString("en")]) expect(first.getByText(label)).toBeInTheDocument();
  expect(screen.getByText("Order Status: Pending")).toHaveClass("telegram-orders__status--pending");
  expect(screen.getByText("Order Status: Cancelled")).toHaveClass("telegram-orders__status--cancelled");
  expect(screen.queryByText(/payment approved|paid|payment expired|Private Name|private-phone|999/iu)).not.toBeInTheDocument();
  for (const [index, card] of screen.getAllByRole("article").entries()) {
    expect(within(card).getByRole("link", { name: `View Details — Order #${orders[index].id}` }))
      .toHaveAttribute("href", `/telegram-app/orders/${orders[index].id}`);
    expect(within(card).queryByRole("button")).not.toBeInTheDocument();
  }
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
  expect(api.put).not.toHaveBeenCalled(); expect(api.patch).not.toHaveBeenCalled(); expect(api.delete).not.toHaveBeenCalled();
});

it("View Details navigates to the selected order inside the Telegram SPA", async () => {
  const { api } = setup();
  await screen.findByText("Order #134");
  fireEvent.click(screen.getByRole("link", { name: "View Details — Order #131" }));
  expect(screen.getByText("Order detail destination #131")).toBeInTheDocument();
  expect(screen.queryByText("My Orders")).not.toBeInTheDocument();
  expect(api.post).toHaveBeenCalledOnce();
  expect(api.get).toHaveBeenCalledOnce();
  expect(api.put).not.toHaveBeenCalled();
  expect(api.patch).not.toHaveBeenCalled();
  expect(api.delete).not.toHaveBeenCalled();
});

it("uses neutral unknown status and handles missing display values", async () => {
  setup({ get: vi.fn().mockResolvedValue({ data: [{ id: 7, status: "review_required", total_amount: "5.00" }] }) });
  expect(await screen.findByText("Order Status: Not Available")).toHaveClass("telegram-orders__status--unknown");
  expect(screen.queryByText("Order Status: Pending")).not.toBeInTheDocument();
  expect(screen.getByText("Date unavailable")).toBeInTheDocument();
});

it("shows empty state and Browse Products uses SPA navigation", async () => {
  setup({ get: vi.fn().mockResolvedValue({ data: [] }) });
  await screen.findByText("No orders yet.");
  const link = screen.getByRole("link", { name: "Browse Products" });
  expect(link).toHaveAttribute("href", "/telegram-app/shop");
  fireEvent.click(link); expect(screen.getByText("Shop destination")).toBeInTheDocument();
});

it("Back to Shop uses the Telegram SPA route", async () => {
  setup(); await screen.findByText("Order #134");
  fireEvent.click(screen.getByRole("link", { name: "Back to Shop" }));
  expect(screen.getByText("Shop destination")).toBeInTheDocument();
});

it.each(["restore", "orders"])("temporary %s failure keeps token and Retry safely reloads", async stage => {
  const post = stage === "restore" ? vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(restored) : undefined;
  const get = stage === "orders" ? vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ data: orders }) : undefined;
  const { api } = setup({ post, get });
  await screen.findByText(langData.EN.failedToFetchOrders);
  expect(screen.queryByText("Please sign in to BBS again.")).not.toBeInTheDocument();
  expect(localStorage.getItem("token")).toBe("orders-token");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(screen.getByText("Loading orders...")).toBeInTheDocument();
  await screen.findByText("Order #134");
  expect(api.post).toHaveBeenCalledTimes(stage === "restore" ? 2 : 1);
  expect(api.get).toHaveBeenCalledTimes(stage === "orders" ? 2 : 1);
});

it.each([{ token: false }, { telegram: false }, { post: vi.fn().mockRejectedValue({ response: { status: 401 } }) },
  { post: vi.fn().mockResolvedValue({ data: { restored: true, user: { role: "staff", email: "staff@example.test" } } }) }])("invalid session stays inside Mini App without orders request (%#)", async options => {
  const { api } = setup(options);
  await screen.findByText("Please sign in to BBS again.");
  expect(api.get).not.toHaveBeenCalled();
  expect(screen.queryByText("Website login forbidden")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "Return to Mini App" }));
  expect(screen.getByText("Mini App destination")).toBeInTheDocument();
});

it.each([401, 403])("orders %s shows Mini App sign-in guidance", async status => {
  setup({ get: vi.fn().mockRejectedValue({ response: { status, data: { message: "internal information" } } }) });
  await screen.findByText("Please sign in to BBS again.");
  expect(screen.getByRole("link", { name: "Return to Mini App" })).toHaveAttribute("href", "/telegram-app");
  expect(screen.queryByText("internal information")).not.toBeInTheDocument();
});

it("rejects a wrapped response rather than treating it as empty history", async () => {
  setup({ get: vi.fn().mockResolvedValue({ data: { data: orders } }) });
  await screen.findByText(langData.EN.failedToFetchOrders);
  expect(screen.queryByText("Order #134")).not.toBeInTheDocument();
});

it.each(["token", "launch", "unmount"])("ignores late orders response after %s changes", async change => {
  let resolve;
  const get = vi.fn(() => new Promise(done => { resolve = done; }));
  const { unmount, webApp } = setup({ get });
  await waitFor(() => expect(get).toHaveBeenCalledOnce());
  if (change === "token") localStorage.setItem("token", "other-token");
  if (change === "launch") webApp.initData = "other-launch";
  if (change === "unmount") unmount();
  await act(async () => resolve({ data: orders }));
  expect(screen.queryByText("Order #134")).not.toBeInTheDocument();
  if (change !== "unmount") expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
  else expect(get.mock.calls[0][1].signal.aborted).toBe(true);
});

it("does not fetch orders after the launch changes during restoration", async () => {
  let resolve;
  const post = vi.fn(() => new Promise(done => { resolve = done; }));
  const { api, webApp } = setup({ post });
  webApp.initData = "different-launch";
  await act(async () => resolve(restored));
  expect(api.get).not.toHaveBeenCalled();
  expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
});

it.each(["userChanged", "storage", "focus", "visibilitychange", "activated"])("clears previously displayed orders on session change via %s", async event => {
  const { listeners, webApp } = setup(); await screen.findByText("Order #134");
  act(() => {
    if (event === "activated") webApp.initData = "other-launch";
    else localStorage.setItem("token", "other-token");
    if (event === "activated") listeners.get(event).forEach(callback => callback());
    else if (event === "visibilitychange") document.dispatchEvent(new Event(event));
    else window.dispatchEvent(new Event(event));
  });
  expect(screen.queryByText("Order #134")).not.toBeInTheDocument();
  expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
});

it("initializes theme, responds both ways, and cleans all listeners under StrictMode", async () => {
  const { listeners, webApp, unmount, api } = setup({ strict: true });
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  await screen.findByText("Order #134");
  expect(listeners.get("themeChanged").size).toBe(1);
  expect(listeners.get("activated").size).toBe(1);
  for (const theme of ["light", "dark"]) {
    act(() => { webApp.colorScheme = theme; listeners.get("themeChanged").forEach(callback => callback()); });
    expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", theme);
  }
  expect(api.post).toHaveBeenCalledOnce();
  expect(api.get).toHaveBeenCalledOnce();
  unmount();
  expect(listeners.get("themeChanged").size).toBe(0);
  expect(listeners.get("activated").size).toBe(0);
});

it("switches labels, order statuses and dates live while preserving summaries, session and navigation", async () => {
  const snapshot = JSON.stringify(orders);
  const { api, webApp, listeners } = setup();
  await screen.findByText("Order #134");
  for (const [lang, locale] of [["EN", "en"], ["KH", "km"], ["CN", "zh-CN"]]) {
    changeLanguage(lang);
    const t = langData[lang];
    expect(screen.getByRole("heading", { level: 1, name: t.myOrders })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: t.backToShop })).toHaveAttribute("href", "/telegram-app/shop");
    for (const [index, node] of screen.getAllByRole("article").entries()) {
      const card = within(node), value = orders[index];
      expect(card.getByRole("heading", { name: `${t.orderNumber} #${value.id}` })).toBeInTheDocument();
      expect(card.getByText(`${t.orderStatus}: ${t[value.status]}`)).toHaveClass(`telegram-orders__status--${value.status}`);
      expect(card.getByText(t.paymentMethod)).toBeInTheDocument();
      expect(card.getByText(value.payment_method)).toBeInTheDocument();
      expect(card.getByText(t.total)).toBeInTheDocument();
      expect(card.getByText(`$${Number(value.total_amount).toFixed(2)}`)).toBeInTheDocument();
      expect(card.getByText(new Date(value.created_at).toLocaleString(locale))).toHaveAttribute("datetime", value.created_at);
      expect(card.getByRole("link", { name: `${t.viewDetails} — ${t.orderNumber} #${value.id}` })).toHaveAttribute("href", `/telegram-app/orders/${value.id}`);
    }
    expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
    expect(localStorage.getItem("token")).toBe("orders-token");
    expect(webApp.initData).toBe("signed-launch");
    expect(listeners.get("themeChanged").size).toBe(1);
    expect(listeners.get("activated").size).toBe(1);
    expect(api.post).toHaveBeenCalledOnce();
    expect(api.get).toHaveBeenCalledOnce();
    expect(JSON.stringify(orders)).toBe(snapshot);
  }
  fireEvent.click(screen.getByRole("link", { name: `${langData.CN.viewDetails} — ${langData.CN.orderNumber} #131` }));
  expect(screen.getByText("Order detail destination #131")).toBeInTheDocument();
});

it.each(["review_required", "approved", "paid", "expired", "", null])("keeps unknown order status %s neutral in every language", async status => {
  const { api } = setup({ get: vi.fn().mockResolvedValue({ data: [{ id: 7, status, created_at: "invalid", total_amount: "5.00" }] }) });
  await screen.findByText("Order #7");
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    const t = langData[lang];
    expect(screen.getByText(`${t.orderStatus}: ${t.notAvailable}`)).toHaveClass("telegram-orders__status--unknown");
    expect(screen.getByText(t.orderDateUnavailable)).toBeInTheDocument();
    expect(screen.queryByText(/approved|paid|expired|review_required/i)).not.toBeInTheDocument();
  }
  expect(api.get).toHaveBeenCalledOnce();
});

it.each(["loading", "empty", "error", "signin"])("translates %s guidance live without new requests", async state => {
  const options = state === "loading" ? { post: vi.fn(() => new Promise(() => {})) }
    : state === "empty" ? { get: vi.fn().mockResolvedValue({ data: [] }) }
      : state === "error" ? { get: vi.fn().mockRejectedValue(new Error("private network details")) }
        : { token: false };
  const { api } = setup(options);
  const key = { loading: "loadingOrders", empty: "noOrdersYet", error: "failedToFetchOrders", signin: "bbsSignInAgain" }[state];
  await screen.findByText(langData.EN[key]);
  const postCalls = api.post.mock.calls.length, getCalls = api.get.mock.calls.length;
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    const t = langData[lang];
    expect(screen.getByText(t[key])).toBeInTheDocument();
    if (state === "empty") expect(screen.getByRole("link", { name: t.browseProductsAction })).toHaveAttribute("href", "/telegram-app/shop");
    if (state === "error") expect(screen.getByRole("button", { name: t.retry })).toBeInTheDocument();
    if (state === "signin") expect(screen.getByRole("link", { name: t.returnToMiniApp })).toHaveAttribute("href", "/telegram-app");
    expect(api.post).toHaveBeenCalledTimes(postCalls);
    expect(api.get).toHaveBeenCalledTimes(getCalls);
    expect(screen.queryByText("private network details")).not.toBeInTheDocument();
  }
});

it("orders 401 clears auth and binding while retaining checkout draft, language and theme", async () => {
  let reject;
  const get = vi.fn(() => new Promise((_resolve, fail) => { reject = fail; }));
  const { api } = setup({ get });
  await waitFor(() => expect(get).toHaveBeenCalledOnce());
  saveTelegramCheckoutDraft({ selectedAddressId: 3, deliveryNote: "Keep draft", paymentMethod: "ABA" });
  const storedDraft = sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY);
  localStorage.setItem("lang", "KH"); localStorage.setItem("bbs.theme", "dark");
  await act(async () => reject({ response: { status: 401 } }));
  expect(screen.getByText(langData.EN.bbsSignInAgain)).toBeInTheDocument();
  expect(localStorage.getItem("token")).toBeNull(); expect(localStorage.getItem("user")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull(); expect(axios.defaults.headers.common.Authorization).toBeUndefined();
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBe(storedDraft);
  expect(localStorage.getItem("lang")).toBe("KH"); expect(localStorage.getItem("bbs.theme")).toBe("dark");
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  expect(api.delete).not.toHaveBeenCalled();
  expect(api.post.mock.calls.map(([path]) => path)).toEqual(["/telegram-mini-app/restore-session"]);
});

it.each([false, true])("old orders 401 preserves a newer login (unmounted=%s)", async unmounted => {
  let reject;
  const get = vi.fn(() => new Promise((_resolve, fail) => { reject = fail; }));
  const { api, unmount } = setup({ get }); await waitFor(() => expect(get).toHaveBeenCalledOnce());
  const nextUser = { id: 99, email: "next@example.test", role: "customer" };
  localStorage.setItem("token", "new-orders-token"); localStorage.setItem("user", JSON.stringify(nextUser));
  axios.defaults.headers.common.Authorization = "Bearer new-orders-token";
  primeTelegramSessionBinding({ token: "new-orders-token", initData: "signed-launch", account: nextUser, user: nextUser });
  const nextDraft = saveTelegramCheckoutDraft({ deliveryNote: "New customer draft" });
  if (unmounted) unmount();
  await act(async () => reject({ response: { status: 401 } }));
  expect(localStorage.getItem("token")).toBe("new-orders-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(nextUser);
  expect(getTelegramSessionUser()).toEqual(nextUser); expect(readTelegramCheckoutDraft()).toEqual(nextDraft);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer new-orders-token");
  expect(api.delete).not.toHaveBeenCalled();
});

it("orders 401 arriving after unmount invalidates its still-current token", async () => {
  let reject;
  const get = vi.fn(() => new Promise((_resolve, fail) => { reject = fail; }));
  const { unmount } = setup({ get }); await waitFor(() => expect(get).toHaveBeenCalledOnce());
  unmount(); await act(async () => reject({ response: { status: 401 } }));
  expect(localStorage.getItem("token")).toBeNull(); expect(getTelegramSessionUser()).toBeNull();
});

it.each([undefined, 500, 503, 403, 404])("orders failure %s preserves current auth and page-specific guidance", async status => {
  const { api } = setup({ get: vi.fn().mockRejectedValue(status ? { response: { status } } : new Error("offline")) });
  await screen.findByText(status === 403 ? langData.EN.bbsSignInAgain : langData.EN.failedToFetchOrders);
  expect(localStorage.getItem("token")).toBe("orders-token");
  expect(getTelegramSessionUser()).toEqual(restored.data.user);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer orders-token");
  expect(api.delete).not.toHaveBeenCalled();
});

it("shared invalidation removes an already rendered orders list", async () => {
  const { api } = setup(); await screen.findByText("Order #134");
  act(() => invalidateTelegramSessionIfCurrent("orders-token"));
  expect(screen.queryByText("Order #134")).not.toBeInTheDocument();
  expect(screen.getByText(langData.EN.bbsSignInAgain)).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledOnce(); expect(api.delete).not.toHaveBeenCalled();
});
