// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { StrictMode } from "react";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { render, changeLanguage } from "../testUtils/telegramLanguage";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import axios from "axios";
import { clearTelegramSessionBinding, getTelegramSessionUser, invalidateTelegramSessionIfCurrent, primeTelegramSessionBinding } from "../utils/telegramSession";
import { clearTelegramCheckoutDraft, readTelegramCheckoutDraft, saveTelegramCheckoutDraft, TELEGRAM_CHECKOUT_DRAFT_KEY } from "../utils/telegramCheckoutDraft";
import TelegramOrderDetail from "./TelegramOrderDetail";
import langData from "../lang";

vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn() } }));
afterEach(() => {
  cleanup(); clearTelegramSessionBinding(); clearTelegramCheckoutDraft(); localStorage.clear(); sessionStorage.clear(); delete window.Telegram;
  delete axios.defaults.headers.common.Authorization; vi.clearAllMocks();
});
const order = {
  id: 134, created_at: "2026-09-29T10:16:02.000000Z", status: "completed", payment_method: "ABA", order_type: "online",
  customer_name: "Snapshot Customer", customer_phone: "012345678", address_detail: "House 10",
  province: "Phnom Penh", district_khan: "Stored District", commune_sangkat: "Stored Commune", village: "Stored Village",
  shipping_method: "VET", delivery_location: "Stored Branch", delivery_note: "Call first",
  subtotal_amount: "35.00", discount_amount: "10.00", shipping_fee: "3.00", total_amount: "28.00",
  user_id: 999, telegram_chat_id: "hidden-chat", checked_by: "hidden-staff",
  items: [{ id: 1, product_id: 49, product_variant_id: 4, product_name: "Purchased Shirt", product_code: "OLD-SKU",
    selected_color: "Black", selected_size: "39", quantity: 2, price: "17.50", original_unit_price: "20.00", line_discount_amount: "10.00",
    variant: { variant_sku: "NEW-SKU", color: "Changed Blue", size: "43", selling_price: 999 } }],
};
const restored = { data: { restored: true, user: { id: 28, email: "customer@example.test", name: "Customer", role: "customer" } } };
function setup({ id = "134", token = true, telegram = true, post, get, strict = false } = {}) {
  if (token) localStorage.setItem("token", "detail-token");
  localStorage.setItem("user", JSON.stringify({ role: "admin", email: "untrusted@example.test" }));
  const listeners = new Map();
  const webApp = { platform: "ios", initData: "signed-launch", colorScheme: "dark", ready: vi.fn(),
    onEvent: vi.fn((name, callback) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(callback); }),
    offEvent: vi.fn((name, callback) => listeners.get(name)?.delete(callback)) };
  if (telegram) window.Telegram = { WebApp: webApp };
  const api = {
    post: post || vi.fn().mockResolvedValue(restored),
    get: get || vi.fn().mockResolvedValue({ data: order }),
    put: vi.fn(), patch: vi.fn(), delete: vi.fn(),
  };
  axios.create.mockReturnValue(api);
  const router = createMemoryRouter([
    { path: "/telegram-app/orders/:id", element: <TelegramOrderDetail /> },
    { path: "/telegram-app/orders", element: <p>My Orders destination</p> },
    { path: "/telegram-app/payment/:merchantTranId", element: <p>Payment destination</p> },
    { path: "/telegram-app", element: <p>Mini App destination</p> },
    { path: "/login", element: <p>Website login forbidden</p> },
  ], { initialEntries: [`/telegram-app/orders/${id}`] });
  const ui = <RouterProvider router={router} />;
  return { ...render(strict ? <StrictMode>{ui}</StrictMode> : ui), api, router, webApp, listeners };
}

