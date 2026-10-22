// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, changeLanguage } from "../testUtils/telegramLanguage";
import langData from "../lang";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import axios from "axios";
import { clearTelegramSessionBinding, getTelegramSessionUser, invalidateTelegramSessionIfCurrent, primeTelegramSessionBinding } from "../utils/telegramSession";
import { clearTelegramCheckoutDraft, readTelegramCheckoutDraft, saveTelegramCheckoutDraft, TELEGRAM_CHECKOUT_DRAFT_KEY } from "../utils/telegramCheckoutDraft";
import TelegramCart from "./TelegramCart";
vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn() } }));
vi.mock("../utils/sounds", () => ({ playSuccess: vi.fn(), playError: vi.fn() }));
import { playSuccess, playError } from "../utils/sounds";
afterEach(() => {
  cleanup(); clearTelegramSessionBinding(); clearTelegramCheckoutDraft(); localStorage.clear(); sessionStorage.clear(); delete window.Telegram;
  delete axios.defaults.headers.common.Authorization; vi.restoreAllMocks(); vi.clearAllMocks();
});
const customer = { id: 28, role: "customer", email: "customer@example.com" };
const items = [
  { id: 1, quantity: 2, selected_color: "Blue", selected_size: "M", product: { name: "Shoe", image_url: "/shoe.jpg", selling_price: 99 }, variant: { selling_price: 12, color: "Blue", size: "M" } },
  { id: 2, quantity: 3, product: { name: "Hat", selling_price: 5 } },
];
function setup(cart = () => Promise.resolve({ data: items }), { token = true, mismatch = false } = {}) {
  if (token) localStorage.setItem("token", "cart-token");
  window.Telegram = { WebApp: { platform: "ios", initData: "launch", colorScheme: "dark", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  const get = vi.fn((url) => url === "/me" ? Promise.resolve({ data: { email: mismatch ? "other@example.com" : "customer@example.com", role: "customer" } }) : cart());
  const post = vi.fn().mockResolvedValue({ data: { restored: !mismatch, user: customer } });
  const put = vi.fn();
  const remove = vi.fn();
  axios.create.mockReturnValue({ get, post, put, delete: remove });
  const view = render(<MemoryRouter><Routes><Route path="/" element={<TelegramCart />} /><Route path="/telegram-app/checkout" element={<p>Telegram checkout destination</p>} /></Routes></MemoryRouter>);
  return { ...view, get, post, put, remove };
}
it("loads verified cart and displays API prices, quantities, totals without extra requests", async () => {
  const { get, post } = setup();
  expect(screen.getByText("Loading cart...")).toBeInTheDocument();
  await screen.findByText("Shoe");
  expect(screen.getByAltText("Shoe")).toHaveAttribute("src", "/shoe.jpg");
  const line = within(screen.getAllByRole("article")[0]);
  for (const value of ["Blue", "M", "2", "$12.00", "$24.00"]) expect(line.getByText(value)).toBeInTheDocument();
  expect(screen.getByText("$39.00")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: langData.EN.orderSummary })).toBeInTheDocument();
  expect(screen.getByText(langData.EN.cartUi.finalShipping)).toBeInTheDocument();
  expect(screen.getByText("$5.00")).toBeInTheDocument();
  expect(screen.getByLabelText("No product image")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /clear cart|checkout/i })).not.toBeInTheDocument();
  expect(get).toHaveBeenCalledWith("/cart", expect.objectContaining({ headers: { Authorization: "Bearer cart-token" } }));
  expect(get.mock.calls.map(([url]) => url)).toEqual(["/cart"]);
  expect(post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session"]);
  expect(screen.getByRole("link", { name: /Back to Shop/ })).toHaveAttribute("href", "/telegram-app/shop");
});
it("shows empty cart", async () => {
  setup(() => Promise.resolve({ data: [] }));
  expect(await screen.findByText("Your cart is empty.")).toBeInTheDocument();
  expect(screen.getByText(langData.EN.browseProducts)).toBeInTheDocument();
  expect(document.querySelector(".telegram-cart__empty > .bi-bag")).toHaveAttribute("aria-hidden", "true");
  expect(screen.getByRole("link", { name: langData.EN.browseProductsAction })).toHaveAttribute("href", "/telegram-app/shop");
});
it("refetches after retry", async () => {
  const cart = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ data: items });
  setup(cart);
  await screen.findByText("Unable to load cart");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText("Shoe");
  expect(cart).toHaveBeenCalledTimes(2);
});
it("handles cart 401 inside Mini App", async () => {
  setup(() => Promise.reject({ response: { status: 401 } }));
  await screen.findByText("Please sign in to BBS again.");
  expect(screen.getByRole("link", { name: "Return to Mini App" })).toHaveAttribute("href", "/telegram-app");
  expect(screen.queryByText("Shoe")).not.toBeInTheDocument();
});
it.each([{ token: false }, { mismatch: true }])("does not load cart for unsafe session %j", async (options) => {
  const { get } = setup(undefined, options);
  await screen.findByText("Please sign in to BBS again.");
  expect(get.mock.calls.some(([url]) => url === "/cart")).toBe(false);
});

