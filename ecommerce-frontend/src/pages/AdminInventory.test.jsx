// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import axios from "axios";
import langData from "../lang";
import AdminInventory from "./AdminInventory";

vi.mock("axios", () => ({ default: { get: vi.fn(), put: vi.fn() } }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("../utils/sounds", () => ({ playSuccess: vi.fn(), playError: vi.fn() }));

const categories = [{ id: 1, name: "Shoes" }, { id: 2, name: "Accessories" }];
const products = [
  { id: 1, name: "Everyday Shoes", product_code: "BBS-SHOE-001", category_id: 1, category: categories[0], stock: 24, selling_price: 20, image_url: "/shoe.png",
    variants: [1, 2, 3, 4].map(id => ({ id, variant_sku: `SHOE-BLACK-${id}`, color: "Black", size: String(id), stock_quantity: 6, is_active: true })) },
  { id: 2, name: "Low Hat", product_code: "HAT-LOW", category_id: 2, category: categories[1], stock: 3, selling_price: 5 },
  { id: 3, name: "Empty Bag", product_code: "BAG-EMPTY", category_id: 2, category: categories[1], stock: 0, selling_price: 8 },
  { id: 4, name: "Mismatch Shoe", product_code: "SHOE-MISMATCH", category_id: 1, category: categories[0], stock: 99, selling_price: 12,
    variants: [{ id: 5, variant_sku: "MISMATCH-BLUE", color: "Blue", stock_quantity: 6, is_active: true }, { id: 6, variant_sku: "MISMATCH-RED", color: "Red", stock_quantity: 2, is_active: true }] },
];
beforeEach(() => {
  axios.get.mockImplementation(url => Promise.resolve({ data: url === "/products" ? products : categories }));
  axios.put.mockResolvedValue({ data: {} });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });

function page(lang = "EN") {
  return render(<MemoryRouter initialEntries={["/admin/inventory"]}><Routes>
    <Route path="/admin/inventory" element={<AdminInventory lang={lang} />} />
    <Route path="/admin/products" element={<p>Catalog destination</p>} />
  </Routes></MemoryRouter>);
}
function row(name) { return within(document.querySelector(".inventory-table")).getByText(name).closest("tr"); }

it.each(["EN", "KH", "CN"])("preserves summary and attention values with clean localized sections in %s", async lang => {
  const t = langData[lang];
  const { container } = page(lang);
  await screen.findByRole("table");
  const summary = within(container.querySelector(".inventory-summary-grid"));
  for (const [label, count] of [[t.totalProducts, 4], [t.inStock, 1], [t.lowStock, 2], [t.outOfStock, 1]]) {
    expect(summary.getByRole("button", { name: `${label}${count}` })).toBeInTheDocument();
  }
  expect(summary.queryByRole("heading")).not.toBeInTheDocument();
  for (const title of [t.productsNeedingStock, t.inventorySearchAndFilters, t.currentStock]) {
    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
  }
  const productRow = row("Everyday Shoes");
  fireEvent.click(within(productRow).getByRole("button", { name: `${t.productVariants}: 4` }));
  const expandedRow = productRow.nextElementSibling;
  expect(expandedRow).toHaveClass("product-variant-expanded-row");
  expect(expandedRow).not.toHaveAttribute("hidden");
  expect(expandedRow.querySelector("td")).toHaveAttribute("colspan", "7");
  const variantTable = within(expandedRow).getByRole("table", { name: `${t.productVariants}: 4` });
  expect(within(variantTable).getByRole("columnheader", { name: t.variantSku })).toBeInTheDocument();
  expect(within(variantTable).getByRole("columnheader", { name: t.variantColor })).toBeInTheDocument();
  expect(within(variantTable).getAllByRole("cell", { name: t.inStock })).toHaveLength(4);
  const attention = within(container.querySelector(".inventory-action-panel"));
  expect(attention.getAllByText(t.lowStockProducts)).toHaveLength(2);
  expect(attention.getAllByText(t.outOfStockProducts)).toHaveLength(2);
  expect(attention.getByRole("button", { name: /Low Hat/ })).toHaveTextContent("3");
  expect(attention.getByRole("button", { name: /Empty Bag/ })).toHaveTextContent("0");
  expect(attention.getByRole("button", { name: /Mismatch Shoe/ })).toHaveTextContent("8");
  expect(screen.getAllByRole("status")).toHaveLength(1);
  expect(screen.getByRole("status")).toHaveTextContent(t.inventoryProductCount.replace("{count}", "4"));
  expect(container.querySelector(".inventory-header-meta")).toBeNull();
  for (const removed of [t.actionNeeded, t.productsNeedingStockHelp, t.inventoryTable, t.inventoryTableHelp, t.filteredProducts]) {
    expect(screen.queryByText(removed, { exact: true })).not.toBeInTheDocument();
  }
  expect(screen.getByRole("link", { name: t.manageCatalogInProducts })).toHaveAttribute("href", "/admin/products");
  expect(within(row("Everyday Shoes")).getByRole("button", { name: t.addStock })).toBeInTheDocument();
});

it("retains thumbnail/SKU and all variant details without repeated stock totals or meter", async () => {
  page(); await screen.findByRole("table");
  const shoe = row("Everyday Shoes");
  expect(within(shoe).getByRole("img", { name: "Everyday Shoes" })).toHaveAttribute("src", "/shoe.png");
  expect(within(shoe).getByText("BBS-SHOE-001")).toBeInTheDocument();
  const disclosure = within(shoe).getByRole("button", { name: `${langData.EN.productVariants}: 4` });
  expect(disclosure).toBeInTheDocument();
  expect(disclosure).toHaveAttribute("aria-expanded", "false");
  expect(shoe.nextElementSibling).toHaveAttribute("hidden");
  fireEvent.click(disclosure);
  expect(disclosure).toHaveAttribute("aria-expanded", "true");
  const expandedRow = shoe.nextElementSibling;
  expect(expandedRow).toHaveClass("product-variant-expanded-row");
  expect(expandedRow).not.toHaveAttribute("hidden");
  expect(expandedRow.querySelector("td")).toHaveAttribute("colspan", "7");
  const variants = within(expandedRow).getByRole("table", { name: `${langData.EN.productVariants}: 4` });
  expect(within(variants).getAllByRole("row")).toHaveLength(5);
  expect(within(variants).getByRole("cell", { name: "SHOE-BLACK-4" })).toBeInTheDocument();
  expect(within(variants).getAllByRole("cell", { name: "Black" })).toHaveLength(4);
  expect(within(variants).getByRole("cell", { name: "4" })).toBeInTheDocument();
  expect(within(variants).getAllByRole("cell", { name: langData.EN.inStock })).toHaveLength(4);
  expect(shoe.querySelector(".inventory-stock-number")).toHaveTextContent("24");
  expect(within(shoe).queryByText(/Product stock total|Active variant total/)).not.toBeInTheDocument();
  expect(shoe.querySelector(".inventory-stock-meter")).toBeNull();
  const mismatch = row("Mismatch Shoe");
  expect(mismatch.querySelector(".inventory-stock-number")).toHaveTextContent("8");
  expect(within(mismatch).getByText("Product stock total: 99")).toBeInTheDocument();
  expect(within(mismatch).getByText(langData.EN.compatibilityStockMismatch)).toBeInTheDocument();
  fireEvent.click(within(mismatch).getByRole("button", { name: `${langData.EN.productVariants}: 2` }));
  expect(mismatch.nextElementSibling).not.toHaveAttribute("hidden");
  expect(shoe.nextElementSibling).not.toHaveAttribute("hidden");
});

it("shows variant statuses using the existing threshold fallback and retains inactive variants", async () => {
  const product = { ...products[0], stock: 11, variants: [
    { id: 41, variant_sku: "OUT-S", color: "Blue", size: "S", stock_quantity: 0, low_stock_threshold: 5, is_active: true },
    { id: 42, variant_sku: "LOW-M", color: "Blue", size: "M", stock_quantity: 5, low_stock_threshold: 0, is_active: true },
    { id: 43, variant_sku: "IN-L", color: "Blue", size: "L", stock_quantity: 6, low_stock_threshold: 5, is_active: true },
    { id: 44, variant_sku: "OLD-XL", color: "Blue", size: "XL", stock_quantity: 99, is_active: false },
  ] };
  axios.get.mockImplementation(url => Promise.resolve({ data: url === "/products" ? [product] : categories }));
  const { container } = page();
  await screen.findByRole("table");
  const productRow = row(product.name);
  const disclosure = within(productRow).getByRole("button", { name: `${langData.EN.productVariants}: 4` });
  expect(disclosure).toHaveAttribute("aria-expanded", "false");
  expect(productRow.nextElementSibling).toHaveAttribute("hidden");
  fireEvent.click(disclosure);
  expect(disclosure).toHaveAttribute("aria-expanded", "true");
  const expandedRow = productRow.nextElementSibling;
  expect(expandedRow).toHaveClass("product-variant-expanded-row");
  expect(expandedRow).not.toHaveAttribute("hidden");
  expect(expandedRow.querySelector("td")).toHaveAttribute("colspan", "7");
  const table = within(expandedRow).getByRole("table", { name: `${langData.EN.productVariants}: 4` });
  expect(within(table).getByRole("row", { name: /OUT-S/ })).toHaveTextContent(langData.EN.outOfStock);
  expect(within(table).getByRole("row", { name: /LOW-M/ })).toHaveTextContent(langData.EN.lowStock);
  expect(within(table).getByRole("row", { name: /IN-L/ })).toHaveTextContent(langData.EN.inStock);
  expect(within(table).getByRole("row", { name: /OLD-XL/ })).toHaveTextContent(langData.EN.inactiveVariant);
  expect(productRow.querySelector(".inventory-stock-number")).toHaveTextContent("11");
  expect(container.querySelectorAll(".product-variant-expanded-row")).toHaveLength(1);
});

it("preserves search including variant SKU, category/status filters and Clear Filters", async () => {
  page(); await screen.findByRole("table");
  const t = langData.EN;
  fireEvent.change(screen.getByRole("searchbox", { name: t.searchProduct }), { target: { value: "SHOE-BLACK-4" } });
  expect(screen.getByRole("status")).toHaveTextContent("Showing 1 of 4 products");
  expect(within(document.querySelector(".inventory-table")).getAllByRole("row")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: t.clearFilters }));
  fireEvent.change(screen.getByRole("combobox", { name: t.filterCategory }), { target: { value: "2" } });
  expect(screen.getByRole("status")).toHaveTextContent("Showing 2 of 4 products");
  fireEvent.change(screen.getByRole("combobox", { name: t.stockStatus }), { target: { value: "out" } });
  expect(within(document.querySelector(".inventory-table")).getByText("Empty Bag")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("Showing 1 of 4 products");
  fireEvent.click(screen.getByRole("button", { name: t.clearFilters }));
  expect(screen.getByRole("status")).toHaveTextContent("Showing 4 products");
  expect(screen.getByRole("searchbox")).toHaveValue("");
  expect(screen.getByRole("combobox", { name: t.filterCategory })).toHaveValue("all");
  expect(screen.getByRole("combobox", { name: t.stockStatus })).toHaveValue("all");
  expect(axios.get).toHaveBeenCalledTimes(2);
  expect(axios.put).not.toHaveBeenCalled();
});

it("keeps summary filters and Refresh Data working", async () => {
  const { container } = page(); await screen.findByRole("table");
  fireEvent.click(within(container.querySelector(".inventory-summary-grid")).getByRole("button", { name: `${langData.EN.lowStock}2` }));
  expect(screen.getByRole("status")).toHaveTextContent("Showing 2 of 4 products");
  fireEvent.click(screen.getByRole("button", { name: langData.EN.refreshData }));
  await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(4));
  await screen.findByRole("table");
  expect(screen.getByRole("combobox", { name: langData.EN.stockStatus })).toHaveValue("low");
});

