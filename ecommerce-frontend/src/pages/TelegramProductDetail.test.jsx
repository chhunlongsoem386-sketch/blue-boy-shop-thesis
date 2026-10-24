// @vitest-environment jsdom
import { selectTelegramLanguage } from "../testUtils/telegramLanguage";
import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import { TelegramLanguageProvider } from "../context/TelegramLanguageContext";
import langData from "../lang";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import axios from "axios";
import { clearTelegramSessionBinding } from "../utils/telegramSession";
import TelegramProductDetail from "./TelegramProductDetail";
import TelegramLanguageSelector from "../components/TelegramLanguageSelector";
function LanguageOwner({ children }) {
  const [lang, setLang] = useState("EN");
  return <TelegramLanguageProvider lang={lang} setLang={setLang}><TelegramLanguageSelector />{children}</TelegramLanguageProvider>;
}
vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api" }, create: vi.fn() } }));
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  globalThis.requestAnimationFrame = (callback) => setTimeout(callback, 0);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
});
afterEach(() => { clearTelegramSessionBinding(); cleanup(); localStorage.clear(); delete window.Telegram; delete globalThis.ResizeObserver; vi.clearAllMocks(); });
const product = { id: 7, is_active: true, name: "Shoe", product_code: "BBS-SHOE-007", image_url: "/main.jpg", detail_image_1_url: "/detail.jpg", overview: "Comfortable shoes", selling_price: 20, original_price: 25, stock: 9, variants: [
  { id: 1, is_active: true, color: "Blue", size: "S", selling_price: 20, original_price: 25, stock_quantity: 3 },
  { id: 2, is_active: true, color: "Blue", size: "M", stock_quantity: 0 },
  { id: 3, is_active: true, color: "Red", size: "L", selling_price: 30, original_price: 40, stock_quantity: 5 },
  { id: 4, is_active: false, color: "Hidden", size: "X", stock_quantity: 5 },
] };
function setup(get = vi.fn().mockResolvedValue({ data: product }), post) {
  axios.create.mockReturnValue({ get, post });
  render(<LanguageOwner><MemoryRouter initialEntries={["/telegram-app/product/7"]}><Routes><Route path="/telegram-app/product/:id" element={<TelegramProductDetail />} /><Route path="/telegram-app/shop" element={<p>Shop destination</p>} /></Routes></MemoryRouter></LanguageOwner>);
  return get;
}
function frozenVariantProduct(variants) {
  return Object.freeze({ ...product, variants: Object.freeze(variants.map((variant) => Object.freeze(variant))) });
}
function setupVerifiedProduct(data) {
  localStorage.setItem("token", "verified-token");
  window.Telegram = { WebApp: { platform: "ios", initData: "current-launch" } };
  const post = vi.fn((url) => Promise.resolve({ data: url === "/telegram-mini-app/restore-session"
    ? { restored: true, user: { id: 28, role: "customer", email: "customer@example.com" } }
    : {} }));
  const get = setup(vi.fn().mockResolvedValue({ data }), post);
  return { get, post };
}
it("loads product, gallery and variants with no purchase or website chrome", async () => {
  const get = setup();
  expect(screen.getByText("Loading product...")).toBeInTheDocument();
  await screen.findByRole("heading", { name: "Shoe" });
  expect(get).toHaveBeenCalledWith("/products/7", expect.any(Object));
  expect(screen.getByAltText("Shoe")).toHaveAttribute("src", "/main.jpg");
  expect(screen.getByText("$20.00")).toBeInTheDocument();
  expect(screen.queryByText(langData.EN.noReviews)).not.toBeInTheDocument();
  expect(screen.getByText(`${langData.EN.productCodeSku}: BBS-SHOE-007`)).toBeInTheDocument();
  expect(screen.queryByText(/0 reviews|0 orders/i)).not.toBeInTheDocument();
  expect(screen.getByText("$25.00")).toBeInTheDocument();
  expect(screen.getByText("-20%")).toBeInTheDocument();
  expect(screen.getByText("Comfortable shoes")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "M" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Hidden" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Red" }));
  expect(screen.getByRole("button", { name: "L" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("$30.00")).toBeInTheDocument();
  expect(screen.queryByText(new RegExp(`${langData.EN.inStock}|${langData.EN.outOfStock}`, "i"))).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "View image 2" }));
  expect(screen.getByAltText("Shoe")).toHaveAttribute("src", "/detail.jpg");
  expect(screen.queryByRole("button", { name: /cart|buy now|checkout/i })).not.toBeInTheDocument();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
  expect(get).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("link", { name: /Back to Shop/ }));
  expect(screen.getByText("Shop destination")).toBeInTheDocument();
});
it("renders shared swatches in Telegram while preserving the stored color labels", async () => {
  const colors = ["Black", "White", "Burgundy", "Navy Blue"];
  setup(vi.fn().mockResolvedValue({ data: {
    ...product,
    variants: colors.map((color, index) => ({ id: index + 20, is_active: true, color, size: "M", stock_quantity: 4, selling_price: 20 })),
  } }));
  await screen.findByRole("heading", { name: "Shoe" });

  const expected = { Black: "#111111", White: "#FFFFFF", Burgundy: "#800020", "Navy Blue": "#0B1F3A" };
  for (const [label, swatch] of Object.entries(expected)) {
    const button = screen.getByRole("button", { name: new RegExp(label) });
    expect(button.querySelector(".telegram-product__color-dot")).toHaveStyle({ backgroundColor: swatch });
    expect(button).toHaveTextContent(label);
  }
});
it("retries a failed load", async () => {
  const get = setup(vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ data: product }));
  await screen.findByText("Unable to load product");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText("Shoe");
  expect(get).toHaveBeenCalledTimes(2);
});
it("handles not found", async () => {
  setup(vi.fn().mockRejectedValue({ response: { status: 404 } }));
  expect(await screen.findByText("Product not found")).toBeInTheDocument();
});
it("hides stock status for a product without variants or images while preserving unavailable purchase protection", async () => {
  setupVerifiedProduct({ id: 7, is_active: true, name: "Plain", stock: 0, selling_price: 5 });
  await screen.findByRole("heading", { name: "Plain" });
  expect(screen.queryByText(/in stock|low stock|out of stock/i)).not.toBeInTheDocument();
  expect(await screen.findByRole("button", { name: langData.EN.addToCart })).toBeDisabled();
  expect(screen.getByLabelText("No product image")).toBeInTheDocument();
  expect(screen.queryByRole("group", { name: "Color" })).not.toBeInTheDocument();
});