it("loads directly with verified bearer and displays only purchased snapshots and stored totals", async () => {
  let resolve;
  const post = vi.fn(() => new Promise(done => { resolve = done; }));
  const { api, container } = setup({ post });
  expect(screen.getByText("Loading order...")).toBeInTheDocument();
  expect(api.get).not.toHaveBeenCalled();
  await act(async () => resolve(restored));
  await screen.findByRole("heading", { name: "Order #134" });
  expect(api.post).toHaveBeenCalledExactlyOnceWith("/telegram-mini-app/restore-session", { init_data: "signed-launch" }, { headers: { Authorization: "Bearer detail-token" } });
  expect(api.get).toHaveBeenCalledExactlyOnceWith("/orders/134", expect.objectContaining({ headers: { Authorization: "Bearer detail-token" }, signal: expect.any(AbortSignal) }));
  expect(axios.create).toHaveBeenCalledWith(expect.objectContaining({ headers: { Authorization: null } }));
  expect(screen.getByText(new Date(order.created_at).toLocaleString("en"))).toBeInTheDocument();
  expect(screen.getByText("Order Status: Completed")).toHaveClass("telegram-orders__status--completed");
  expect(screen.getByText("ABA")).toBeInTheDocument();
  const delivery = within(screen.getByRole("region", { name: langData.EN.deliveryInformation }));
  for (const value of [order.customer_name, order.customer_phone, order.address_detail, order.province, order.district_khan,
    order.commune_sangkat, order.village, order.shipping_method, order.delivery_location, order.delivery_note]) expect(delivery.getByText(value)).toBeInTheDocument();
  const item = within(screen.getByRole("article"));
  for (const value of ["Purchased Shirt", "OLD-SKU", "Black", "39", "2", "$17.50", "$35.00"]) expect(item.getByText(value)).toBeInTheDocument();
  const totals = within(screen.getByRole("region", { name: "Order totals" }));
  for (const value of ["$35.00", "-$10.00", "$3.00", "$28.00"]) expect(totals.getByText(value)).toBeInTheDocument();
  expect(screen.queryByText(/Changed Blue|NEW-SKU|hidden-chat|hidden-staff|999|Payment Approved|Paid|Payment Expired/iu)).not.toBeInTheDocument();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
  expect(container.querySelectorAll('a')).toHaveLength(1);
  expect(api.put).not.toHaveBeenCalled(); expect(api.patch).not.toHaveBeenCalled(); expect(api.delete).not.toHaveBeenCalled();
});

it("missing current variant keeps snapshots and omitted snapshot options do not use current variant", async () => {
  const first = { ...order.items[0], variant: null };
  const second = { ...order.items[0], id: 2, product_name: "Old Second Item", selected_color: null, selected_size: null, product_code: null };
  setup({ get: vi.fn().mockResolvedValue({ data: { ...order, items: [first, second] } }) });
  await screen.findByText("Purchased Shirt");
  const [a, b] = screen.getAllByRole("article").map(node => within(node));
  expect(a.getByText("Black")).toBeInTheDocument(); expect(a.getByText("39")).toBeInTheDocument();
  expect(b.queryByText("Color")).not.toBeInTheDocument(); expect(b.queryByText("Size")).not.toBeInTheDocument();
  expect(b.queryByText(langData.EN.productCodeSku)).not.toBeInTheDocument();
  expect(screen.queryByText("Changed Blue")).not.toBeInTheDocument();
});

it("renders strings as text, keeps unknown status neutral and omits absent optional delivery fields", async () => {
  const text = '<img src="x" onerror="alert(1)">';
  setup({ get: vi.fn().mockResolvedValue({ data: { ...order, status: "review_required", address_detail: null, delivery_note: null,
    items: [{ ...order.items[0], product_name: text }] } }) });
  expect(await screen.findByText(text)).toBeInTheDocument();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  expect(screen.getByText("Order Status: Not Available")).toHaveClass("telegram-orders__status--unknown");
  expect(screen.queryByText("Address Detail")).not.toBeInTheDocument(); expect(screen.queryByText("Delivery Note")).not.toBeInTheDocument();
});