it("opens existing Add Stock and submits the unchanged variant payload", async () => {
  page(); await screen.findByRole("table");
  fireEvent.click(within(row("Everyday Shoes")).getByRole("button", { name: "Add Stock" }));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByRole("combobox")).toHaveValue("1");
  expect(within(dialog).getAllByRole("option")).toHaveLength(4);
  fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: "4" } });
  fireEvent.change(within(dialog).getByRole("spinbutton"), { target: { value: "2" } });
  fireEvent.submit(dialog.querySelector("form"));
  await waitFor(() => expect(axios.put).toHaveBeenCalledExactlyOnceWith("/products/1/add-stock", { quantity: 2, product_variant_id: 4 }));
  await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(4));
});

it("shows the selected variant details and validates a decrease before using the existing API", async () => {
  page(); await screen.findByRole("table");
  const t = langData.EN;
  fireEvent.click(within(row("Everyday Shoes")).getByRole("button", { name: t.addStock }));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByText("Black · 1")).toBeInTheDocument();
  expect(within(dialog).getByText("SHOE-BLACK-1")).toBeInTheDocument();
  expect(within(dialog).getByText(`${t.currentStock}: 6`)).toBeInTheDocument();
  expect(within(dialog).getByText(t.totalProductStockLabel)).toBeInTheDocument();
  expect(within(dialog).getByText(t.activeVariantStockLabel)).toBeInTheDocument();
  expect(within(dialog).getByText(t.stockAfterAdjustmentLabel)).toBeInTheDocument();
  expect(within(dialog).getByPlaceholderText(t.stockAddRemarkPlaceholder)).toBeInTheDocument();

  fireEvent.click(within(dialog).getByRole("button", { name: t.decreaseStock }));
  expect(dialog.querySelector(".inventory-modal-availability")).toHaveTextContent(`${t.availableStock}: 6`);
  expect(within(dialog).getAllByRole("button", { name: t.decreaseStock, exact: true }).at(-1)).toBeDisabled();
  fireEvent.change(within(dialog).getByRole("spinbutton"), { target: { value: "7" } });
  expect(within(dialog).getByText(t.cannotDecreaseStockBelowZero)).toBeInTheDocument();
  expect(within(dialog).getAllByRole("button", { name: t.decreaseStock, exact: true }).at(-1)).toBeDisabled();

  fireEvent.change(within(dialog).getByRole("spinbutton"), { target: { value: "2" } });
  expect(within(dialog).getByText(`${t.lowStock}: 4`)).toBeInTheDocument();
  fireEvent.change(within(dialog).getByLabelText(`${t.reason} *`), { target: { value: "Damaged item" } });
  expect(within(dialog).getAllByRole("button", { name: t.decreaseStock, exact: true }).at(-1)).toBeEnabled();
  fireEvent.submit(dialog.querySelector("form"));
  await waitFor(() => expect(axios.put).toHaveBeenCalledExactlyOnceWith("/products/1/adjust-stock", {
    quantity: 2,
    product_variant_id: 1,
    action: "decrease",
    reason: "Damaged item",
  }));
});