it("updates by cart-item ID, blocks duplicate clicks and recalculates server-returned prices", async () => {
  const { put } = setup();
  let resolve;
  put.mockImplementation(() => new Promise(r => { resolve = r; }));
  const button = await screen.findByRole("button", { name: "Increase quantity: Shoe" });
  fireEvent.click(button); fireEvent.click(button);
  expect(button).toBeDisabled();
  expect(screen.getByText("Updating...")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Remove Hat" })).toBeEnabled();
  await waitFor(() => expect(put).toHaveBeenCalledExactlyOnceWith("/cart/1", { quantity: 3 }, { headers: { Authorization: "Bearer cart-token" } }));
  await act(async () => resolve({ data: { item: { ...items[0], quantity: 3, variant: { ...items[0].variant, selling_price: 13 } } } }));
  expect(screen.getByText("$13.00")).toBeInTheDocument();
  expect(screen.getByText("$39.00")).toBeInTheDocument();
  expect(screen.getByText("$54.00")).toBeInTheDocument();
});
it("decreases to one without deleting", async () => {
  const { put, remove } = setup();
  put.mockResolvedValue({ data: { item: { ...items[0], quantity: 1 } } });
  fireEvent.click(await screen.findByRole("button", { name: "Decrease quantity: Shoe" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Decrease quantity: Shoe" })).toBeDisabled());
  expect(put).toHaveBeenCalledWith("/cart/1", { quantity: 1 }, expect.any(Object));
  expect(remove).not.toHaveBeenCalled();
  expect(screen.getByText("$27.00")).toBeInTheDocument();
});
it("stock failure preserves quantity and subtotal", async () => {
  const { put } = setup();
  put.mockRejectedValue({ response: { status: 400, data: { message: "Cannot add more than available stock" } } });
  fireEvent.click(await screen.findByRole("button", { name: "Increase quantity: Shoe" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Cannot add more than available stock");
  expect(within(screen.getAllByRole("article")[0]).getByText("2")).toBeInTheDocument();
  expect(screen.getByText("$39.00")).toBeInTheDocument();
});
it("removes exact item, updates subtotal, then shows empty cart", async () => {
  const { remove } = setup();
  let resolve;
  remove.mockImplementationOnce(() => new Promise(r => { resolve = r; })).mockResolvedValue({ data: {} });
  const button = await screen.findByRole("button", { name: "Remove Shoe" });
  fireEvent.click(button); fireEvent.click(button);
  expect(button).toBeDisabled();
  expect(screen.getByText("Removing...")).toBeInTheDocument();
  await waitFor(() => expect(remove).toHaveBeenCalledExactlyOnceWith("/cart/1", { headers: { Authorization: "Bearer cart-token" } }));
  await act(async () => resolve({ data: {} }));
  expect(screen.queryByText("Shoe")).not.toBeInTheDocument();
  expect(document.querySelector(".telegram-cart__subtotal")).toHaveTextContent("$15.00");
  fireEvent.click(screen.getByRole("button", { name: "Remove Hat" }));
  expect(await screen.findByText("Your cart is empty.")).toBeInTheDocument();
  expect(remove).toHaveBeenLastCalledWith("/cart/2", expect.any(Object));
  expect(playSuccess).toHaveBeenCalledTimes(2);
  expect(playError).not.toHaveBeenCalled();
});
it("handles mutation 401 locally", async () => {
  const { put } = setup();
  put.mockRejectedValue({ response: { status: 401 } });
  fireEvent.click(await screen.findByRole("button", { name: "Increase quantity: Shoe" }));
  await screen.findByText("Please sign in to BBS again.");
  expect(screen.getByRole("link", { name: "Return to Mini App" })).toHaveAttribute("href", "/telegram-app");
});
it("failed removal retains the item and hides unsafe error details", async () => {
  const { remove } = setup();
  remove.mockRejectedValue({ response: { status: 500, data: { message: "private stack trace" } } });
  fireEvent.click(await screen.findByRole("button", { name: "Remove Shoe" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Unable to remove this item.");
  expect(screen.getByText("Shoe")).toBeInTheDocument();
  expect(playError).toHaveBeenCalledTimes(1);
  expect(playSuccess).not.toHaveBeenCalled();
});

it("Checkout navigates to Telegram checkout for a loaded customer cart", async () => {
  setup();
  fireEvent.click(await screen.findByRole("link", { name: langData.EN.telegramCartCheckout }));
  expect(screen.getByText("Telegram checkout destination")).toBeInTheDocument();
});
it("hides Checkout for an empty or invalid session cart", async () => {
  setup(() => Promise.resolve({ data: [] }));
  await screen.findByText("Your cart is empty.");
  expect(screen.queryByRole("link", { name: langData.EN.telegramCartCheckout })).not.toBeInTheDocument();
});

it("translates live without resetting cart quantities, source values, theme or requests", async () => {
  const lines = [{ ...items[0], variant: { ...items[0].variant, color: "Black", size: "39" } }];
  const api = setup(() => Promise.resolve({ data: lines }));
  await screen.findByText("Shoe");
  api.put.mockResolvedValue({ data: { item: { ...lines[0], quantity: 3 } } });
  fireEvent.click(screen.getByRole("button", { name: "Increase quantity: Shoe" }));
  await screen.findAllByText("$36.00");
  const main = screen.getByRole("main");
  const counts = [api.get.mock.calls.length, api.post.mock.calls.length, api.put.mock.calls.length];
  for (const code of ["EN", "KH", "CN"]) {
    changeLanguage(code); const t = langData[code];
    expect(screen.getByRole("heading", { name: t.cart })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: t.orderSummary })).toBeInTheDocument();
    expect(screen.getByText(t.cartUi.finalShipping)).toBeInTheDocument();
    for (const key of ["color", "size", "quantity", "unitPrice", "lineTotal"]) expect(screen.getByText(t[key])).toBeInTheDocument();
    for (const value of ["Shoe", "Black", "39", "3", "$12.00"]) expect(screen.getByText(value)).toBeInTheDocument();
    expect(screen.getByRole("main")).toBe(main);
    expect(main).toHaveAttribute("data-telegram-theme", "dark");
    expect(screen.getByRole("link", { name: t.telegramCartCheckout })).toHaveAttribute("href", "/telegram-app/checkout");
  }
  expect([api.get.mock.calls.length, api.post.mock.calls.length, api.put.mock.calls.length]).toEqual(counts);
  api.remove.mockResolvedValue({});
  fireEvent.click(screen.getByRole("button", { name: `${langData.CN.remove} Shoe` }));
  await screen.findByText(langData.CN.cartEmpty);
  expect(api.remove).toHaveBeenCalledExactlyOnceWith("/cart/1", expect.any(Object));
});

it("keeps stock error as a stable outcome while language changes", async () => {
  const api = setup(); await screen.findByText("Shoe");
  api.put.mockRejectedValue({ response: { status: 422, data: { message: "Not enough stock" } } });
  fireEvent.click(screen.getByRole("button", { name: "Increase quantity: Shoe" }));
  await screen.findByText(langData.EN.notEnoughStock);
  for (const code of ["KH", "CN"]) {
    changeLanguage(code); expect(screen.getByRole("alert")).toHaveTextContent(langData[code].notEnoughStock);
    expect(screen.getAllByRole("article")[0]).toHaveTextContent("$24.00");
  }
  expect(api.put).toHaveBeenCalledTimes(1);
});

async function pendingCartRequest(method) {
  let reject;
  const request = vi.fn(() => new Promise((_resolve, fail) => { reject = fail; }));
  const api = setup(method === "GET" ? request : undefined);
  if (method === "GET") await waitFor(() => expect(request).toHaveBeenCalledOnce());
  else {
    await screen.findByText("Shoe");
    (method === "PUT" ? api.put : api.remove).mockImplementation(request);
    fireEvent.click(screen.getByRole("button", { name: method === "PUT" ? "Increase quantity: Shoe" : "Remove Shoe" }));
    await waitFor(() => expect(request).toHaveBeenCalledOnce());
  }
  return { ...api, reject: failure => reject(failure) };
}

it.each(["GET", "PUT", "DELETE"])("cart %s 401 clears matching auth and keeps customer draft, preferences and server cart intact", async method => {
  const api = await pendingCartRequest(method);
  saveTelegramCheckoutDraft({ selectedAddressId: 7, deliveryLocation: "Saved branch", deliveryNote: "Keep my note", paymentMethod: "ABA" });
  const beforeDraft = sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY);
  localStorage.setItem("lang", "CN"); localStorage.setItem("bbs.theme", "dark"); localStorage.setItem("cart", "guest cart");
  const events = vi.spyOn(window, "dispatchEvent");
  await act(async () => api.reject({ response: { status: 401 } }));
  expect(screen.getByText(langData.EN.bbsSignInAgain)).toBeInTheDocument();
  expect(screen.queryByText("Shoe")).not.toBeInTheDocument();
  expect(localStorage.getItem("token")).toBeNull(); expect(localStorage.getItem("user")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull(); expect(axios.defaults.headers.common.Authorization).toBeUndefined();
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBe(beforeDraft);
  expect(localStorage.getItem("lang")).toBe("CN"); expect(localStorage.getItem("bbs.theme")).toBe("dark");
  expect(localStorage.getItem("cart")).toBe("guest cart");
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  expect(events.mock.calls.map(([event]) => event.type)).toEqual(["userChanged", "cartUpdated"]);
  expect(api.remove.mock.calls.map(([path]) => path)).toEqual(method === "DELETE" ? ["/cart/1"] : []);
  expect(api.post.mock.calls.map(([path]) => path)).toEqual(["/telegram-mini-app/restore-session"]);
});

it.each(["GET", "PUT", "DELETE"])("late cart %s 401 cannot invalidate a newer customer's token or binding", async method => {
  const api = await pendingCartRequest(method);
  const nextUser = { id: 29, email: "new@example.test", role: "customer" };
  localStorage.setItem("token", "next-token"); localStorage.setItem("user", JSON.stringify(nextUser));
  axios.defaults.headers.common.Authorization = "Bearer next-token";
  primeTelegramSessionBinding({ token: "next-token", initData: "launch", account: nextUser, user: nextUser });
  const nextDraft = saveTelegramCheckoutDraft({ selectedAddressId: 9, deliveryNote: "New customer note" });
  await act(async () => api.reject({ response: { status: 401 } }));
  expect(localStorage.getItem("token")).toBe("next-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(nextUser);
  expect(getTelegramSessionUser()).toEqual(nextUser);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer next-token");
  expect(readTelegramCheckoutDraft()).toEqual(nextDraft);
  expect(screen.queryByText("Shoe")).not.toBeInTheDocument();
  expect(api.remove.mock.calls.some(([path]) => path === "/cart")).toBe(false);
});

it.each(["GET", "PUT", "DELETE"])("late cart %s 401 still invalidates the matching token after its page unmounts", async method => {
  const api = await pendingCartRequest(method);
  api.unmount();
  await act(async () => api.reject({ response: { status: 401 } }));
  expect(localStorage.getItem("token")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(api.remove.mock.calls.some(([path]) => path === "/cart")).toBe(false);
});

it.each([undefined, 500, 503, 403, 404])("cart GET failure %s retains auth and Retry behavior", async status => {
  const api = setup(() => Promise.reject(status ? { response: { status } } : new Error("offline")));
  await screen.findByRole("button", { name: "Retry" });
  expect(localStorage.getItem("token")).toBe("cart-token");
  expect(getTelegramSessionUser()).toEqual(customer);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer cart-token");
  expect(api.remove).not.toHaveBeenCalled();
});

it.each([403, 404, 500, 503])("cart mutation failure %s preserves current session and rendered cart", async status => {
  const api = setup(); await screen.findByText("Shoe");
  api.put.mockRejectedValue({ response: { status } });
  fireEvent.click(screen.getByRole("button", { name: "Increase quantity: Shoe" }));
  await screen.findByRole("alert");
  expect(screen.getByText("Shoe")).toBeInTheDocument();
  expect(localStorage.getItem("token")).toBe("cart-token"); expect(getTelegramSessionUser()).toEqual(customer);
  expect(api.remove).not.toHaveBeenCalled();
});

it("shared auth invalidation immediately removes an already displayed cart without deleting it", async () => {
  const api = setup(); await screen.findByText("Shoe");
  act(() => invalidateTelegramSessionIfCurrent("cart-token"));
  expect(screen.getByText(langData.EN.bbsSignInAgain)).toBeInTheDocument();
  expect(screen.queryByText("Shoe")).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: langData.EN.telegramCartCheckout })).not.toBeInTheDocument();
  expect(api.remove).not.toHaveBeenCalled(); expect(api.put).not.toHaveBeenCalled();
  expect(api.get).toHaveBeenCalledOnce();
});


it("retains the image fallback and accessible icon-control names", async () => {
  const { put, remove } = setup();
  fireEvent.error(await screen.findByAltText("Shoe"));
  expect(screen.getAllByRole("img", { name: langData.EN.noProductImage })).toHaveLength(2);
  for (const [name, icon] of [["Decrease quantity: Shoe", "bi-dash"], ["Increase quantity: Shoe", "bi-plus"], ["Remove Shoe", "bi-trash"]]) {
    expect(screen.getByRole("button", { name }).querySelector(`.${icon}`)).toHaveAttribute("aria-hidden", "true");
  }
  expect(put).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
});