it("translates detail live while retaining database text, route, selected variant/image, theme and session", async () => {
  window.Telegram = { WebApp: { platform: "ios", colorScheme: "dark", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  const get = setup();
  await screen.findByText(product.overview);
  fireEvent.click(screen.getByRole("button", { name: "Red" }));
  fireEvent.click(screen.getByRole("button", { name: "View image 2" }));
  const main = screen.getByRole("main");
  const creates = axios.create.mock.calls.length;
  for (const code of ["EN", "KH", "CN"]) {
    selectTelegramLanguage(code, screen.getByRole("combobox"));
    const t = langData[code];
    expect(screen.getByRole("group", { name: t.color })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: t.size })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: t.description })).toBeInTheDocument();
    expect(screen.getByText(t.productDetailUi.ask)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: t.telegram })).toHaveAttribute("href", "https://t.me/chhunlongsoem");
    expect(screen.getByRole("link", { name: t.messenger })).toHaveAttribute("href", "https://web.facebook.com/chhunlong.seom/");
    expect(screen.getByText(t.qualityAssurance)).toBeInTheDocument();
    expect(screen.getByText(t.qualityAssuranceText)).toBeInTheDocument();
    expect(screen.getByText(t.deliveryService)).toBeInTheDocument();
    expect(screen.getByText(t.deliveryServiceText)).toBeInTheDocument();
    expect(screen.getByText(t.customerSupport)).toBeInTheDocument();
    expect(screen.getByText(t.customerSupportText)).toBeInTheDocument();
    expect(document.querySelector(".telegram-product__trust")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: product.name })).toBeInTheDocument();
    expect(screen.queryByText(t.noReviews)).not.toBeInTheDocument();
    expect(screen.getByText(`${t.productCodeSku}: BBS-SHOE-007`)).toBeInTheDocument();
    expect(screen.getByText(product.overview)).toBeInTheDocument();
    expect(screen.queryByText(new RegExp(`${t.inStock}|${t.outOfStock}`, "i"))).not.toBeInTheDocument();
    expect(screen.getByText(t.bbsSignInAgain)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Red" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "L" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: t.viewProductImage.replace("{number}", "2") })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByAltText(product.name)).toHaveAttribute("src", "/detail.jpg");
    expect(screen.getByRole("main")).toBe(main);
    expect(main).toHaveAttribute("data-telegram-theme", "dark");
    expect(screen.getByText("$30.00")).toBeInTheDocument();
  }
  expect(get.mock.calls.map(([url]) => url)).toEqual(["/products/7"]);
  expect(axios.create).toHaveBeenCalledTimes(creates);
  expect(window.Telegram.WebApp.ready).toHaveBeenCalledTimes(1);
});

