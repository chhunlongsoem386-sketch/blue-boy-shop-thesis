// @vitest-environment jsdom
import { selectTelegramLanguage } from "../testUtils/telegramLanguage";
import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import { TelegramLanguageProvider } from "../context/TelegramLanguageContext";
import langData from "../lang";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import axios from "axios";
import { clearTelegramSessionBinding, getTelegramSessionUser, invalidateTelegramSessionIfCurrent, primeTelegramSessionBinding } from "../utils/telegramSession";
import TelegramAddToCart from "./TelegramAddToCart";
import { clearTelegramCheckoutDraft, saveTelegramCheckoutDraft, TELEGRAM_CHECKOUT_DRAFT_KEY } from "../utils/telegramCheckoutDraft";
import TelegramLanguageSelector from "./TelegramLanguageSelector";
import { playAddToCart, playError } from "../utils/sounds";
function LanguageOwner({ children, initialLang }) {
  const [lang, setLang] = useState(initialLang);
  return <TelegramLanguageProvider lang={lang} setLang={setLang}><TelegramLanguageSelector />{children}</TelegramLanguageProvider>;
}
vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn() } }));
vi.mock("../utils/sounds", () => ({ playAddToCart: vi.fn(), playError: vi.fn() }));
afterEach(() => { cleanup(); clearTelegramCheckoutDraft(); clearTelegramSessionBinding(); delete axios.defaults.headers.common.Authorization; sessionStorage.clear(); localStorage.clear(); delete window.Telegram; vi.restoreAllMocks(); vi.clearAllMocks(); });
const variant = { id: 12, color: "Blue", size: "M", stock_quantity: 3 };
function setup({ lang = "EN", token = true, email = "customer@example.com", role = "customer", meFails = false, cart = () => Promise.resolve({ data: {} }), variants = [variant], stock = 3 } = {}) {
  if (token) localStorage.setItem("token", "verified-token");
  window.Telegram = { WebApp: { platform: "ios", initData: "current-launch" } };
  const post = vi.fn((url) => url === "/telegram-mini-app/restore-session"
    ? (meFails || role !== "customer" || email !== "customer@example.com" ? Promise.reject({ response: { status: 403 } }) : Promise.resolve({ data: { restored: true, user: { id: 28, role, email } } })) : cart());
  const get = meFails ? vi.fn().mockRejectedValue(new Error("expired")) : vi.fn().mockResolvedValue({ data: { email, role } });
  const remove = vi.fn();
  axios.create.mockReturnValue({ post, get, delete: remove });
  const view = render(<LanguageOwner initialLang={lang}><MemoryRouter><Routes><Route path="/" element={<TelegramAddToCart product={{ id: 7, variants }} selectedVariant={variants[0]} stock={stock} />} /><Route path="/telegram-app/cart" element={<p>Cart destination</p>} /></Routes></MemoryRouter></LanguageOwner>);
  return { post, get, remove, ...view };
}
it("verifies, sends exact variant payload once, and confirms success without guest writes", async () => {
  let resolve;
  const { post, get } = setup({ cart: () => new Promise(r => { resolve = r; }) });
  const storage = vi.spyOn(Storage.prototype, "setItem");
  const button = await screen.findByRole("button", { name: "Add to Cart" });
  fireEvent.click(button); fireEvent.click(button);
  expect(screen.getByRole("button", { name: "Adding..." })).toBeDisabled();
  await waitFor(() => expect(post).toHaveBeenCalledWith("/cart/add", {
    product_id: 7, product_variant_id: 12, quantity: 1, options: { color: "Blue", size: "M" },
  }, { headers: { Authorization: "Bearer verified-token" } }));
  expect(post.mock.calls.filter(([url]) => url === "/cart/add")).toHaveLength(1);
  expect(get).not.toHaveBeenCalled();
  await act(async () => resolve({ data: {} }));
  expect(screen.getByText(langData.EN.addedToCart)).toBeInTheDocument();
  expect(screen.getByText(langData.EN.addedToCart).querySelector(".bi-check-circle")).toHaveAttribute("aria-hidden", "true");
  expect(screen.getByText(langData.EN.addedToCart)).not.toHaveTextContent("✅");
  expect(screen.getByRole("link", { name: "View Cart" }).querySelector(".bi-bag")).toHaveAttribute("aria-hidden", "true");
  expect(playAddToCart).toHaveBeenCalledTimes(1);
  expect(playError).not.toHaveBeenCalled();
  expect(storage.mock.calls.every(([key]) => key === "user")).toBe(true);
  fireEvent.click(screen.getByRole("link", { name: "View Cart" }));
  expect(screen.getByText("Cart destination")).toBeInTheDocument();
  expect(post.mock.calls.every(([url]) => ["/telegram-mini-app/restore-session", "/cart/add"].includes(url))).toBe(true);
});
it.each([{ token: false }, { email: "other@example.com" }, { meFails: true }, { role: "staff" }])("blocks unverified session %j", async (options) => {
  const { post } = setup(options);
  await screen.findByText("Please sign in to BBS again.");
  expect(screen.queryByRole("button", { name: "Add to Cart" })).not.toBeInTheDocument();
  expect(screen.getByRole("link")).toHaveAttribute("href", "/telegram-app");
  expect(post.mock.calls.some(([url]) => url === "/cart/add")).toBe(false);
});
it("sends null variant for a product without variants", async () => {
  const { post } = setup({ variants: [] });
  fireEvent.click(await screen.findByRole("button", { name: "Add to Cart" }));
  await screen.findByText(langData.EN.addedToCart);
  expect(post).toHaveBeenCalledWith("/cart/add", { product_id: 7, product_variant_id: null, quantity: 1, options: { color: "", size: "" } }, expect.any(Object));
});
it("disables out of stock", async () => {
  setup({ stock: 0 });
  expect(await screen.findByRole("button", { name: "Add to Cart" })).toBeDisabled();
});
it("handles 401 locally", async () => {
  setup({ cart: () => Promise.reject({ response: { status: 401 } }) });
  fireEvent.click(await screen.findByRole("button", { name: "Add to Cart" }));
  await screen.findByText("Please sign in to BBS again.");
  expect(screen.getByRole("link")).toHaveAttribute("href", "/telegram-app");
  expect(localStorage.getItem("cart")).toBeNull();
});
it("blocks a token/account switch before mutation", async () => {
  const { post } = setup();
  const button = await screen.findByRole("button", { name: "Add to Cart" });
  localStorage.setItem("token", "switched-token");
  post.mockRejectedValue({ response: { status: 403 } });
  fireEvent.click(button);
  await screen.findByText("Please sign in to BBS again.");
  expect(post.mock.calls.some(([url]) => url === "/cart/add")).toBe(false);
});
it.each([
  ["Not enough stock", "Not enough stock"],
  ["Selected variant is not available", langData.EN.selectVariant],
  ["secret stack trace", langData.EN.errorAddingToCart],
])("shows only safe errors: %s", async (message, expected) => {
  setup({ cart: () => Promise.reject({ response: { status: 400, data: { message } } }) });
  fireEvent.click(await screen.findByRole("button", { name: "Add to Cart" }));
  expect(await screen.findByText(expected)).toBeInTheDocument();
  expect(playError).toHaveBeenCalledTimes(1);
  expect(playAddToCart).not.toHaveBeenCalled();
});

