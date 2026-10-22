// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import ProductAdmin from "./ProductAdmin";
import langData from "./lang";
import { formatVariantText } from "./utils/variantText";

vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("./utils/notify", () => ({ confirmToast: vi.fn() }));
vi.mock("./utils/sounds", () => ({ playSuccess: vi.fn(), playError: vi.fn(), playAddToCart: vi.fn() }));

let product;
beforeEach(() => {
  product = {
    id: 49, name: "Shirt", product_code: "OWNER-CODE", category_id: 1, is_active: true,
    selling_price: 35, original_price: 50, purchase_cost: 20, stock: 6,
    variants: [
      { id: 11, variant_sku: "CUSTOM-BLUE-M", color: "Blue", size: "M", size_type: "Clothing",
        selling_price: 30, original_price: 40, purchase_cost: 10, stock_quantity: 6,
        low_stock_threshold: 2, is_active: true, sort_order: 0 },
    ],
  };
  localStorage.setItem("user", JSON.stringify({ role: "admin" }));
  axios.get.mockImplementation(url => Promise.resolve({ data: url === "/products" ? [product] : [{ id: 1, name: "Clothes" }] }));
  axios.post.mockResolvedValue({ data: {} });
  axios.put.mockResolvedValue({ data: {} });
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = vi.fn(() => "blob:preview");
    static revokeObjectURL = vi.fn();
  });
});
afterEach(() => { cleanup(); localStorage.clear(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

async function setup(edit = true, lang = "EN") {
  const view = render(<MemoryRouter initialEntries={[edit ? "/admin/products/49/edit" : "/admin/products/new"]}>
    <Routes>
      <Route path="/admin/products/new" element={<ProductAdmin mode="admin" formPage lang={lang} />} />
      <Route path="/admin/products/:id/edit" element={<ProductAdmin mode="admin" formPage lang={lang} />} />
      <Route path="/admin/products" element={<p>Product list</p>} />
      <Route path="/admin/products/:id/variants" element={<p>Variant management destination</p>} />
    </Routes>
  </MemoryRouter>);
  await screen.findByRole("heading", { name: edit ? langData[lang].editProduct : langData[lang].addProduct });
  return view;
}
const field = id => document.getElementById(id);
const change = (id, value) => fireEvent.change(field(id), { target: { value } });
const submitProduct = () => fireEvent.submit(field("admin-product-editor-form"));

it("keeps the options generator off the unsaved Create Product page", async () => {
  await setup(false);
  expect(screen.queryByRole("button", { name: langData.EN.variantGenerator.generate })).not.toBeInTheDocument();
  expect(field("draft-option-color")).toBeNull();
});

it("keeps the variant manager out of Edit Product and preserves its product-update payload", async () => {
  await setup();
  expect(document.querySelector(".admin-variant-management")).toBeNull();
  expect(document.querySelector(".product-variant-drafts")).toBeNull();
  submitProduct();
  await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(1));
  const [url, payload] = axios.post.mock.calls[0];
  expect(url).toBe("/products/49");
  expect(payload).toBeInstanceOf(FormData);
  expect(payload.get("_method")).toBe("PUT");
  expect(payload.has("variants")).toBe(false);
  expect([...payload.values()]).not.toContain("OWNER-CODE-RED");
});

it("creates with unchanged pricing mapping, empty optional prices and zero initial product stock", async () => {
  await setup(false);
  expect(field("product-original_price")).toHaveValue(null);
  expect(field("product-purchase_cost")).toHaveValue(null);
  expect(field("product-selling_price")).toBeRequired();
  expect(field("product-original_price")).not.toBeRequired();
  change("product-name", "New Shirt"); change("product-category", "1");
  change("product-code", "MANUAL-123"); change("product-selling_price", "35.25");
  fireEvent.change(screen.getByLabelText(langData.EN.mainImage), { target: { files: [new File(["image"], "shirt.png", { type: "image/png" })] } });
  submitProduct();
  await waitFor(() => expect(axios.post).toHaveBeenCalledWith("/products", expect.any(FormData)));
  const data = axios.post.mock.calls[0][1];
  expect(Object.fromEntries(["product_code", "selling_price", "original_price", "purchase_cost", "stock"].map(key => [key, data.get(key)])))
    .toEqual({ product_code: "MANUAL-123", selling_price: "35.25", original_price: "", purchase_cost: "", stock: "0" });
  expect([...data.keys()]).not.toEqual(expect.arrayContaining(["margin", "discount_percentage"]));
});

it("previews discounts and unit margins without submitting them or changing an existing SKU", async () => {
  await setup();
  const pricing = document.querySelector(".product-create-section-pricing");
  expect(pricing).toHaveTextContent("30% OFF");
  expect(pricing).toHaveTextContent("Estimated Unit Margin: $15.00");
  expect(field("product-code")).toHaveValue("OWNER-CODE");
  change("product-selling_price", "40");
  expect(pricing).toHaveTextContent("20% OFF");
  expect(pricing).toHaveTextContent("$20.00");
  expect(axios.post).not.toHaveBeenCalled();
  submitProduct();
  await waitFor(() => expect(axios.post).toHaveBeenCalled());
  const [url, data] = axios.post.mock.calls[0];
  expect(url).toBe("/products/49");
  expect(data.get("_method")).toBe("PUT");
  expect(data.get("selling_price")).toBe("40");
  expect(data.get("original_price")).toBe("50");
  expect(data.get("purchase_cost")).toBe("20");
  expect(data.get("product_code")).toBe("OWNER-CODE");
  expect(data.has("margin")).toBe(false);
});

it("shows the existing original-price rule inline and prevents an invalid product submission", async () => {
  await setup();
  change("product-original_price", "20");
  expect(field("product-original_price")).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByRole("alert")).toHaveTextContent(langData.EN.originalPriceMustBeGreater);
  submitProduct();
  expect(toast.error).toHaveBeenCalledWith(langData.EN.originalPriceMustBeGreater);
  expect(axios.post).not.toHaveBeenCalled();
  change("product-original_price", "");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(field("product-original_price")).toHaveValue(null);
});

it("loads and saves legitimate zero prices exactly rather than converting them to empty", async () => {
  product.selling_price = 0; product.original_price = 0; product.purchase_cost = 0;
  await setup();
  for (const name of ["selling_price", "original_price", "purchase_cost"]) expect(field(`product-${name}`)).toHaveValue(0);
  submitProduct();
  await waitFor(() => expect(axios.post).toHaveBeenCalled());
  for (const name of ["selling_price", "original_price", "purchase_cost"]) expect(axios.post.mock.calls[0][1].get(name)).toBe("0");
});

it.each([false, true])("places a single video upload after Detail Image 3 in the media grid (edit=%s)", async edit => {
  await setup(edit);
  const input = screen.getByLabelText(langData.EN.productVideo);
  const cell = input.closest(".product-video-upload");
  expect(cell.closest(".product-media-section")).not.toBeNull();
  expect(cell.previousElementSibling).toContainElement(screen.getByLabelText(langData.EN.detailImage3));
  expect(document.querySelectorAll('input[name="video"]')).toHaveLength(1);
  expect(document.querySelector(".product-video-section")).toBeNull();
  expect(input).toHaveAttribute("accept", "video/mp4,video/webm,video/quicktime");
});

it.each([false, true])("previews and submits the same video file in the existing payload (edit=%s)", async edit => {
  await setup(edit);
  if (!edit) {
    change("product-name", "New Shirt"); change("product-category", "1");
    change("product-code", "MANUAL-123"); change("product-selling_price", "35");
    fireEvent.change(screen.getByLabelText(langData.EN.mainImage), {
      target: { files: [new File(["image"], "shirt.png", { type: "image/png" })] },
    });
  }
  const video = new File(["video"], "shirt.mp4", { type: "video/mp4" });
  fireEvent.change(screen.getByLabelText(langData.EN.productVideo), { target: { files: [video] } });
  expect(document.querySelector(".product-video-upload figure video")).toHaveAttribute("src", "blob:preview");
  expect(axios.post).not.toHaveBeenCalled();
  submitProduct();
  await waitFor(() => expect(axios.post).toHaveBeenCalled());
  const [url, data] = axios.post.mock.calls[0];
  expect(url).toBe(edit ? "/products/49" : "/products");
  expect(data.get("video")).toBe(video);
  expect(data.getAll("video")).toHaveLength(1);
  expect(data.get("_method")).toBe(edit ? "PUT" : null);
});

it("preserves the saved edit video when a pending replacement is changed and cleared", async () => {
  product.video_url = "https://example.test/storage/shirt.mp4";
  await setup();
  const input = screen.getByLabelText(langData.EN.productVideo);
  const card = input.closest(".product-video-upload");
  expect(card.querySelector(".is-video video")).toHaveAttribute("src", product.video_url);
  expect(card.querySelector(".is-video video")).toHaveAttribute("controls");
  for (const [name, type] of [["replacement.mov", "video/quicktime"], ["replacement.webm", "video/webm"]]) {
    fireEvent.change(input, { target: { files: [new File(["video"], name, { type })] } });
    expect(within(card).getByText(name)).toBeInTheDocument();
    expect(card.querySelectorAll("figure video")).toHaveLength(1);
  }
  fireEvent.change(input, { target: { files: [] } });
  expect(card.querySelector("figure video")).toBeNull();
  expect(URL.revokeObjectURL).toHaveBeenCalled();
  expect(card.querySelector(".is-video video")).toHaveAttribute("src", product.video_url);
  submitProduct();
  await waitFor(() => expect(axios.post).toHaveBeenCalled());
  expect(axios.post.mock.calls[0][1].has("video")).toBe(false);
});

it("keeps existing video format and size validation", async () => {
  await setup();
  const input = screen.getByLabelText(langData.EN.productVideo);
  fireEvent.change(input, { target: { files: [new File(["text"], "invalid.txt", { type: "text/plain" })] } });
  expect(toast.error).toHaveBeenCalledWith(langData.EN.invalidVideoFile);
  const oversized = new File(["video"], "large.mp4", { type: "video/mp4" });
  Object.defineProperty(oversized, "size", { value: 20 * 1024 * 1024 + 1 });
  fireEvent.change(input, { target: { files: [oversized] } });
  expect(toast.error).toHaveBeenCalledWith(langData.EN.videoTooLarge);
  expect(document.querySelector(".product-video-upload figure")).toBeNull();
  expect(axios.post).not.toHaveBeenCalled();
});

it.each(["EN", "KH", "CN"])("replaces embedded variant controls with the localized summary and Manage Variants navigation in %s", async lang => {
  product.stock = 45;
  await setup(true, lang);
  const t = langData[lang];
  const section = document.querySelector(".product-variant-summary");
  expect(within(section).getByText(t.productVariants)).toBeInTheDocument();
  expect(section).toHaveTextContent(formatVariantText(t.variantGenerator.stockSummary, { count: 1, stock: 45 }));
  const manage = within(section).getByRole("link", { name: t.manageVariants });
  expect(manage).toHaveAttribute("href", "/admin/products/49/variants");
  expect(document.querySelector(".product-variant-disclosure")).toBeNull();
  expect(document.querySelector(".product-variant-drafts")).toBeNull();
  expect(document.querySelector(".admin-variant-form")).toBeNull();
  expect(screen.queryByRole("button", { name: t.variantGenerator.addManually })).not.toBeInTheDocument();
  expect(screen.getByLabelText(`${t.productEditor.sellingPrice} *`)).toHaveAttribute("name", "selling_price");
  expect(screen.getByText(t.productEditor.costHelp)).toBeInTheDocument();
  fireEvent.click(manage);
  expect(await screen.findByText("Variant management destination")).toBeInTheDocument();
  expect(axios.post).not.toHaveBeenCalled();
  expect(axios.put).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
});