it.each(["EN", "KH", "CN"])("keeps compact adjustment labels and reason guidance translated in %s", async lang => {
  page(lang); await screen.findByRole("table");
  const t = langData[lang];
  fireEvent.click(within(row("Everyday Shoes")).getByRole("button", { name: t.addStock }));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByText(t.totalProductStockLabel)).toBeInTheDocument();
  expect(within(dialog).getByText(t.activeVariantStockLabel)).toBeInTheDocument();
  expect(within(dialog).getByText(t.stockAfterAdjustmentLabel)).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: t.decreaseStock }));
  expect(within(dialog).getByPlaceholderText(t.stockDecreaseReasonPlaceholder)).toBeInTheDocument();
  expect(within(dialog).getByLabelText(`${t.reason} *`)).toBeRequired();
  fireEvent.change(within(dialog).getByRole("spinbutton"), { target: { value: "2" } });
  expect(within(dialog).getByText(`${t.lowStock}: 4`)).toBeInTheDocument();
});

it("keeps attention-card stock access and Manage Products navigation", async () => {
  const { container } = page(); await screen.findByRole("table");
  fireEvent.click(within(container.querySelector(".inventory-action-panel")).getByRole("button", { name: /Empty Bag/ }));
  expect(within(screen.getByRole("dialog")).getByText("Empty Bag")).toBeInTheDocument();
  fireEvent.click(within(screen.getByRole("dialog")).getAllByRole("button", { name: langData.EN.cancel })[0]);
  fireEvent.click(screen.getByRole("link", { name: "Manage Products" }));
  expect(screen.getByText("Catalog destination")).toBeInTheDocument();
  expect(axios.put).not.toHaveBeenCalled();
});