it("shows stored zero totals without recomputing from items", async () => {
  setup({ get: vi.fn().mockResolvedValue({ data: { ...order, subtotal_amount: "0.00", discount_amount: "0.00", shipping_fee: "0.00", total_amount: "0.00" } }) });
  await screen.findByText("Purchased Shirt");
  const totals = within(screen.getByRole("region", { name: "Order totals" }));
  expect(totals.getAllByText("$0.00")).toHaveLength(2);
  expect(totals.getByText(langData.EN.telegramCheckoutFreeShipping)).toBeInTheDocument();
  expect(totals.getByText("-$0.00")).toBeInTheDocument();
});

it.each(["0", "-1", "abc", "1.5", "0134", "134%0A", "9007199254740992"])("rejects malformed order ID %s without requests", async id => {
  const { api } = setup({ id });
  expect(screen.getByText("Order unavailable")).toBeInTheDocument();
  expect(api.get).not.toHaveBeenCalled(); expect(api.post).not.toHaveBeenCalled();
});

it.each([403, 404])("detail %s shows only Order unavailable without clearing auth", async status => {
  setup({ get: vi.fn().mockRejectedValue({ response: { status, data: { customer_name: "Someone Else", message: "private details" } } }) });
  await screen.findByText("Order unavailable");
  expect(screen.queryByText(/Someone Else|private details/)).not.toBeInTheDocument();
  expect(screen.queryByText("Please sign in to BBS again.")).not.toBeInTheDocument();
  expect(localStorage.getItem("token")).toBe("detail-token");
});

it.each(["restore", "detail"])("temporary %s failure retains auth and Retry repeats safe loading", async stage => {
  const post = stage === "restore" ? vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(restored) : undefined;
  const get = stage === "detail" ? vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ data: order }) : undefined;
  const { api } = setup({ post, get });
  await screen.findByText("Unable to load this order");
  expect(localStorage.getItem("token")).toBe("detail-token");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(screen.getByText("Loading order...")).toBeInTheDocument();
  await screen.findByText("Purchased Shirt");
  expect(api.get).toHaveBeenCalledTimes(stage === "detail" ? 2 : 1);
  expect(api.post).toHaveBeenCalledTimes(stage === "restore" ? 2 : 1);
});

it.each([
  { token: false }, { telegram: false },
  { post: vi.fn().mockRejectedValue({ response: { status: 401 } }) },
  { post: vi.fn().mockRejectedValue({ response: { status: 403 } }) },
  { post: vi.fn().mockResolvedValue({ data: { restored: true, user: { role: "staff", email: "staff@example.test" } } }) },
])("invalid session stays inside Telegram (%#)", async options => {
  const { api } = setup(options);
  await screen.findByText("Please sign in to BBS again.");
  expect(api.get).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("link", { name: "Return to Mini App" }));
  expect(screen.getByText("Mini App destination")).toBeInTheDocument();
  expect(screen.queryByText("Website login forbidden")).not.toBeInTheDocument();
});
it("detail 401 remains in Mini App", async () => {
  setup({ get: vi.fn().mockRejectedValue({ response: { status: 401 } }) });
  await screen.findByText("Please sign in to BBS again.");
  expect(screen.getByRole("link", { name: "Return to Mini App" })).toHaveAttribute("href", "/telegram-app");
});

it("Back to My Orders works with no prior browser history", async () => {
  setup(); await screen.findByText("Purchased Shirt");
  fireEvent.click(screen.getByRole("link", { name: /Back to Orders/ }));
  expect(screen.getByText("My Orders destination")).toBeInTheDocument();
});

