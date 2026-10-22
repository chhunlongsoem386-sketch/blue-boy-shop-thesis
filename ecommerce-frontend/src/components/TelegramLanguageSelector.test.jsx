// @vitest-environment jsdom
import { selectTelegramLanguage } from "../testUtils/telegramLanguage";
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import axios from "axios";
import App from "../App";
import { ThemeContext } from "../context/useTheme";
import langData from "../lang";
import { clearTelegramSessionBinding, getTelegramSessionUser, primeTelegramSessionBinding } from "../utils/telegramSession";
import { saveTelegramCheckoutDraft, readTelegramCheckoutDraft } from "../utils/telegramCheckoutDraft";

vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn(), get: vi.fn() } }));
afterEach(() => {
  cleanup(); clearTelegramSessionBinding(); localStorage.clear(); sessionStorage.clear(); delete window.Telegram;
  window.history.replaceState({}, "", "/"); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.clearAllMocks();
});
function setup({ path = "/telegram-app", lang, theme = "dark", restored = false, languageCode, payment } = {}) {
  if (lang !== undefined) localStorage.setItem("lang", lang);
  window.history.replaceState({}, "", path);
  const listeners = new Map();
  const webApp = { platform: "ios", initData: restored ? "existing-launch" : "", colorScheme: theme, ready: vi.fn(),
    onEvent: vi.fn((name, fn) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); }),
    offEvent: vi.fn((name, fn) => listeners.get(name)?.delete(fn)) };
  const readLanguageHint = vi.fn(() => languageCode);
  // The hint supplies display preference only; identity fields are not needed.
  webApp.initDataUnsafe = { user: { get language_code() { return readLanguageHint(); },
    get id() { throw new Error("Language must not read identity"); },
    get role() { throw new Error("Language must not read role"); } } };
  window.Telegram = { WebApp: webApp };
  const user = { id: 28, role: "customer", email: "customer@example.test", name: "Customer" };
  if (restored) {
    localStorage.setItem("token", "existing-token");
    primeTelegramSessionBinding({ token: "existing-token", initData: webApp.initData, account: user, user });
    saveTelegramCheckoutDraft({ selectedAddressId: 3, deliveryNote: "Keep note", shippingMethod: "J&T Express", paymentMethod: "ABA", deliveryLocation: "Branch" });
  }
  const api = { get: vi.fn(url => {
    if (url === "/products") return Promise.resolve({ data: [{ id: 49, name: "Fixture product", is_active: true, selling_price: 5 }] });
    if (url === "/categories" || url === "/cart") return Promise.resolve({ data: [] });
    if (url === "/me/recoverable-payment") return Promise.resolve({ data: { recoverable_payment: null } });
    if (url === "/payment-gateway/payway/language-payment" && payment) return Promise.resolve({ data: payment });
    throw new Error("Unexpected request");
  }), post: vi.fn(), patch: vi.fn(), delete: vi.fn() };
  axios.create.mockReturnValue(api);
  return { ...render(<App />), webApp, listeners, api, user, readLanguageHint };
}

it.each(["EN", "KH", "CN", undefined])("actual App uses saved %s or the website KH default", async lang => {
  setup({ lang });
  const expected = lang || "KH";
  expect(screen.getByRole("combobox", { name: `${langData[expected].language} ${expected}` })).toHaveTextContent(expected);
  const trigger = screen.getByRole("combobox");
  const flags = { EN: "us", KH: "kh", CN: "cn" };
  expect(trigger.querySelector("img")).toHaveAttribute("src", `https://flagcdn.com/w20/${flags[expected]}.png`);
  expect(trigger.textContent).toBe(expected);
  expect(trigger.querySelector(".bi-globe2")).not.toBeInTheDocument();
  expect(trigger.textContent).not.toContain("▾");
  fireEvent.click(trigger);
  expect(screen.getAllByRole("option").map(option => option.textContent)).toEqual(["EN", "KH", "CN"]);
  for (const code of ["EN", "KH", "CN"]) {
    const image = screen.getByRole("option", { name: code }).querySelector("img");
    expect(image).toHaveAttribute("src", `https://flagcdn.com/w20/${flags[code]}.png`);
    expect(image).toHaveAttribute("width", "20"); expect(image).toHaveAttribute("height", "14");
    expect(image).toHaveAttribute("alt", "");
  }
  expect(localStorage.getItem("lang")).toBe(expected);
});