it("shows neutral summary and alert states until the initial product load completes", async () => {
  let resolveProducts;
  axios.get.mockImplementation(url => url === "/products"
    ? new Promise(resolve => { resolveProducts = resolve; })
    : Promise.resolve({ data: categories }));
  const { container } = page();

  expect([...container.querySelectorAll(".inventory-summary-card strong")].map(node => node.textContent)).toEqual(["—", "—", "—", "—"]);
  expect(container.querySelector(".inventory-attention-state")).toHaveTextContent(langData.EN.loadingProducts);
  expect(screen.queryByText(langData.EN.allProductsAboveThreshold)).not.toBeInTheDocument();

  resolveProducts({ data: products });
  await screen.findByRole("table");
  expect(screen.getByRole("status")).toHaveTextContent("Showing 4 products");
});

it("keeps summary and alerts unavailable after an inventory load error", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  axios.get.mockImplementation(url => url === "/products"
    ? Promise.reject(new Error("inventory unavailable"))
    : Promise.resolve({ data: categories }));
  const { container } = page();

  await waitFor(() => expect(container.querySelector(".inventory-table-panel .alert")).toHaveTextContent(langData.EN.failedToLoadProducts));
  expect([...container.querySelectorAll(".inventory-summary-card strong")].map(node => node.textContent)).toEqual(["—", "—", "—", "—"]);
  expect(screen.queryByText(langData.EN.allProductsAboveThreshold)).not.toBeInTheDocument();
  expect(container.querySelector(".inventory-table-panel .alert")).toHaveTextContent(langData.EN.failedToLoadProducts);
});