it("route changes clear displayed details immediately and fetch the new ID", async () => {
  let resolve;
  const get = vi.fn().mockResolvedValueOnce({ data: order }).mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  const { router, api } = setup({ get }); await screen.findByText("Purchased Shirt");
  await act(async () => router.navigate('/telegram-app/orders/135'));
  expect(screen.queryByText("Purchased Shirt")).not.toBeInTheDocument();
  expect(screen.getByText("Loading order...")).toBeInTheDocument();
  await act(async () => resolve({ data: { ...order, id: 135, customer_name: "Second Customer Snapshot" } }));
  expect(screen.getByRole("heading", { name: "Order #135" })).toBeInTheDocument();
  expect(api.get.mock.calls.map(([url]) => url)).toEqual(['/orders/134', '/orders/135']);
  expect(api.post).toHaveBeenCalledOnce();
});

it.each(["route", "token", "launch", "unmount"])("late detail response after %s change is ignored", async change => {
  let resolve;
  const get = vi.fn().mockImplementationOnce(() => new Promise(done => { resolve = done; })).mockResolvedValue({ data: { ...order, id: 135, items: [] } });
  const { router, webApp, unmount } = setup({ get });
  await waitFor(() => expect(get).toHaveBeenCalledOnce());
  if (change === "route") await act(async () => router.navigate('/telegram-app/orders/135'));
  if (change === "token") localStorage.setItem("token", "different-token");
  if (change === "launch") webApp.initData = "different-launch";
  if (change === "unmount") unmount();
  await act(async () => resolve({ data: order }));
  expect(screen.queryByText("Purchased Shirt")).not.toBeInTheDocument();
  if (["token", "launch"].includes(change)) expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
  if (change === "route") expect(screen.getByRole("heading", { name: "Order #135" })).toBeInTheDocument();
});

it.each(["userChanged", "storage", "focus", "visibilitychange", "activated"])("removes already displayed details after account change via %s", async event => {
  const { listeners, webApp } = setup(); await screen.findByText("Purchased Shirt");
  act(() => {
    if (event === "activated") webApp.initData = "different-launch";
    else localStorage.setItem("token", "different-token");
    if (event === "activated") listeners.get(event).forEach(callback => callback());
    else if (event === "visibilitychange") document.dispatchEvent(new Event(event));
    else window.dispatchEvent(new Event(event));
  });
  expect(screen.queryByText("Snapshot Customer")).not.toBeInTheDocument();
  expect(screen.queryByText("Purchased Shirt")).not.toBeInTheDocument();
  expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
});

it("does not fetch after session changes during restoration", async () => {
  let resolve;
  const post = vi.fn(() => new Promise(done => { resolve = done; }));
  const { api, webApp } = setup({ post }); webApp.initData = "changed-launch";
  await act(async () => resolve(restored));
  expect(api.get).not.toHaveBeenCalled();
  expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
});

it("never displays a response for a different ID", async () => {
  setup({ get: vi.fn().mockResolvedValue({ data: { ...order, id: 135 } }) });
  await screen.findByText("Order unavailable");
  expect(screen.queryByText("Snapshot Customer")).not.toBeInTheDocument();
});

it("follows live theme and cleans listeners under StrictMode", async () => {
  const { api, listeners, webApp, unmount } = setup({ strict: true });
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  await screen.findByText("Purchased Shirt");
  for (const theme of ["light", "dark"]) {
    act(() => { webApp.colorScheme = theme; listeners.get("themeChanged").forEach(callback => callback()); });
    expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", theme);
  }
  expect(api.post).toHaveBeenCalledOnce(); expect(api.get).toHaveBeenCalledOnce();
  expect(listeners.get("themeChanged").size).toBe(1); expect(listeners.get("activated").size).toBe(1);
  unmount();
  expect(listeners.get("themeChanged").size).toBe(0); expect(listeners.get("activated").size).toBe(0);
  expect(api.get.mock.calls[0][1].signal.aborted).toBe(true);
});