it.each(["EN", "KH", "CN"])("keeps success and View Cart independent of display language, starting in %s", async lang => {
  const { get, post } = setup({ lang });
  fireEvent.click(await screen.findByRole("button", { name: langData[lang].addToCart }));
  await screen.findByText(langData[lang].addedToCart);
  const calls = [get.mock.calls.length, post.mock.calls.length];
  for (const code of ["KH", "CN", "EN"]) {
    selectTelegramLanguage(code, screen.getByRole("combobox"));
    expect(screen.getByText(langData[code].addedToCart)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: langData[code].viewCart })).toHaveAttribute("href", "/telegram-app/cart");
    expect(screen.getByRole("button", { name: langData[code].addToCart })).toBeEnabled();
  }
  expect([get.mock.calls.length, post.mock.calls.length]).toEqual(calls);
  expect(post.mock.calls.filter(([url]) => url === "/cart/add")).toHaveLength(1);
  expect(localStorage.getItem("token")).toBe("verified-token");
});

it.each([
  ["Not enough stock", "notEnoughStock"],
  ["Cannot add more than available stock", "cannotAddMoreThanAvailableStock"],
  ["Selected variant does not belong to this product", "selectVariant"],
  ["private backend trace", "errorAddingToCart"],
])("translates allowlisted outcomes at render time: %s", async (message, key) => {
  const { post } = setup({ cart: () => Promise.reject({ response: { status: 400, data: { message } } }) });
  fireEvent.click(await screen.findByRole("button", { name: langData.EN.addToCart }));
  await screen.findByText(langData.EN[key]);
  const calls = post.mock.calls.length;
  for (const code of ["KH", "CN"]) {
    selectTelegramLanguage(code, screen.getByRole("combobox"));
    expect(screen.getByText(langData[code][key])).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: langData[code].viewCart })).not.toBeInTheDocument();
  }
  expect(post).toHaveBeenCalledTimes(calls);
  expect(screen.queryByText("private backend trace")).not.toBeInTheDocument();
});