it("shows alert counts and lets admins reveal every alert product beyond the first five", async () => {
  const manyLowStockProducts = Array.from({ length: 7 }, (_, index) => ({
    id: 20 + index,
    name: `Low Stock ${index + 1}`,
    product_code: `LOW-${index + 1}`,
    stock: 2,
    selling_price: 10,
  }));
  axios.get.mockImplementation(url => Promise.resolve({ data: url === "/products" ? manyLowStockProducts : categories }));
  const { container } = page();
  await screen.findByRole("table");

  const alerts = container.querySelector(".inventory-action-panel");
  expect(within(alerts).getByText("7", { selector: ".inventory-attention-count.low strong" })).toBeInTheDocument();
  expect(within(alerts).getByText("0", { selector: ".inventory-attention-count.out strong" })).toBeInTheDocument();
  expect(alerts.querySelectorAll(".inventory-attention-card")).toHaveLength(5);
  fireEvent.click(within(alerts).getByRole("button", { name: "View all 7" }));
  expect(alerts.querySelectorAll(".inventory-attention-card")).toHaveLength(7);
  expect(within(alerts).getByRole("button", { name: "Show fewer" })).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(within(alerts).getByRole("button", { name: /Low Stock 7/ }));
  expect(within(screen.getByRole("dialog")).getByText("Low Stock 7")).toBeInTheDocument();
});

it.each([
  ["only low stock", [{ id: 30, name: "Low", stock: 2 }], ".inventory-attention-group.low", ".inventory-attention-group.out"],
  ["only out of stock", [{ id: 31, name: "Out", stock: 0 }], ".inventory-attention-group.out", ".inventory-attention-group.low"],
  ["no alerts", [{ id: 32, name: "Healthy", stock: 20 }], null, null],
])("renders compact alert groups for %s without empty panels", async (_name, data, present, absent) => {
  axios.get.mockImplementation(url => Promise.resolve({ data: url === "/products" ? data : categories }));
  const { container } = page();
  await screen.findByRole("table");
  if (present) expect(container.querySelector(present)).toBeInTheDocument();
  if (absent) expect(container.querySelector(absent)).toBeNull();
  if (!present) expect(screen.getByText(langData.EN.allProductsAboveThreshold)).toBeInTheDocument();
});