it("translates structural labels and dates live while preserving purchased snapshots, totals and navigation", async () => {
  const snapshot = JSON.stringify(order);
  const { api, webApp, listeners } = setup();
  await screen.findByText("Purchased Shirt");
  for (const [lang, locale] of [["EN", "en"], ["KH", "km"], ["CN", "zh-CN"]]) {
    changeLanguage(lang);
    const t = langData[lang];
    expect(screen.getByRole("heading", { name: `${t.orderNumber} #134` })).toBeInTheDocument();
    const summary = within(screen.getByRole("region", { name: t.orderSummary }));
    expect(summary.getByText(`${t.orderStatus}: ${t.completed}`)).toHaveClass("telegram-orders__status--completed");
    expect(summary.getByText(t.paymentMethod)).toBeInTheDocument();
    expect(summary.getByText("ABA")).toBeInTheDocument();
    expect(summary.getByText(new Date(order.created_at).toLocaleString(locale))).toHaveAttribute("datetime", order.created_at);
    const delivery = within(screen.getByRole("region", { name: t.deliveryInformation }));
    for (const key of ["customer", "phone", "shippingMethod", "deliveryLocation", "addressDetail", "province", "districtKhan", "communeSangkat", "village", "deliveryNote"]) {
      expect(delivery.getByText(t[key])).toBeInTheDocument();
    }
    for (const value of [order.customer_name, order.customer_phone, order.address_detail, order.province, order.district_khan,
      order.commune_sangkat, order.village, order.shipping_method, order.delivery_location, order.delivery_note]) expect(delivery.getByText(value)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: t.orderItems })).toBeInTheDocument();
    const item = within(screen.getByRole("article"));
    for (const key of ["productCodeSku", "color", "size", "quantity", "unitPrice", "lineTotal"]) expect(item.getByText(t[key])).toBeInTheDocument();
    for (const value of ["Purchased Shirt", "OLD-SKU", "Black", "39", "2", "$17.50", "$35.00"]) expect(item.getByText(value)).toBeInTheDocument();
    const totals = within(screen.getByRole("region", { name: t.orderTotals }));
    for (const key of ["subtotal", "discountAmount", "shipping", "total"]) expect(totals.getByText(t[key])).toBeInTheDocument();
    for (const value of ["$35.00", "-$10.00", "$3.00", "$28.00"]) expect(totals.getByText(value)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: `← ${t.backToOrders}` })).toHaveAttribute("href", "/telegram-app/orders");
    expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
    expect(localStorage.getItem("token")).toBe("detail-token");
    expect(webApp.initData).toBe("signed-launch");
    expect(listeners.get("themeChanged").size).toBe(1);
    expect(listeners.get("activated").size).toBe(1);
    expect(api.post).toHaveBeenCalledOnce();
    expect(api.get.mock.calls.map(([path]) => path)).toEqual(["/orders/134"]);
    expect(JSON.stringify(order)).toBe(snapshot);
    expect(screen.queryByText(/Changed Blue|NEW-SKU|hidden-chat|hidden-staff/)).not.toBeInTheDocument();
  }
  fireEvent.click(screen.getByRole("link", { name: `← ${langData.CN.backToOrders}` }));
  expect(screen.getByText("My Orders destination")).toBeInTheDocument();
});

it.each(["review_required", "approved", "paid", "expired", "", null])("keeps unknown order status %s neutral through language changes", async status => {
  const { api } = setup({ get: vi.fn().mockResolvedValue({ data: { ...order, status, created_at: null, items: [] } }) });
  await screen.findByRole("heading", { name: "Order #134" });
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    const t = langData[lang];
    expect(screen.getByText(`${t.orderStatus}: ${t.notAvailable}`)).toHaveClass("telegram-orders__status--unknown");
    expect(screen.getByText(t.orderDateUnavailable)).toBeInTheDocument();
    expect(screen.getByText(t.orderItemsUnavailable)).toBeInTheDocument();
    expect(screen.queryByText(/approved|paid|expired|review_required/i)).not.toBeInTheDocument();
  }
  expect(api.get).toHaveBeenCalledOnce();
});