it.each(["EN", "KH", "CN"])("clears the current add-to-cart 401 session in %s and preserves the customer draft/preferences", async lang => {
  const api = setup({ lang, cart: () => Promise.reject({ response: { status: 401 } }) });
  const button = await screen.findByRole("button", { name: langData[lang].addToCart });
  localStorage.setItem("lang", lang); localStorage.setItem("bbs.theme", "dark");
  saveTelegramCheckoutDraft({ selectedAddressId: 12, deliveryNote: "Keep this note" });
  const draft = sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY);
  fireEvent.click(button);
  await screen.findByText(langData[lang].bbsSignInAgain);
  expect(localStorage.getItem("token")).toBeNull(); expect(localStorage.getItem("user")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull(); expect(axios.defaults.headers.common.Authorization).toBeUndefined();
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBe(draft);
  expect(localStorage.getItem("lang")).toBe(lang); expect(localStorage.getItem("bbs.theme")).toBe("dark");
  expect(screen.getByRole("link", { name: langData[lang].returnToBbsSignIn })).toHaveAttribute("href", "/telegram-app");
  expect(screen.queryByRole("link", { name: langData[lang].viewCart })).not.toBeInTheDocument();
  expect(api.remove).not.toHaveBeenCalled();
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session", "/cart/add"]);
});

it("an old add-to-cart 401 preserves a newer verified login", async () => {
  let reject;
  const api = setup({ cart: () => new Promise((_, fail) => { reject = fail; }) });
  fireEvent.click(await screen.findByRole("button", { name: langData.EN.addToCart }));
  await waitFor(() => expect(api.post.mock.calls.some(([url]) => url === "/cart/add")).toBe(true));
  const user = { id: 99, role: "customer", email: "new@example.test" };
  localStorage.setItem("token", "new-token"); localStorage.setItem("user", JSON.stringify(user));
  axios.defaults.headers.common.Authorization = "Bearer new-token";
  primeTelegramSessionBinding({ initData: "current-launch", token: "new-token", account: user, user });
  saveTelegramCheckoutDraft({ deliveryNote: "New customer choice" });
  const draft = sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY);
  act(() => window.dispatchEvent(new Event("userChanged")));
  await act(async () => reject({ response: { status: 401 } }));
  expect(localStorage.getItem("token")).toBe("new-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(user); expect(getTelegramSessionUser()).toEqual(user);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer new-token");
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBe(draft);
  expect(api.remove).not.toHaveBeenCalled();
});

it.each([403, 404, 500, 502, 503, null])("retains auth on add-to-cart failure %s", async status => {
  setup({ cart: () => Promise.reject(status ? { response: { status } } : new Error("offline")) });
  fireEvent.click(await screen.findByRole("button", { name: langData.EN.addToCart }));
  await screen.findByText(langData.EN.errorAddingToCart);
  expect(localStorage.getItem("token")).toBe("verified-token");
  expect(getTelegramSessionUser()?.id).toBe(28);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer verified-token");
  expect(screen.getByRole("button", { name: langData.EN.addToCart })).toBeEnabled();
});

it("shared invalidation hides prior add-to-cart success and blocks another mutation", async () => {
  const api = setup();
  fireEvent.click(await screen.findByRole("button", { name: langData.EN.addToCart }));
  await screen.findByText(langData.EN.addedToCart);
  act(() => invalidateTelegramSessionIfCurrent("verified-token"));
  expect(screen.getByText(langData.EN.bbsSignInAgain)).toBeInTheDocument();
  expect(screen.queryByText(langData.EN.addedToCart)).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: langData.EN.viewCart })).not.toBeInTheDocument();
  expect(api.post.mock.calls.filter(([url]) => url === "/cart/add")).toHaveLength(1);
  expect(api.remove).not.toHaveBeenCalled();
});