it.each([["dark", "EN", "KH"], ["light", "KH", "CN"]])("switches %s entry language immediately without navigation or theme/listener resets", (theme, lang, next) => {
  const { webApp, api, listeners } = setup({ theme, lang });
  const readyCount = webApp.ready.mock.calls.length; const events = webApp.onEvent.mock.calls.length;
  const history = JSON.stringify(window.history.state); const page = screen.getByRole("main");
  const select = screen.getByRole("combobox"); select.focus(); expect(select).toHaveFocus();
  expect(select.tagName).toBe("BUTTON"); expect(select).not.toHaveAttribute("tabindex", "-1");
  selectTelegramLanguage(next, select);
  expect(screen.getByRole("combobox", { name: `${langData[next].language} ${next}` })).toBe(select);
  expect(select).toHaveTextContent(next); expect(localStorage.getItem("lang")).toBe(next);
  expect(screen.getByRole("main")).toBe(page); expect(page).toHaveAttribute("data-telegram-theme", theme);
  expect(window.location.pathname).toBe("/telegram-app"); expect(JSON.stringify(window.history.state)).toBe(history);
  expect(webApp.ready).toHaveBeenCalledTimes(readyCount); expect(webApp.onEvent).toHaveBeenCalledTimes(events);
  expect(webApp.offEvent).not.toHaveBeenCalled(); expect(listeners.get("themeChanged").size).toBe(2);
  expect(api.post).not.toHaveBeenCalled(); expect(api.get).not.toHaveBeenCalled();
});

it("persists a choice across an actual App remount", () => {
  const { unmount } = setup(); selectTelegramLanguage("CN", screen.getByRole("combobox"));
  unmount(); render(<App />); expect(screen.getByRole("combobox", { name: `${langData.CN.language} CN` })).toHaveTextContent("CN");
});

it("Shop translates labels and keeps search/catalog intact without refetch", async () => {
  const { api } = setup({ path: "/telegram-app/shop", lang: "EN" }); await screen.findByText("Fixture product");
  fireEvent.change(screen.getByLabelText("Search Products"), { target: { value: "Fixture" } });
  selectTelegramLanguage("KH", screen.getByRole("combobox"));
  expect(screen.getByRole("button", { name: langData.KH.account })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: langData.KH.cart })).toHaveAttribute("href", "/telegram-app/cart");
  expect(screen.getByLabelText(langData.KH.searchProducts)).toHaveValue("Fixture");
  expect(screen.getByText("Fixture product")).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledTimes(2); expect(api.post).not.toHaveBeenCalled();
  expect(window.location.pathname).toBe("/telegram-app/shop");
});

it("restored entry keeps the established binding and checkout draft when language changes", async () => {
  const { api, user } = setup({ restored: true }); await screen.findByText("Fixture product");
  await waitFor(() => expect(api.get).toHaveBeenCalledWith("/me/recoverable-payment", expect.any(Object)));
  expect(window.location.pathname).toBe("/telegram-app/shop");
  const draft = readTelegramCheckoutDraft();
  const requests = api.get.mock.calls.length;
  selectTelegramLanguage("EN", screen.getByRole("combobox"));
  expect(screen.getByRole("button", { name: langData.EN.account })).toBeInTheDocument(); expect(getTelegramSessionUser()).toEqual(user);
  expect(readTelegramCheckoutDraft()).toEqual(draft); expect(localStorage.getItem("token")).toBe("existing-token");
  expect(api.post).not.toHaveBeenCalled(); expect(api.get).toHaveBeenCalledTimes(requests);
});

it("themeChanged still updates theme independently after switching language", async () => {
  const { webApp, listeners } = setup({ path: "/telegram-app/shop", lang: "EN" }); await screen.findByText("Fixture product");
  selectTelegramLanguage("CN", screen.getByRole("combobox"));
  act(() => { webApp.colorScheme = "light"; listeners.get("themeChanged").forEach(fn => fn()); });
  await waitFor(() => expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "light"));
  expect(screen.getByRole("combobox")).toHaveTextContent("CN");
});