it.each(["loading", "unavailable", "error", "signin"])("translates %s guidance live without repeating restoration or detail requests", async state => {
  const options = state === "loading" ? { post: vi.fn(() => new Promise(() => {})) }
    : state === "unavailable" ? { get: vi.fn().mockRejectedValue({ response: { status: 404 } }) }
      : state === "error" ? { get: vi.fn().mockRejectedValue(new Error("private details")) }
        : { token: false };
  const { api } = setup(options);
  const key = { loading: "loadingOrder", unavailable: "orderUnavailable", error: "orderLoadFailed", signin: "bbsSignInAgain" }[state];
  await screen.findByText(langData.EN[key]);
  const postCalls = api.post.mock.calls.length, getCalls = api.get.mock.calls.length;
  for (const lang of ["EN", "KH", "CN"]) {
    changeLanguage(lang);
    const t = langData[lang];
    expect(screen.getByRole("heading", { name: t.orderDetail })).toBeInTheDocument();
    expect(screen.getByText(t[key])).toBeInTheDocument();
    if (state === "error") expect(screen.getByRole("button", { name: t.retry })).toBeInTheDocument();
    if (state === "signin") expect(screen.getByRole("link", { name: t.returnToMiniApp })).toHaveAttribute("href", "/telegram-app");
    expect(api.post).toHaveBeenCalledTimes(postCalls);
    expect(api.get).toHaveBeenCalledTimes(getCalls);
    expect(screen.queryByText("private details")).not.toBeInTheDocument();
  }
});

it("order-detail 401 clears matching auth but preserves the scoped draft and preferences", async () => {
  let reject;
  const get = vi.fn(() => new Promise((_resolve, fail) => { reject = fail; }));
  const { api } = setup({ get }); await waitFor(() => expect(get).toHaveBeenCalledOnce());
  saveTelegramCheckoutDraft({ selectedAddressId: 3, deliveryLocation: "Keep branch", deliveryNote: "Keep note" });
  const storedDraft = sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY);
  localStorage.setItem("lang", "CN"); localStorage.setItem("bbs.theme", "dark");
  await act(async () => reject({ response: { status: 401 } }));
  expect(screen.getByText(langData.EN.bbsSignInAgain)).toBeInTheDocument();
  expect(localStorage.getItem("token")).toBeNull(); expect(localStorage.getItem("user")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull(); expect(axios.defaults.headers.common.Authorization).toBeUndefined();
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBe(storedDraft);
  expect(localStorage.getItem("lang")).toBe("CN"); expect(localStorage.getItem("bbs.theme")).toBe("dark");
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  expect(api.delete).not.toHaveBeenCalled();
  expect(api.post.mock.calls.map(([path]) => path)).toEqual(["/telegram-mini-app/restore-session"]);
});