it("uses labelled image thumbnails and retains selection when a thumbnail fails", async () => {
  const get = setup();
  const first = await screen.findByRole("button", { name: "View image 1" });
  const second = screen.getByRole("button", { name: "View image 2" });
  expect(first).toHaveAttribute("aria-pressed", "true");
  expect(first.querySelector("img")).toHaveAttribute("src", "/main.jpg");
  expect(second.querySelector("img")).toHaveAttribute("alt", "");
  expect(first).not.toHaveTextContent("1");
  fireEvent.error(second.querySelector("img"));
  expect(second.querySelector(".bi-image")).toHaveAttribute("aria-hidden", "true");
  fireEvent.click(second);
  expect(second).toHaveAttribute("aria-pressed", "true");
  expect(first).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByAltText("Shoe")).toHaveAttribute("src", "/detail.jpg");
  expect(get).toHaveBeenCalledTimes(1);
});

it("keeps the main-image fallback accessible and can show another gallery image", async () => {
  setup();
  fireEvent.error(await screen.findByAltText("Shoe"));
  expect(screen.getByRole("img", { name: langData.EN.noProductImage })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "View image 2" }));
  expect(screen.queryByRole("img", { name: langData.EN.noProductImage })).not.toBeInTheDocument();
  expect(screen.getByAltText("Shoe")).toHaveAttribute("src", "/detail.jpg");
});

it("does not show gallery controls for a single image or invent absent details/discounts", async () => {
  setup(vi.fn().mockResolvedValue({ data: { id: 7, is_active: true, name: "Plain", image_url: "/single.jpg", stock: 4, selling_price: 5, original_price: 5 } }));
  await screen.findByRole("heading", { name: "Plain" });
  expect(screen.queryByRole("group", { name: langData.EN.productImages })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: langData.EN.description })).not.toBeInTheDocument();
  expect(document.querySelector(".telegram-product__discount")).not.toBeInTheDocument();
  expect(screen.queryByText(/in stock|low stock|out of stock/i)).not.toBeInTheDocument();
});