it("keeps the language chosen on Shop through real App order-list and detail navigation", async () => {
  const { api, user } = setup({ path: "/telegram-app/shop", lang: "EN", restored: true });
  await screen.findByText("Fixture product");
  await waitFor(() => expect(api.get).toHaveBeenCalledWith("/me/recoverable-payment", expect.any(Object)));
  const requests = api.get.mock.calls.length;
  selectTelegramLanguage("CN", screen.getByRole("combobox"));
  expect(api.get).toHaveBeenCalledTimes(requests);
  const order = { id: 301, status: "completed", payment_method: "ABA", created_at: "2026-09-29T10:16:02Z",
    total_amount: "28.00", subtotal_amount: "26.00", discount_amount: "0.00", shipping_fee: "2.00",
    customer_name: "Original recipient", customer_phone: "012345678", province: "Stored province", delivery_note: "Keep original note",
    items: [{ id: 9, product_name: "Original snapshot", product_code: "SKU-9", quantity: 2, price: "13.00", selected_color: "Blue", selected_size: "39" }] };
  api.get.mockImplementation(url => {
    if (url === "/orders") return Promise.resolve({ data: [order] });
    if (url === "/orders/301") return Promise.resolve({ data: order });
    throw new Error(`Unexpected request: ${url}`);
  });
  fireEvent.click(screen.getByRole("button", { name: langData.CN.account }));
  fireEvent.click(screen.getByRole("link", { name: langData.CN.myOrders }));
  await screen.findByRole("heading", { name: `${langData.CN.orderNumber} #301` });
  expect(screen.getByRole("heading", { name: langData.CN.myOrders })).toBeInTheDocument();
  expect(screen.getByText(`${langData.CN.orderStatus}: ${langData.CN.completed}`)).toBeInTheDocument();
  fireEvent.click(document.querySelector('a[href="/telegram-app/orders/301"]'));
  await screen.findByText("Original snapshot");
  expect(screen.getByText(langData.CN.deliveryInformation)).toBeInTheDocument();
  expect(screen.getByText("Keep original note")).toBeInTheDocument();
  expect(screen.getByText("Stored province")).toBeInTheDocument();
  expect(localStorage.getItem("lang")).toBe("CN");
  expect(localStorage.getItem("token")).toBe("existing-token");
  expect(getTelegramSessionUser()).toEqual(user);
  expect(api.post).not.toHaveBeenCalled();
  expect(window.location.pathname).toBe("/telegram-app/orders/301");
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
});

it.each([
  ["EN", "km", "EN"], ["KH", "zh", "KH"], ["CN", "en", "CN"],
  [undefined, "en-US", "EN"], [undefined, "km-KH", "KH"],
  [undefined, "zh-CN", "CN"], [undefined, "zh-TW", "CN"],
  [undefined, "fr", "KH"], [undefined, undefined, "KH"],
  ["invalid", "en", "EN"],
])("actual App initializes saved=%s hint=%s as %s without auth or navigation", (saved, hint, expected) => {
  localStorage.setItem("cart", "kept guest cart");
  const { api, readLanguageHint } = setup({ lang: saved, languageCode: hint });
  expect(screen.getByRole("combobox", { name: `${langData[expected].language} ${expected}` })).toHaveTextContent(expected);
  expect(localStorage.getItem("lang")).toBe(expected);
  expect(readLanguageHint).toHaveBeenCalledTimes(["EN", "KH", "CN"].includes(saved) ? 0 : 1);
  expect(api.get).not.toHaveBeenCalled(); expect(api.post).not.toHaveBeenCalled();
  expect(api.patch).not.toHaveBeenCalled(); expect(api.delete).not.toHaveBeenCalled();
  expect(window.location.pathname).toBe("/telegram-app");
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  expect(localStorage.getItem("cart")).toBe("kept guest cart");
  expect(localStorage.getItem("token")).toBeNull();
});

it("manual preference after detection survives a full App remount despite a different hint", () => {
  const { unmount, webApp, readLanguageHint, api } = setup({ languageCode: "km-KH" });
  expect(screen.getByRole("combobox")).toHaveTextContent("KH");
  expect(readLanguageHint).toHaveBeenCalledOnce();
  selectTelegramLanguage("CN", screen.getByRole("combobox"));
  expect(localStorage.getItem("lang")).toBe("CN");
  unmount();
  webApp.initDataUnsafe.user = { language_code: "en-US" };
  render(<App />);
  expect(screen.getByRole("combobox")).toHaveTextContent("CN");
  expect(localStorage.getItem("lang")).toBe("CN");
  expect(api.post).not.toHaveBeenCalled(); expect(api.get).not.toHaveBeenCalled();
});

it("first-launch detection preserves an established BBS binding and checkout draft", async () => {
  const { api, user, readLanguageHint } = setup({ restored: true, languageCode: "zh-Hant" });
  await screen.findByText("Fixture product");
  await waitFor(() => expect(api.get).toHaveBeenCalledWith("/me/recoverable-payment", expect.any(Object)));
  expect(screen.getByRole("button", { name: langData.CN.account })).toBeInTheDocument();
  expect(screen.getByRole("combobox")).toHaveTextContent("CN");
  expect(readLanguageHint).toHaveBeenCalledOnce();
  expect(getTelegramSessionUser()).toEqual(user);
  expect(readTelegramCheckoutDraft()).toMatchObject({ selectedAddressId: 3, deliveryNote: "Keep note", shippingMethod: "J&T Express", paymentMethod: "ABA", deliveryLocation: "Branch" });
  expect(localStorage.getItem("token")).toBe("existing-token");
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  expect(window.location.pathname).toBe("/telegram-app/shop");
  expect(api.post).not.toHaveBeenCalled();
  expect(api.get.mock.calls.map(([url]) => url)).toEqual(["/cart", "/products", "/categories", "/cart", "/me/recoverable-payment"]);
});