it.each([false, true])("old detail 401 preserves a newer verified session (unmounted=%s)", async unmounted => {
  let reject;
  const get = vi.fn(() => new Promise((_resolve, fail) => { reject = fail; }));
  const { api, unmount } = setup({ get }); await waitFor(() => expect(get).toHaveBeenCalledOnce());
  const nextUser = { id: 99, email: "next@example.test", role: "customer" };
  localStorage.setItem("token", "new-detail-token"); localStorage.setItem("user", JSON.stringify(nextUser));
  axios.defaults.headers.common.Authorization = "Bearer new-detail-token";
  primeTelegramSessionBinding({ token: "new-detail-token", initData: "signed-launch", account: nextUser, user: nextUser });
  const nextDraft = saveTelegramCheckoutDraft({ deliveryNote: "Next customer only" });
  if (unmounted) unmount();
  await act(async () => reject({ response: { status: 401 } }));
  expect(localStorage.getItem("token")).toBe("new-detail-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(nextUser);
  expect(getTelegramSessionUser()).toEqual(nextUser); expect(readTelegramCheckoutDraft()).toEqual(nextDraft);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer new-detail-token");
  expect(api.delete).not.toHaveBeenCalled();
});

it("detail 401 arriving after route unmount invalidates its still-current token", async () => {
  let reject;
  const get = vi.fn(() => new Promise((_resolve, fail) => { reject = fail; }));
  const { unmount } = setup({ get }); await waitFor(() => expect(get).toHaveBeenCalledOnce());
  unmount(); await act(async () => reject({ response: { status: 401 } }));
  expect(localStorage.getItem("token")).toBeNull(); expect(getTelegramSessionUser()).toBeNull();
});

it.each([undefined, 500, 503, 403, 404])("detail failure %s retains auth and safe resource/network handling", async status => {
  const { api } = setup({ get: vi.fn().mockRejectedValue(status ? { response: { status } } : new Error("offline")) });
  await screen.findByText([403, 404].includes(status) ? langData.EN.orderUnavailable : langData.EN.orderLoadFailed);
  expect(localStorage.getItem("token")).toBe("detail-token");
  expect(getTelegramSessionUser()).toEqual(restored.data.user);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer detail-token");
  expect(api.delete).not.toHaveBeenCalled();
});

it("shared invalidation removes already rendered order/customer snapshots", async () => {
  const { api } = setup(); await screen.findByText("Purchased Shirt");
  act(() => invalidateTelegramSessionIfCurrent("detail-token"));
  expect(screen.queryByText("Purchased Shirt")).not.toBeInTheDocument();
  expect(screen.queryByText("Snapshot Customer")).not.toBeInTheDocument();
  expect(screen.getByText(langData.EN.bbsSignInAgain)).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledOnce(); expect(api.delete).not.toHaveBeenCalled();
});


it.each([0, "0.00", 3, null, undefined, "", "invalid", false, -1])("formats historical shipping %s without inventing a reason", async fee => {
  setup({ get: vi.fn().mockResolvedValue({ data: { ...order, shipping_fee: fee } }) });
  await screen.findByText("Purchased Shirt");
  const totals = within(screen.getByRole("region", { name: "Order totals" }));
  const row = totals.getByText(langData.EN.shipping).closest("div");
  expect(within(row).getByText("VET")).toBeInTheDocument();
  expect(row.querySelector("dd")).toHaveTextContent(fee === 0 || fee === "0.00" ? langData.EN.telegramCheckoutFreeShipping : fee === 3 ? "$3.00" : langData.EN.notAvailable);
  expect(totals.getByText(langData.EN.discountAmount)).toBeInTheDocument();
  expect(totals.queryByText(langData.EN.repeatCustomerOffer)).not.toBeInTheDocument();
  expect(totals.queryByText(langData.EN.freeDeliveryTwoPairsShoes)).not.toBeInTheDocument();
});

const recoverable = { order_id: 134, merchant_tran_id: "BBS-OWNED-ATTEMPT", status: "pending", expires_at: "2026-01-01T00:00:00Z" };
function recoveryGet(payment = recoverable, overrides = {}) {
  return vi.fn(async url => ({ data: url === "/me/recoverable-payment"
    ? { recoverable_payment: payment } : { ...order, status: "pending", ...overrides } }));
}

it.each(["pending", "processing", "expired", "declined", "cancelled", "failed"])("resumes only the current order's backend-selected %s payment without mutating it", async status => {
  const { api, router } = setup({ get: recoveryGet({ ...recoverable, status }) });
  const link = await screen.findByRole("link", { name: langData.EN.resumePayment });
  expect(link).toHaveAttribute("href", "/telegram-app/payment/BBS-OWNED-ATTEMPT");
  expect(screen.getByText(`${langData.EN.status}: ${langData.EN[`paymentSimulatorStatus_${status}`]} ·`)).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith("/me/recoverable-payment", expect.objectContaining({ headers: { Authorization: "Bearer detail-token" } }));
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session"]);
  expect(api.put).not.toHaveBeenCalled(); expect(api.patch).not.toHaveBeenCalled(); expect(api.delete).not.toHaveBeenCalled();
  expect(router.state.location.pathname).toBe("/telegram-app/orders/134");
  fireEvent.click(link);
  await screen.findByText("Payment destination");
  expect(router.state.location.pathname).toBe("/telegram-app/payment/BBS-OWNED-ATTEMPT");
});

it.each([
  null,
  { ...recoverable, order_id: 999 },
  { ...recoverable, status: "approved" },
  { ...recoverable, status: "unknown" },
  { ...recoverable, merchant_tran_id: null },
  { ...recoverable, expires_at: null },
  { ...recoverable, status: "processing", expires_at: null },
])("does not offer unrelated, legacy or unavailable payment recovery (%#)", async payment => {
  const get = recoveryGet(payment);
  setup({ get });
  await screen.findByText("Purchased Shirt");
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole("link", { name: langData.EN.resumePayment })).not.toBeInTheDocument();
  expect(localStorage.getItem("token")).toBe("detail-token");
});