it("opens the shared image viewer on the selected photo, syncs navigation, and closes without losing selection", async () => {
  window.Telegram = { WebApp: { platform: "ios", colorScheme: "dark", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  setup();
  fireEvent.click(await screen.findByRole("button", { name: "View image 2" }));
  expect(screen.getByAltText("Shoe")).toHaveAttribute("src", "/detail.jpg");
  fireEvent.click(screen.getByRole("button", { name: langData.EN.fullScreen }));
  const viewer = screen.getByRole("dialog", { name: "Shoe" });
  expect(viewer).toHaveAttribute("data-viewer-theme", "dark");
  expect(viewer.querySelector(".product-media-stage img")).toHaveAttribute("src", "/detail.jpg");
  expect(within(screen.getByRole("group", { name: "Shoe" })).getByRole("button", { name: "Shoe 2" })).toHaveAttribute("aria-pressed", "true");

  fireEvent.click(within(screen.getByRole("group", { name: "Shoe" })).getByRole("button", { name: "Shoe 1" }));
  expect(viewer.querySelector(".product-media-stage img")).toHaveAttribute("src", "/main.jpg");
  fireEvent.click(within(screen.getByRole("group", { name: "Shoe" })).getByRole("button", { name: "Shoe 2" }));
  expect(viewer.querySelector(".product-media-stage img")).toHaveAttribute("src", "/detail.jpg");
  fireEvent.click(screen.getByRole("button", { name: langData.EN.close }));
  expect(screen.queryByRole("dialog", { name: "Shoe" })).not.toBeInTheDocument();
  expect(screen.getByAltText("Shoe")).toHaveAttribute("src", "/detail.jpg");
  expect(screen.getByRole("button", { name: "View image 2" })).toHaveAttribute("aria-pressed", "true");
});

it("opens a single image without previous/next controls and closes cleanly", async () => {
  window.Telegram = { WebApp: { platform: "ios", colorScheme: "light", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  setup(vi.fn().mockResolvedValue({ data: { id: 7, is_active: true, name: "Plain", image_url: "/single.jpg" } }));
  fireEvent.click(await screen.findByRole("button", { name: langData.EN.fullScreen }));
  const viewer = screen.getByRole("dialog", { name: "Plain" });
  expect(viewer).toHaveAttribute("data-viewer-theme", "light");
  expect(viewer.querySelector(".product-media-stage img")).toHaveAttribute("src", "/single.jpg");
  expect(viewer.querySelector(".product-media-gallery")).toBeNull();
  fireEvent.click(within(viewer).getByRole("button", { name: langData.EN.close }));
  expect(screen.queryByRole("dialog", { name: "Plain" })).not.toBeInTheDocument();
  expect(screen.getByAltText("Plain")).toHaveAttribute("src", "/single.jpg");
});

it("preserves available size selection and does not select an unavailable color or size", async () => {
  setup(vi.fn().mockResolvedValue({ data: { ...product, variants: [...product.variants,
    { id: 5, is_active: true, color: "Blue", size: "L", stock_quantity: 8, selling_price: 23 },
    { id: 6, is_active: true, color: "White", size: "S", stock_quantity: 0 },
  ] } }));
  fireEvent.click(await screen.findByRole("button", { name: "L" }));
  expect(screen.getByRole("button", { name: "L" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("$23.00")).toBeInTheDocument();
  expect(screen.queryByText(/in stock|low stock|out of stock/i)).not.toBeInTheDocument();
  for (const name of ["White", "M"]) {
    const button = screen.getByRole("button", { name });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "false");
  }
  expect(screen.getByRole("button", { name: "Blue" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "L" })).toHaveAttribute("aria-pressed", "true");
});

it.each(["Black", "black", " Black "])("groups BLACK and %s while purchasing each actual variant with its own price and stock", async (secondColor) => {
  const historical = frozenVariantProduct([
    { id: 101, is_active: true, color: "BLACK", size: "29", selling_price: 19, stock_quantity: 3 },
    { id: 102, is_active: true, color: secondColor, size: "30", selling_price: 29, stock_quantity: 12 },
    { id: 103, is_active: true, color: "Blue", size: "39", selling_price: 39, stock_quantity: 6 },
    { id: 104, is_active: true, color: "BLACK", size: "31", selling_price: 49, stock_quantity: 0 },
    { id: 105, is_active: false, color: "Hidden", size: "40", stock_quantity: 10 },
  ]);
  const original = JSON.stringify(historical);
  const { get, post } = setupVerifiedProduct(historical);
  const add = await screen.findByRole("button", { name: langData.EN.addToCart });
  expect(within(screen.getByRole("group", { name: langData.EN.color })).getAllByRole("button").map((button) => button.textContent)).toEqual(["Black", "Blue"]);
  expect(within(screen.getByRole("group", { name: langData.EN.size })).getAllByRole("button").map((button) => button.textContent)).toEqual(["29", "30", "31"]);
  expect(screen.getByRole("button", { name: "Black" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "31" })).toBeDisabled();
  expect(screen.getByText("$19.00")).toBeInTheDocument();
  expect(screen.queryByText(/in stock|low stock|out of stock/i)).not.toBeInTheDocument();
  fireEvent.click(add);
  await screen.findByText(langData.EN.addedToCart);
  expect(post).toHaveBeenCalledWith("/cart/add", {
    product_id: 7, product_variant_id: 101, quantity: 1, options: { color: "BLACK", size: "29" },
  }, { headers: { Authorization: "Bearer verified-token" } });

  fireEvent.click(screen.getByRole("button", { name: "30" }));
  expect(screen.getByText("$29.00")).toBeInTheDocument();
  expect(screen.queryByText(/in stock|low stock|out of stock/i)).not.toBeInTheDocument();
  fireEvent.click(add);
  await waitFor(() => expect(post).toHaveBeenCalledWith("/cart/add", {
    product_id: 7, product_variant_id: 102, quantity: 1, options: { color: secondColor, size: "30" },
  }, { headers: { Authorization: "Bearer verified-token" } }));
  await screen.findByText(langData.EN.addedToCart);

  fireEvent.click(screen.getByRole("button", { name: "Blue" }));
  expect(screen.getByRole("button", { name: "39" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByRole("button", { name: "29" })).not.toBeInTheDocument();
  expect(screen.getByText("$39.00")).toBeInTheDocument();
  expect(screen.queryByText(/in stock|low stock|out of stock/i)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Black" }));
  expect(screen.getByRole("button", { name: "29" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "30" })).toBeEnabled();
  expect(screen.getByText("$19.00")).toBeInTheDocument();
  expect(JSON.stringify(historical)).toBe(original);
  expect(get.mock.calls.map(([url]) => url)).toEqual(["/products/7"]);
  expect(post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session", "/cart/add", "/cart/add"]);
  expect(localStorage.getItem("token")).toBe("verified-token");
});

it("enables a grouped color when only a differently capitalized variant has stock", async () => {
  setup(vi.fn().mockResolvedValue({ data: frozenVariantProduct([
    { id: 101, is_active: true, color: "BLACK", size: "29", stock_quantity: 0 },
    { id: 102, is_active: true, color: " Black ", size: "30", selling_price: 29, stock_quantity: 12 },
    { id: 103, is_active: true, color: "BLUE", size: "39", stock_quantity: 0 },
  ]) }));
  const black = await screen.findByRole("button", { name: "Black" });
  expect(black).toBeEnabled();
  expect(black).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "29" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "30" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Blue" })).toBeDisabled();
  fireEvent.click(black);
  expect(screen.getByText("$29.00")).toBeInTheDocument();
  expect(screen.queryByText(/in stock|low stock|out of stock/i)).not.toBeInTheDocument();
});

it.each([
  { color: null, size: null }, { color: null, size: "M" },
  { color: "   ", size: null }, { color: "   ", size: "M" },
])("keeps empty colors absent from the selector and sends the actual variant: %j", async ({ color, size }) => {
  const historical = frozenVariantProduct([
    { id: 111, is_active: true, color, size, selling_price: 15, stock_quantity: 4 },
  ]);
  const { post } = setupVerifiedProduct(historical);
  fireEvent.click(await screen.findByRole("button", { name: langData.EN.addToCart }));
  await screen.findByText(langData.EN.addedToCart);
  expect(screen.queryByRole("group", { name: langData.EN.color })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^(null|none)$/i })).not.toBeInTheDocument();
  expect(screen.getByText("$15.00")).toBeInTheDocument();
  expect(screen.queryByText(/in stock|low stock|out of stock/i)).not.toBeInTheDocument();
  expect(post).toHaveBeenCalledWith("/cart/add", {
    product_id: 7, product_variant_id: 111, quantity: 1, options: { color: color || "", size: size || "" },
  }, expect.any(Object));
  expect(historical.variants[0].color).toBe(color);
});

it.each(["ខ្មៅ", "蓝色"])("preserves the non-Latin label %s and raw cart value", async (label) => {
  const raw = ` ${label} `;
  const historical = frozenVariantProduct([
    { id: 121, is_active: true, color: raw, size: "S", selling_price: 15, stock_quantity: 4 },
    { id: 122, is_active: true, color: label, size: "M", stock_quantity: 2 },
  ]);
  const { post } = setupVerifiedProduct(historical);
  fireEvent.click(await screen.findByRole("button", { name: langData.EN.addToCart }));
  await screen.findByText(langData.EN.addedToCart);
  expect(within(screen.getByRole("group", { name: langData.EN.color })).getAllByRole("button")).toHaveLength(1);
  expect(screen.getByRole("button", { name: label })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "M" })).toBeEnabled();
  expect(post).toHaveBeenCalledWith("/cart/add", {
    product_id: 7, product_variant_id: 121, quantity: 1, options: { color: raw, size: "S" },
  }, expect.any(Object));
  expect(historical.variants[0].color).toBe(raw);
});

it.each([0, 3])("uses the first active variant in sort order for historical duplicate combinations with stock %s", async (stock) => {
  const historical = frozenVariantProduct([
    { id: 203, is_active: true, sort_order: 20, color: "black", size: "29", selling_price: 33, stock_quantity: 12 },
    { id: 201, is_active: false, sort_order: 0, color: "BLACK", size: "29", selling_price: 99, stock_quantity: 99 },
    { id: 202, is_active: true, sort_order: 10, color: " Black ", size: "29", selling_price: 21, stock_quantity: stock },
  ]);
  const original = JSON.stringify(historical);
  const { post } = setupVerifiedProduct(historical);
  const add = await screen.findByRole("button", { name: langData.EN.addToCart });
  expect(within(screen.getByRole("group", { name: langData.EN.color })).getAllByRole("button")).toHaveLength(1);
  expect(within(screen.getByRole("group", { name: langData.EN.size })).getAllByRole("button")).toHaveLength(1);
  expect(screen.getByText("$21.00")).toBeInTheDocument();
  expect(screen.queryByText(/in stock|low stock|out of stock/i)).not.toBeInTheDocument();
  if (stock) {
    fireEvent.click(add);
    await screen.findByText(langData.EN.addedToCart);
    expect(post).toHaveBeenCalledWith("/cart/add", {
      product_id: 7, product_variant_id: 202, quantity: 1, options: { color: " Black ", size: "29" },
    }, expect.any(Object));
  } else {
    expect(add).toBeDisabled();
    fireEvent.click(add);
    expect(post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session"]);
  }
  expect(JSON.stringify(historical)).toBe(original);
});

it("orders 29, 39, 30 semantically while retaining historical order and the actual selected variant", async () => {
  const historical = frozenVariantProduct([
    { id: 301, is_active: true, sort_order: 10, color: "BLACK", size: "29", selling_price: 19, stock_quantity: 3 },
    { id: 302, is_active: true, sort_order: 20, color: "Black", size: "39", selling_price: 39, stock_quantity: 0 },
    { id: 303, is_active: true, sort_order: 30, color: " black ", size: "30", selling_price: 28, stock_quantity: 6 },
    { id: 304, is_active: false, sort_order: 0, color: "Black", size: "28", stock_quantity: 20 },
    { id: 305, is_active: true, sort_order: 40, color: "Blue", size: "10", stock_quantity: 2 },
    { id: 306, is_active: true, sort_order: 50, color: "BLUE", size: "8", stock_quantity: 4 },
    { id: 307, is_active: true, sort_order: 60, color: "Blue", size: "9", stock_quantity: 5 },
  ]);
  const original = JSON.stringify(historical);
  const { get, post } = setupVerifiedProduct(historical);
  const add = await screen.findByRole("button", { name: langData.EN.addToCart });
  const sizeLabels = () => within(screen.getByRole("group", { name: langData.EN.size })).getAllByRole("button").map((button) => button.textContent);
  expect(sizeLabels()).toEqual(["29", "30", "39"]);
  expect(screen.getByRole("button", { name: "29" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "39" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "28" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "30" }));
  expect(screen.getByText("$28.00")).toBeInTheDocument();
  expect(screen.queryByText(/in stock|low stock|out of stock/i)).not.toBeInTheDocument();
  fireEvent.click(add);
  await screen.findByText(langData.EN.addedToCart);
  expect(post).toHaveBeenCalledWith("/cart/add", {
    product_id: 7, product_variant_id: 303, quantity: 1, options: { color: " black ", size: "30" },
  }, { headers: { Authorization: "Bearer verified-token" } });
  fireEvent.click(screen.getByRole("button", { name: "Blue" }));
  expect(sizeLabels()).toEqual(["8", "9", "10"]);
  // Display ordering does not change the existing first-available selection rule.
  expect(screen.getByRole("button", { name: "10" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "Black" }));
  expect(sizeLabels()).toEqual(["29", "30", "39"]);
  expect(JSON.stringify(historical)).toBe(original);
  expect(get.mock.calls.map(([url]) => url)).toEqual(["/products/7"]);
  expect(post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session", "/cart/add"]);
});

it.each([
  [["40", "29", "30", "39"], ["29", "30", "39", "40"]],
  [["7", "10", "8", "9"], ["7", "8", "9", "10"]],
  [["38.5", "40", "38", "39"], ["38", "38.5", "39", "40"]],
  [["38", "39.5", "39", "40"], ["38", "39", "39.5", "40"]],
  [["XL", "S", "XXL", "M", "XS", "L"], ["XS", "S", "M", "L", "XL", "XXL"]],
  [["3XL", "m", "2XL", "2XS", "xs", "4XL", "XXXS", "5XL"], ["XXXS", "2XS", "xs", "m", "2XL", "3XL", "4XL", "5XL"]],
  [["Custom 10", "Custom 2", "Custom 1"], ["Custom 1", "Custom 2", "Custom 10"]],
])("renders semantic size order for %j without rewriting labels or initial selection", async (input, expected) => {
  const historical = frozenVariantProduct(input.map((size, index) => ({
    id: 400 + index, is_active: true, sort_order: index, color: "Black", size, stock_quantity: 2,
  })));
  const original = JSON.stringify(historical);
  const get = setup(vi.fn().mockResolvedValue({ data: historical }));
  const group = await screen.findByRole("group", { name: langData.EN.size });
  expect(within(group).getAllByRole("button").map((button) => button.textContent)).toEqual(expected);
  expect(within(group).getByRole("button", { name: input[0] })).toHaveAttribute("aria-pressed", "true");
  expect(JSON.stringify(historical)).toBe(original);
  expect(get).toHaveBeenCalledTimes(1);
});

it("keeps equivalent size spellings distinct and resolves their individual real variants", async () => {
  const historical = frozenVariantProduct([
    { id: 501, is_active: true, color: "Black", size: "XXL", selling_price: 21, stock_quantity: 2 },
    { id: 502, is_active: true, color: "Black", size: "2XL", selling_price: 22, stock_quantity: 3 },
    { id: 503, is_active: true, color: "Black", size: "xxl", selling_price: 23, stock_quantity: 4 },
    { id: 504, is_active: true, color: "Black", size: "30.0", selling_price: 24, stock_quantity: 5 },
    { id: 505, is_active: true, color: "Black", size: "30", selling_price: 25, stock_quantity: 6 },
  ]);
  const { post } = setupVerifiedProduct(historical);
  const add = await screen.findByRole("button", { name: langData.EN.addToCart });
  const group = screen.getByRole("group", { name: langData.EN.size });
  expect(within(group).getAllByRole("button")).toHaveLength(5);
  for (const variant of historical.variants) {
    fireEvent.click(within(group).getByRole("button", { name: variant.size, exact: true }));
    expect(screen.getByText(`$${variant.selling_price}.00`)).toBeInTheDocument();
    expect(screen.queryByText(/in stock|low stock|out of stock/i)).not.toBeInTheDocument();
    fireEvent.click(add);
    await screen.findByText(langData.EN.addedToCart);
    expect(post).toHaveBeenLastCalledWith("/cart/add", {
      product_id: 7, product_variant_id: variant.id, quantity: 1, options: { color: variant.color, size: variant.size },
    }, { headers: { Authorization: "Bearer verified-token" } });
  }
});