it("leaves the normal website KH default and storage untouched even with an English Telegram hint", async () => {
  const readHint = vi.fn(() => "en-US");
  window.Telegram = { WebApp: { initDataUnsafe: { user: { get language_code() { return readHint(); } } } } };
  window.history.replaceState({}, "", "/login");
  axios.get.mockResolvedValue({ data: [] });
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  await act(async () => {
    render(<ThemeContext.Provider value={{ resolvedTheme: "light", setThemePreference: vi.fn() }}><App /></ThemeContext.Provider>);
  });
  expect(screen.getByRole("combobox", { name: langData.KH.language })).toHaveValue("KH");
  expect(localStorage.getItem("lang")).toBeNull();
  expect(readHint).not.toHaveBeenCalled();
  expect(window.location.pathname).toBe("/login");
});

it("detects language on a direct payment load without restarting polling or session verification", async () => {
  vi.useFakeTimers();
  const payment = { payment_transaction: { merchant_tran_id: "language-payment", order_id: 301,
    amount: "28.00", currency: "USD", status: "pending", expires_at: new Date(Date.now() + 60000).toISOString() },
    payment_gateway: { qr_image: "data:image/png;base64,aGVsbG8=" } };
  const { api, user, readLanguageHint } = setup({ path: "/telegram-app/payment/language-payment", restored: true, languageCode: "zh-TW", payment });
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(localStorage.getItem("lang")).toBe("CN");
  expect(screen.getByAltText(langData.CN.abaPaymentQrAlt)).toBeInTheDocument();
  expect(readLanguageHint).toHaveBeenCalledOnce();
  expect(api.get).toHaveBeenCalledTimes(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
  expect(api.get.mock.calls.map(([url]) => url)).toEqual([
    "/payment-gateway/payway/language-payment", "/payment-gateway/payway/language-payment",
  ]);
  expect(api.post).not.toHaveBeenCalled();
  expect(getTelegramSessionUser()).toEqual(user);
  expect(localStorage.getItem("token")).toBe("existing-token");
  expect(readTelegramCheckoutDraft()).toMatchObject({ selectedAddressId: 3, deliveryNote: "Keep note", paymentMethod: "ABA" });
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  expect(window.location.pathname).toBe("/telegram-app/payment/language-payment");
  expect(readLanguageHint).toHaveBeenCalledOnce();
});


it("keeps a single language code and fixed flag space when images fail", () => {
  setup({ lang: "KH" });
  const trigger = screen.getByRole("combobox");
  const flag = trigger.querySelector("img");
  fireEvent.error(flag);
  expect(trigger.querySelector("img")).toBeNull();
  expect(trigger.textContent).toBe("KH");
  expect(trigger.querySelector(".telegram-language-selector__flag")).toBeInTheDocument();
  fireEvent.click(trigger);
  for (const code of ["EN", "KH", "CN"]) {
    const option = screen.getByRole("option", { name: code });
    fireEvent.error(option.querySelector("img"));
    expect(option.textContent).toBe(code);
    expect(option.querySelector("img")).toBeNull();
  }
  fireEvent.click(screen.getByRole("option", { name: "CN" }));
  expect(trigger).toHaveTextContent("CN");
  expect(localStorage.getItem("lang")).toBe("CN");
});

it("supports keyboard selection, Escape, Tab and outside dismissal", () => {
  setup({ lang: "KH" });
  const trigger = screen.getByRole("combobox"); trigger.focus();
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  expect(screen.getByRole("option", { name: "KH" })).toHaveFocus();
  fireEvent.keyDown(document.activeElement, { key: "ArrowDown" });
  expect(screen.getByRole("option", { name: "CN" })).toHaveFocus();
  fireEvent.keyDown(document.activeElement, { key: "Home" });
  expect(screen.getByRole("option", { name: "EN" })).toHaveFocus();
  fireEvent.keyDown(document.activeElement, { key: "End" });
  expect(screen.getByRole("option", { name: "CN" })).toHaveFocus();
  fireEvent.click(document.activeElement);
  expect(trigger).toHaveFocus(); expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(localStorage.getItem("lang")).toBe("CN");
  fireEvent.click(trigger); fireEvent.keyDown(document.activeElement, { key: "Escape" });
  expect(trigger).toHaveFocus(); expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  fireEvent.click(trigger); fireEvent.keyDown(document.activeElement, { key: "Tab" });
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  fireEvent.click(trigger); fireEvent.pointerDown(document.body);
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
});