it.each([{ status: "completed" }, { payment_method: "KHQR" }, { order_type: "walk_in" }])("does not fetch recovery for an ineligible order (%#)", async overrides => {
  const get = recoveryGet(recoverable, overrides);
  setup({ get });
  await screen.findByText("Purchased Shirt");
  expect(get).toHaveBeenCalledTimes(1);
});

it("keeps order details usable if optional recovery lookup fails", async () => {
  const get = recoveryGet();
  get.mockImplementationOnce(async () => ({ data: { ...order, status: "pending" } })).mockRejectedValueOnce(new Error("offline"));
  setup({ get });
  await screen.findByText("Purchased Shirt");
  expect(screen.queryByRole("link", { name: langData.EN.resumePayment })).not.toBeInTheDocument();
  expect(localStorage.getItem("token")).toBe("detail-token");
});

it("cleans up the current session on recovery 401 inside Telegram", async () => {
  const get = vi.fn().mockResolvedValueOnce({ data: { ...order, status: "pending" } }).mockRejectedValueOnce({ response: { status: 401 } });
  const { router } = setup({ get });
  await screen.findByText(langData.EN.bbsSignInAgain);
  expect(localStorage.getItem("token")).toBeNull();
  expect(router.state.location.pathname).toBe("/telegram-app/orders/134");
  expect(screen.queryByText("Website login forbidden")).not.toBeInTheDocument();
});

it("discards late recovery after the open order changes", async () => {
  let resolve;
  const get = vi.fn(url => url === "/me/recoverable-payment" ? new Promise(done => { resolve = done; })
    : Promise.resolve({ data: url === "/orders/134" ? { ...order, status: "pending" } : { ...order, id: 135 } }));
  const { router } = setup({ get });
  await screen.findByText("Purchased Shirt");
  await act(async () => router.navigate("/telegram-app/orders/135"));
  await screen.findByRole("heading", { name: "Order #135" });
  await act(async () => resolve({ data: { recoverable_payment: recoverable } }));
  expect(screen.queryByRole("link", { name: langData.EN.resumePayment })).not.toBeInTheDocument();
});

it("localizes recovery in EN/KH/CN without refetching or changing payment state", async () => {
  const { api } = setup({ get: recoveryGet() });
  await screen.findByRole("link", { name: langData.EN.resumePayment });
  for (const lang of ["KH", "CN", "EN"]) {
    changeLanguage(lang);
    expect(screen.getByRole("link", { name: langData[lang].resumePayment })).toHaveAttribute("href", "/telegram-app/payment/BBS-OWNED-ATTEMPT");
  }
  expect(api.get).toHaveBeenCalledTimes(2);
  expect(localStorage.getItem("token")).toBe("detail-token");
});
