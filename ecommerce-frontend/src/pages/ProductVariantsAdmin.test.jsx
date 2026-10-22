// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import ProductVariantsAdmin from "./ProductVariantsAdmin";
import langData from "../lang";
import { confirmToast } from "../utils/notify";
import { formatVariantText } from "../utils/variantText";

vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("../utils/notify", () => ({ confirmToast: vi.fn() }));
vi.mock("../utils/sounds", () => ({ playSuccess: vi.fn(), playError: vi.fn(), playAddToCart: vi.fn() }));

let product;
beforeEach(() => {
  product = {
    id: 49, name: "Shirt", product_code: "OWNER-CODE", category_id: 1, is_active: true,
    selling_price: 35, original_price: 50, purchase_cost: 20, stock: 6, category: { id: 1, name: "Clothes" }, image_url: "/storage/shirt.png",
    variants: [
      { id: 11, variant_sku: "CUSTOM-BLUE-M", color: "Blue", size: "M", size_type: "Clothing",
        selling_price: 30, original_price: 40, purchase_cost: 10, stock_quantity: 6,
        low_stock_threshold: 2, is_active: true, sort_order: 0 },
    ],
  };
  localStorage.setItem("user", JSON.stringify({ role: "admin" }));
  axios.get.mockImplementation(url => url === "/admin/products/49"
    ? Promise.resolve({ data: product })
    : Promise.reject(new Error(`Unexpected GET: ${url}`)));
  axios.post.mockResolvedValue({ data: {} });
  axios.put.mockResolvedValue({ data: {} });
});
afterEach(() => { cleanup(); localStorage.clear(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

function renderPage(lang = "EN", id = "49") {
  return render(<MemoryRouter initialEntries={[`/admin/products/${id}/variants`]}>
    <Routes>
      <Route path="/admin/products/:id/variants" element={<ProductVariantsAdmin lang={lang} />} />
      <Route path="/admin/products/:id/edit" element={<p>Product editor destination</p>} />
      <Route path="/admin/products" element={<p>Product list destination</p>} />
    </Routes>
  </MemoryRouter>);
}
async function setup(lang = "EN") {
  const view = renderPage(lang);
  await waitFor(() => expect(document.querySelector(".admin-variant-management")).toBeInTheDocument());
  return view;
}
const field = id => document.getElementById(id);
const change = (id, value) => fireEvent.change(field(id), { target: { value } });
function variantEditor(edit = false, lang = "EN") {
  const t = langData[lang];
  if (edit) document.querySelector(".product-variant-disclosure").open = true;
  fireEvent.click(screen.getByRole("button", { name: edit ? t.edit : t.variantGenerator.addManually }));
  return within(document.querySelector(".admin-variant-form"));
}

const generateButton = count => screen.getByRole("button", {
  name: formatVariantText(langData.EN.variantGenerator.generateCount, { count }),
});

function addOptions(name, values) {
  if (!values) return;
  const addLabel = name === "color" ? langData.EN.variantGenerator.addColor : langData.EN.variantGenerator.addSize;
  fireEvent.click(screen.getByRole("button", { name: addLabel }));
  change(`draft-option-${name}`, values);
  fireEvent.keyDown(field(`draft-option-${name}`), { key: "Enter" });
}

function generateOptions(colors = "Black, Brown", sizes = "39, 40, 41") {
  addOptions("color", colors);
  addOptions("size", sizes);
  fireEvent.click(document.querySelector(".variant-generate"));
}

function createdBatch(rows) {
  return { status: 201, data: { created: true, count: rows.length,
    variants: rows.map((row, index) => ({ ...row, id: 100 + index })) } };
}

it.each(["EN", "KH", "CN"].flatMap(lang => [0, 2, 12].map(count => [lang, count])))(
  "shows %s saved variant count %i above Add New Variants in the collapsed Existing Variants summary",
  async (lang, count) => {
    const saved = product.variants[0];
    product.variants = Array.from({ length: count }, (_, index) => ({
      ...saved, id: 11 + index, size: String(index + 1), variant_sku: `SAVED-${index + 1}`,
    }));
    await setup(lang);
    const disclosure = document.querySelector(".product-variant-disclosure");
    const summary = disclosure.querySelector("summary");
    expect(summary).toHaveTextContent(langData[lang].variantGenerator.existing.replace("{count}", String(count)));
    expect(summary).not.toHaveTextContent("{count}");
    expect(summary).toBeVisible();
    expect(disclosure).not.toHaveAttribute("open");
    expect(disclosure.querySelectorAll(".admin-variant-row")).toHaveLength(count);
    const addNew = screen.getByRole("heading", { name: langData[lang].variantGenerator.addNew, level: 3 });
    expect(summary.compareDocumentPosition(addNew) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(addNew.compareDocumentPosition(screen.getByText(langData[lang].variantGenerator.intro))
      & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  },
);

it.each(["EN", "KH", "CN"])("keeps manual creation accessible beside Add New Variants without generator settings in %s", async lang => {
  await setup(lang);
  const t = langData[lang];
  const disclosure = document.querySelector(".product-variant-disclosure");
  const stockSummary = document.querySelector(".admin-variant-stock-summary");
  expect(stockSummary.nextElementSibling).toBe(disclosure);
  expect(disclosure).not.toHaveAttribute("open");
  const generator = document.querySelector(".product-variant-drafts");
  const heading = within(generator).getByRole("heading", { name: t.variantGenerator.addNew });
  const manual = within(generator).getByRole("button", { name: t.variantGenerator.addManually });
  expect(manual).toBeVisible();
  expect(manual).toBeEnabled();
  expect(heading.parentElement).toContainElement(manual);
  expect(manual.closest("details")).toBeNull();
  expect(within(generator).queryByText(/More settings|ការកំណត់បន្ថែម|更多设置/)).not.toBeInTheDocument();
  expect(within(generator).queryByText(t.productEditor.sizingType)).not.toBeInTheDocument();
  expect(field("draft-default-size_type")).toBeNull();
  expect(within(generator).queryByRole("heading", { name: t.variantGenerator.generated })).not.toBeInTheDocument();
  expect(within(generator).queryByText(formatVariantText(t.variantGenerator.unsaved, { count: 0 }))).not.toBeInTheDocument();
  fireEvent.click(manual);
  expect(disclosure).not.toHaveAttribute("open");
  expect(within(document.querySelector(".admin-variant-form")).getByRole("button", { name: t.addVariant })).toBeVisible();
  expect(axios.post).not.toHaveBeenCalled();
});

it.each(["EN", "KH", "CN"])("shows color/size first in saved rows and keeps SKU, pricing, stock and actions in %s", async lang => {
  await setup(lang);
  const t = langData[lang];
  const section = document.querySelector(".admin-variant-management");
  expect(within(section).getByText(t.variantGenerator.intro)).toBeInTheDocument();
  expect(document.querySelector(".admin-variant-stock-summary")).toHaveTextContent(
    formatVariantText(t.variantGenerator.stockSummary, { count: 1, stock: 6 }),
  );
  expect(within(section).getByText(t.stockManagedInInventory)).toBeInTheDocument();
  expect(within(section).queryByText(t.variantStockMismatchWarning)).not.toBeInTheDocument();
  document.querySelector(".product-variant-disclosure").open = true;
  const row = document.querySelector(".admin-variant-row");
  expect(within(row).getByText("Blue / M").closest("strong")).not.toBeNull();
  expect(within(row).getByText("CUSTOM-BLUE-M").closest("small")).not.toBeNull();
  expect(within(row).queryByText(t.productEditor.clothingSize)).not.toBeInTheDocument();
  expect(within(row).queryByText(t.realVariant)).not.toBeInTheDocument();
  expect(within(row).getByText(`${t.stock}: 6`)).toBeInTheDocument();
  expect(within(row).getByLabelText(t.sellPrice)).toHaveTextContent("$30.00");
  expect(within(row).getByText(t.activeVariant)).toBeInTheDocument();
  expect(within(row).getByRole("button", { name: t.edit })).toBeEnabled();
  expect(within(row).getByRole("button", { name: t.delete })).toBeDisabled();
});

it.each([
  [1, "1 variant • 1 unit in stock"],
  [2, "2 variants • 2 units in stock"],
])("uses English singular/plural wording for %i saved variants and stock units", async (count, summary) => {
  const saved = product.variants[0];
  product.variants = Array.from({ length: count }, (_, index) => ({
    ...saved, id: 11 + index, size: String(index + 1), variant_sku: `SAVED-${index + 1}`, stock_quantity: 1,
  }));
  await setup();
  expect(document.querySelector(".admin-variant-stock-summary")).toHaveTextContent(summary);
  expect(document.querySelector(".product-variant-disclosure summary")).toHaveTextContent(`Existing Variants (${count})`);
});

it("retains the default compatibility badge and excludes inactive stock from the summary", async () => {
  product.variants.push({
    ...product.variants[0], id: 12, variant_sku: "DEFAULT", color: null, size: null,
    size_type: null, stock_quantity: 4, is_active: false,
  });
  await setup();
  document.querySelector(".product-variant-disclosure").open = true;
  const row = screen.getByText("DEFAULT").closest(".admin-variant-row");
  expect(within(row).getByText(langData.EN.noVariantCompatibility)).toBeInTheDocument();
  expect(within(row).getByText(langData.EN.inactiveVariant)).toBeInTheDocument();
  expect(within(row).getByText(`${langData.EN.stock}: 4`)).toBeInTheDocument();
  expect(document.querySelector(".admin-variant-stock-summary")).toHaveTextContent("2 variants • 6 units in stock");
  expect(screen.queryByText(langData.EN.variantStockMismatchWarning)).not.toBeInTheDocument();
});

it("saves six generated variants once, refreshes real saved rows/stock, and keeps product context and option chips", async () => {
  const originalVariant = structuredClone(product.variants[0]);
  confirmToast.mockResolvedValue(true);
  axios.post.mockImplementation(async (url, { variants }) => {
    expect(url).toBe("/products/49/variants/batch");
    const response = createdBatch(variants);
    // The authoritative aggregate intentionally differs from the local opening-stock sum.
    product = { ...product, stock: 31, variants: [...product.variants, ...response.data.variants] };
    return response;
  });
  await setup();
  generateOptions();
  fireEvent.change(screen.getByRole("spinbutton", { name: "Opening Stock: Black / 39" }), { target: { value: "2" } });
  fireEvent.click(screen.getByRole("button", { name: "Save 6 Variants" }));
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("6 variants created successfully."));
  await waitFor(() => expect(document.querySelectorAll(".admin-variant-row")).toHaveLength(7));
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(axios.get.mock.calls.filter(([url]) => url === "/admin/products/49")).toHaveLength(2);
  expect(screen.getByRole("button", { name: langData.EN.editProduct })).toBeInTheDocument();
  expect(field("product-name")).toBeNull();
  expect(document.querySelector(".admin-variant-stock-summary")).toHaveTextContent("7 variants • 8 units in stock");
  expect(document.querySelector(".product-variant-disclosure summary")).toHaveTextContent("Existing Variants (7)");
  expect(screen.getByText(`${langData.EN.productStock}: 31`)).toBeInTheDocument();
  expect(screen.getByText(`${langData.EN.totalVariantStock}: 8`)).toBeInTheDocument();
  expect(document.querySelector(".product-variant-disclosure")).toHaveAttribute("open");
  expect(product.variants[0]).toEqual(originalVariant);
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: langData.EN.variantGenerator.generated })).not.toBeInTheDocument();
  const savedRow = screen.getByText("OWNER-CODE-BLACK-39").closest(".admin-variant-row");
  expect(document.querySelector(".product-variant-disclosure")).toContainElement(savedRow);
  expect(savedRow.compareDocumentPosition(screen.getByRole("heading", { name: langData.EN.variantGenerator.addNew }))
    & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await waitFor(() => expect(within(savedRow).getByRole("button", { name: langData.EN.edit })).toBeEnabled());
  fireEvent.click(within(savedRow).getByRole("button", { name: langData.EN.edit }));
  expect(field("variant-stock_quantity")).toHaveValue(2);
  expect(field("variant-stock_quantity")).toBeDisabled();
  fireEvent.click(generateButton(6));
  expect(screen.queryByRole("heading", { name: langData.EN.variantGenerator.generated })).not.toBeInTheDocument();
  expect(screen.queryByText("6 combinations · 6 already exist · 0 new variants generated")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Save 6 Variants" })).not.toBeInTheDocument();
  expect(axios.put).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
});

it("preserves uncertain drafts through a quiet reload and reconciles only authoritative saved combinations", async () => {
  confirmToast.mockResolvedValue(true);
  axios.post.mockImplementation(async (_url, { variants }) => {
    product = { ...product, stock: 18, variants: [...product.variants, { ...variants[0], id: 101 }] };
    throw new Error("Connection interrupted");
  });
  await setup();
  generateOptions("Black, Brown", "");
  fireEvent.click(screen.getByRole("button", { name: "Save 2 Variants" }));
  await screen.findByText(langData.EN.variantGenerator.uncertain);
  expect(screen.queryByRole("button", { name: langData.EN.productEditor.saveChanges })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: langData.EN.variantGenerator.addManually })).toBeDisabled();
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(axios.get.mock.calls.filter(([url]) => url === "/admin/products/49")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: langData.EN.variantGenerator.reload }));
  await screen.findByText("1 variant was found saved. 1 variant still needs review.");
  expect(screen.queryByRole("rowheader", { name: /^Black/ })).not.toBeInTheDocument();
  expect(screen.getByRole("rowheader", { name: /^Brown/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Save 1 Variant" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: langData.EN.productEditor.saveChanges })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Remove color Black" })).toBeInTheDocument();
  expect(document.querySelector(".admin-variant-stock-summary")).toHaveTextContent("2 variants • 6 units in stock");
  expect(screen.getByText(`${langData.EN.productStock}: 18`)).toBeInTheDocument();
  expect(axios.post).toHaveBeenCalledTimes(1);
});

it("keeps saved drafts cleared and chips intact when only the post-save refresh fails", async () => {
  confirmToast.mockResolvedValue(true);
  axios.post.mockImplementation(async (_url, { variants }) => {
    const response = createdBatch(variants);
    product = { ...product, stock: 10, variants: [...product.variants, ...response.data.variants] };
    axios.get.mockRejectedValueOnce(new Error("Reload unavailable"));
    return response;
  });
  await setup();
  generateOptions("Red", "");
  fireEvent.click(screen.getByRole("button", { name: "Save 1 Variant" }));
  await screen.findByText(langData.EN.variantGenerator.refreshRequired);
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: langData.EN.variantGenerator.generated })).not.toBeInTheDocument();
  expect(document.querySelector(".product-variant-disclosure summary")).toHaveTextContent("Existing Variants (1)");
  expect(document.querySelectorAll(".admin-variant-row")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Remove color Red" })).toBeInTheDocument();
  expect(generateButton(1)).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: langData.EN.variantGenerator.reload }));
  await waitFor(() => expect(document.querySelectorAll(".admin-variant-row")).toHaveLength(2));
  expect(document.querySelector(".product-variant-disclosure summary")).toHaveTextContent("Existing Variants (2)");
  expect(document.querySelector(".product-variant-disclosure")).toContainElement(screen.getByText("OWNER-CODE-RED"));
  expect(generateButton(1)).toBeEnabled();
  expect(axios.post).toHaveBeenCalledTimes(1);
});

it("blocks an already-open manual save during a generated save without a separate product save", async () => {
  let reject;
  axios.post.mockImplementation(() => new Promise((_resolve, fail) => { reject = fail; }));
  confirmToast.mockResolvedValue(true);
  await setup();
  const manual = variantEditor();
  change("variant-color", "Green");
  generateOptions("Red", "");
  fireEvent.click(screen.getByRole("button", { name: "Save 1 Variant" }));
  await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(1));
  expect(manual.getByRole("button", { name: langData.EN.addVariant })).toBeDisabled();
  expect(screen.queryByRole("button", { name: langData.EN.productEditor.saveChanges })).not.toBeInTheDocument();
  fireEvent.click(manual.getByRole("button", { name: langData.EN.addVariant }));
  expect(axios.post).toHaveBeenCalledTimes(1);
  await act(async () => reject({ response: { status: 500, data: { error_code: "variant_batch_failed" } } }));
  expect(manual.getByRole("button", { name: langData.EN.addVariant })).toBeEnabled();
  expect(field("variant-color")).toHaveValue("Green");
});

it("generates and reviews local drafts on the dedicated page without product, variant or stock requests", async () => {
  const saved = structuredClone(product);
  await setup();
  const reads = axios.get.mock.calls.length;
  expect(screen.queryByRole("heading", { name: langData.EN.variantGenerator.generated })).not.toBeInTheDocument();
  generateOptions(" Blue, Red ", " M ");
  expect(screen.getByText("2 combinations · 1 already exists · 1 new variant generated")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: langData.EN.variantGenerator.generated })).toBeVisible();
  const review = screen.getByRole("region", { name: langData.EN.variantGenerator.generated });
  expect(within(review).getByRole("rowheader", { name: /^Red \/ M/ })).toBeInTheDocument();
  expect(within(review).queryByRole("rowheader", { name: /^Blue \/ M/ })).not.toBeInTheDocument();
  fireEvent.click(within(review).getByRole("button", { name: "Edit Red / M" }));
  expect(within(review).queryByRole("combobox", { name: `${langData.EN.productEditor.sizingType}: Red / M` })).not.toBeInTheDocument();
  const opening = within(review).getByRole("spinbutton", { name: "Opening Stock: Red / M" });
  expect(opening.form).toBeNull();
  fireEvent.change(opening, { target: { value: "7" } });
  fireEvent.keyDown(opening, { key: "Enter" });
  fireEvent.change(within(review).getByRole("textbox", { name: `${langData.EN.variantSku}: Red / M` }), { target: { value: "LOCAL-CUSTOM" } });
  expect(axios.get).toHaveBeenCalledTimes(reads);
  expect(axios.post).not.toHaveBeenCalled();
  expect(axios.put).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
  expect(product).toEqual(saved);
  // The separate saved-row editor still uses the original values and read-only stock.
  variantEditor(true);
  expect(field("variant-sku")).toHaveValue("CUSTOM-BLUE-M");
  expect(field("variant-stock_quantity")).toHaveValue(6);
  expect(field("variant-stock_quantity")).toBeDisabled();
  expect(opening).toHaveValue(7);
});

it("preserves the existing saved-variant delete action independently of drafts", async () => {
  product.variants.push({ ...product.variants[0], id: 12, color: "Red", variant_sku: "SAVED-RED" });
  axios.delete.mockResolvedValue({ data: {} });
  confirmToast.mockResolvedValue(true);
  await setup();
  document.querySelector(".product-variant-disclosure").open = true;
  const row = screen.getByText("SAVED-RED").closest(".admin-variant-row");
  fireEvent.click(within(row).getByRole("button", { name: langData.EN.delete }));
  await waitFor(() => expect(axios.delete).toHaveBeenCalledWith("/products/49/variants/12"));
  expect(axios.post).not.toHaveBeenCalled();
  expect(axios.put).not.toHaveBeenCalled();
});

it("creates a custom text variant with inherited prices and uses existing color/size suggestions", async () => {
  await setup();
  const editor = variantEditor();
  expect(editor.getByRole("checkbox", { name: langData.EN.productEditor.useProductPricing })).toBeChecked();
  expect(field("variant-selling_price")).toBeNull();
  expect(field("variant-sku")).toHaveValue("");
  expect(field("variant-low_stock_threshold")).toHaveValue(3);
  expect(field("variant-sort_order")).toBeNull();
  expect(field("variant-size_type")).toBeNull();
  expect(field("variant-color")).toHaveAttribute("list", "variant-color-suggestions");
  expect(field("variant-size-suggestions").querySelector("option")).toHaveValue("M");
  change("variant-color", "Custom Teal"); change("variant-size", "One size");
  change("variant-sku", "OWNER-CUSTOM"); change("variant-stock_quantity", "3");
  expect(field("variant-stock_quantity")).toHaveAttribute("step", "1");
  expect(field("variant-stock_quantity")).toHaveAttribute("min", "0");
  expect(editor.getByText(/Selling Price: \$35\.00/)).toBeInTheDocument();
  fireEvent.click(editor.getByRole("button", { name: langData.EN.addVariant }));
  await waitFor(() => expect(axios.post).toHaveBeenCalledWith("/products/49/variants", expect.objectContaining({
    variant_sku: "OWNER-CUSTOM", color: "Custom Teal", size: "One size", size_type: null,
    selling_price: null, original_price: null, purchase_cost: null, stock_quantity: 3,
    low_stock_threshold: 3, sort_order: 0,
  })));
});

it.each(["42", "XL"])("creates free-text size %s with hidden sizing/order fields and default threshold 3", async size => {
  await setup();
  const editor = variantEditor();
  expect(field("variant-size_type")).toBeNull();
  expect(field("variant-sort_order")).toBeNull();
  expect(field("variant-low_stock_threshold")).toHaveValue(3);
  change("variant-color", "Custom Teal"); change("variant-size", size);
  fireEvent.click(editor.getByRole("button", { name: langData.EN.addVariant }));
  await waitFor(() => expect(axios.post).toHaveBeenCalledWith("/products/49/variants", expect.objectContaining({
    color: "Custom Teal", size, size_type: null, low_stock_threshold: 3, sort_order: 0,
  })));
});

it("creates a variant without a size or sizing type using null payload values", async () => {
  await setup();
  const editor = variantEditor();
  change("variant-color", "Red");
  expect(field("variant-size")).toHaveValue("");
  expect(field("variant-size_type")).toBeNull();
  fireEvent.click(editor.getByRole("button", { name: langData.EN.addVariant }));
  await waitFor(() => expect(axios.post).toHaveBeenCalledWith("/products/49/variants", expect.objectContaining({
    color: "Red", size: null, size_type: null,
  })));
});

it.each(["Shoes", "Clothes"])("does not infer a sizing type from the %s category or a numeric size", async categoryName => {
  product.category = { id: 1, name: categoryName };
  await setup();
  const editor = variantEditor();
  expect(field("variant-size_type")).toBeNull();
  change("variant-color", "Red"); change("variant-size", "42");
  expect(field("variant-size_type")).toBeNull();
  fireEvent.click(editor.getByRole("button", { name: langData.EN.addVariant }));
  await waitFor(() => expect(axios.post).toHaveBeenCalledWith("/products/49/variants", expect.objectContaining({
    size: "42", size_type: null,
  })));
});

it.each(["Shoe", "Clothing", "clothing", "shoes", "EU", "ខ្សែក្រវ៉ាត់", null])("preserves hidden saved sizing type %s when editing only color and size", async sizeType => {
  product.variants[0].size_type = sizeType;
  await setup();
  const editor = variantEditor(true);
  expect(field("variant-size_type")).toBeNull();
  expect(editor.queryByText(langData.EN.productEditor.sizingType)).not.toBeInTheDocument();
  change("variant-color", "Blue Grey"); change("variant-size", "Custom size");
  fireEvent.click(editor.getByRole("button", { name: langData.EN.updateVariant }));
  await waitFor(() => expect(axios.put).toHaveBeenCalledWith("/products/49/variants/11", expect.objectContaining({
    color: "Blue Grey", size: "Custom size", size_type: sizeType,
  })));
});

it.each([7, 0, null])("preserves saved threshold %s on unrelated edits without applying the new-variant default", async threshold => {
  Object.assign(product.variants[0], { low_stock_threshold: threshold, size_type: "Legacy sizing", sort_order: 42 });
  const original = structuredClone(product.variants[0]);
  Object.freeze(product.variants[0]);
  await setup();
  const editor = variantEditor(true);
  expect(field("variant-low_stock_threshold")).toHaveValue(threshold);
  expect(field("variant-low_stock_threshold")).toBeEnabled();
  expect(field("variant-low_stock_threshold")).not.toHaveAttribute("readonly");
  expect(field("variant-size_type")).toBeNull();
  expect(field("variant-sort_order")).toBeNull();
  change("variant-color", "Blue Grey");
  expect(axios.put).not.toHaveBeenCalled();
  fireEvent.click(editor.getByRole("button", { name: langData.EN.updateVariant }));
  await waitFor(() => expect(axios.put).toHaveBeenCalledWith("/products/49/variants/11", expect.objectContaining({
    color: "Blue Grey", size: "M", low_stock_threshold: threshold, size_type: "Legacy sizing", sort_order: 42,
  })));
  expect(axios.put.mock.calls[0][1]).not.toHaveProperty("stock_quantity");
  expect(product.variants[0]).toEqual(original);
});

it.each([3, null])("allows explicitly changing saved threshold %s to 5 through the existing update request", async threshold => {
  product.variants[0].low_stock_threshold = threshold;
  await setup();
  const editor = variantEditor(true);
  expect(field("variant-low_stock_threshold")).toHaveValue(threshold);
  change("variant-low_stock_threshold", "5");
  expect(field("variant-low_stock_threshold")).toHaveValue(5);
  expect(axios.put).not.toHaveBeenCalled();
  fireEvent.click(editor.getByRole("button", { name: langData.EN.updateVariant }));
  await waitFor(() => expect(axios.put).toHaveBeenCalledExactlyOnceWith("/products/49/variants/11", {
    variant_sku: "CUSTOM-BLUE-M", color: "Blue", size: "M", size_type: "Clothing",
    selling_price: 30, original_price: 40, purchase_cost: 10,
    low_stock_threshold: 5, sort_order: 0, is_active: true,
  }));
  expect(axios.post).not.toHaveBeenCalled();
});

it("resets only new manual variant defaults after editing a historical variant", async () => {
  Object.assign(product.variants[0], { low_stock_threshold: 7, size_type: "EU", sort_order: 17 });
  await setup();
  const editor = variantEditor(true);
  expect(field("variant-low_stock_threshold")).toHaveValue(7);
  fireEvent.click(editor.getByRole("button", { name: langData.EN.cancel }));
  const addEditor = variantEditor();
  expect(field("variant-low_stock_threshold")).toHaveValue(3);
  change("variant-color", "Red");
  fireEvent.click(addEditor.getByRole("button", { name: langData.EN.addVariant }));
  await waitFor(() => expect(axios.post).toHaveBeenCalledWith("/products/49/variants", expect.objectContaining({
    color: "Red", low_stock_threshold: 3, size_type: null, sort_order: 0,
  })));
  expect(product.variants[0]).toMatchObject({ low_stock_threshold: 7, size_type: "EU", sort_order: 17 });
  expect(axios.put).not.toHaveBeenCalled();
});

it("prefills custom variant pricing from saved product values and preserves per-field inheritance", async () => {
  await setup();
  const editor = variantEditor();
  const mode = editor.getByRole("checkbox", { name: langData.EN.productEditor.useProductPricing });
  fireEvent.click(mode);
  expect(field("variant-selling_price")).toHaveValue(35);
  expect(field("variant-original_price")).toHaveValue(50);
  expect(field("variant-purchase_cost")).toHaveValue(20);
  change("variant-color", "Green"); change("variant-size", "XL");
  change("variant-selling_price", "32.50"); change("variant-original_price", "");
  fireEvent.click(editor.getByRole("button", { name: langData.EN.addVariant }));
  await waitFor(() => expect(axios.post).toHaveBeenCalledWith("/products/49/variants", expect.objectContaining({
    selling_price: 32.5, original_price: null, purchase_cost: 20,
  })));
});

it("edits existing variant values without regenerating SKU or submitting stock", async () => {
  await setup();
  const editor = variantEditor(true);
  expect(field("variant-sku")).toHaveValue("CUSTOM-BLUE-M");
  expect(field("variant-size_type")).toBeNull();
  expect(field("variant-sort_order")).toBeNull();
  expect(field("variant-low_stock_threshold")).toHaveValue(2);
  expect(field("variant-selling_price")).toHaveValue(30);
  expect(field("variant-original_price")).toHaveValue(40);
  expect(field("variant-purchase_cost")).toHaveValue(10);
  expect(field("variant-stock_quantity")).toBeDisabled();
  change("variant-color", "Blue Grey");
  expect(field("variant-sku")).toHaveValue("CUSTOM-BLUE-M");
  fireEvent.click(editor.getByRole("button", { name: langData.EN.updateVariant }));
  await waitFor(() => expect(axios.put).toHaveBeenCalledWith("/products/49/variants/11", expect.objectContaining({
    variant_sku: "CUSTOM-BLUE-M", color: "Blue Grey", size_type: "Clothing", selling_price: 30, original_price: 40, purchase_cost: 10,
  })));
  expect(axios.put.mock.calls[0][1]).not.toHaveProperty("stock_quantity");
});

it("allows explicit use of saved product pricing without making a request until Save", async () => {
  await setup();
  const editor = variantEditor(true);
  fireEvent.click(editor.getByRole("checkbox", { name: langData.EN.productEditor.useProductPricing }));
  expect(field("variant-selling_price")).toBeNull();
  expect(axios.put).not.toHaveBeenCalled();
  fireEvent.click(editor.getByRole("button", { name: langData.EN.updateVariant }));
  await waitFor(() => expect(axios.put).toHaveBeenCalledWith("/products/49/variants/11", expect.objectContaining({
    selling_price: null, original_price: null, purchase_cost: null,
  })));
});

it("warns early about existing duplicate combinations and SKUs while keeping existing save guards", async () => {
  product.variants[0].size_type = null;
  await setup();
  const editor = variantEditor();
  change("variant-color", " blue "); change("variant-size", "m");
  expect(editor.getByRole("alert")).toHaveTextContent(langData.EN.duplicateVariantCombination);
  fireEvent.click(editor.getByRole("button", { name: langData.EN.addVariant }));
  expect(axios.post).not.toHaveBeenCalled();
  change("variant-color", "Red"); change("variant-sku", "custom-blue-m");
  expect(editor.getByRole("alert")).toHaveTextContent(langData.EN.duplicateVariantSku);
  fireEvent.click(editor.getByRole("button", { name: langData.EN.addVariant }));
  expect(axios.post).not.toHaveBeenCalled();
  expect(toast.error).toHaveBeenCalledWith(langData.EN.duplicateVariantSku);
});

it.each(["BLACK", " black "])("rejects manual color %s with size 39 when Black / 39 is already saved", async color => {
  Object.assign(product.variants[0], { color: "Black", size: "39", size_type: null });
  const originalVariant = structuredClone(product.variants[0]);
  await setup();
  const editor = variantEditor();
  change("variant-color", color);
  change("variant-size", "39");

  expect(editor.getByRole("alert")).toHaveTextContent(langData.EN.duplicateVariantCombination);
  fireEvent.click(editor.getByRole("button", { name: langData.EN.addVariant }));

  expect(toast.error).toHaveBeenCalledWith(langData.EN.duplicateVariantCombination);
  expect(axios.post).not.toHaveBeenCalled();
  expect(axios.put).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
  expect(product.variants[0]).toEqual(originalVariant);
});

it.each(["EN", "KH", "CN"])("localizes price/variant labels and keeps numeric contracts in %s", async lang => {
  await setup(lang);
  const t = langData[lang];
  const editor = variantEditor(false, lang);
  expect(editor.getByRole("checkbox", { name: t.productEditor.useProductPricing })).toBeChecked();
  expect(editor.getByLabelText(`${t.variantColor} (${t.optional})`)).toHaveAttribute("name", "color");
  expect(editor.queryByRole("combobox", { name: `${t.productEditor.sizingType} (${t.optional})` })).not.toBeInTheDocument();
  expect(editor.queryByLabelText(t.sortOrder)).not.toBeInTheDocument();
  expect(editor.getByLabelText(t.lowStockThreshold)).toHaveValue(3);
  expect(editor.getByLabelText(t.lowStockThreshold)).toBeEnabled();
  expect(editor.getByLabelText(t.initialStock)).toHaveAttribute("inputmode", "numeric");
});


it.each(["EN", "KH", "CN"])("loads the dedicated URL and authoritative product context without a product save in %s", async lang => {
  product.stock = 45;
  product.category = { id: 1, name: "Custom Category" };
  await setup(lang);
  const t = langData[lang];
  expect(screen.getByRole("heading", { name: t.manageVariants })).toBeInTheDocument();
  expect(screen.getByText("Shirt")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "Shirt" })).toHaveAttribute("src", "/storage/shirt.png");
  expect(screen.getByText("OWNER-CODE")).toBeInTheDocument();
  expect(screen.getByText("Custom Category")).toBeInTheDocument();
  expect(screen.getAllByText("$35.00").length).toBeGreaterThan(0);
  expect(screen.getByText(formatVariantText(t.variantGenerator.stockSummary, { count: 1, stock: 45 }))).toBeInTheDocument();
  expect(screen.getByRole("button", { name: t.editProduct })).toBeEnabled();
  expect(screen.getByRole("button", { name: t.backToProducts })).toBeEnabled();
  expect(field("admin-product-editor-form")).toBeNull();
  expect(field("product-name")).toBeNull();
  expect(screen.queryByRole("button", { name: t.productEditor.saveChanges })).not.toBeInTheDocument();
  expect(axios.get).toHaveBeenCalledExactlyOnceWith("/admin/products/49");
  expect(axios.post).not.toHaveBeenCalled();
  expect(axios.put).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
});

it.each([
  ["backToProducts", "Product list destination"],
  ["editProduct", "Product editor destination"],
])("navigates using %s without saving or mutating product data", async (key, destination) => {
  await setup();
  fireEvent.click(screen.getByRole("button", { name: langData.EN[key] }));
  expect(await screen.findByText(destination)).toBeInTheDocument();
  expect(axios.post).not.toHaveBeenCalled();
  expect(axios.put).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
});

it("keeps variant controls unavailable while product context is loading", async () => {
  let resolve;
  axios.get.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  renderPage();
  expect(screen.getByRole("status")).toHaveTextContent(langData.EN.loadingProducts);
  expect(document.querySelector(".admin-variant-management")).toBeNull();
  expect(screen.queryByRole("button", { name: langData.EN.variantGenerator.addManually })).not.toBeInTheDocument();
  await act(async () => resolve({ data: product }));
  expect(document.querySelector(".admin-variant-management")).toBeInTheDocument();
  expect(axios.get).toHaveBeenCalledTimes(1);
});

it("handles a missing product safely and provides Back to Products", async () => {
  axios.get.mockRejectedValueOnce({ response: { status: 404 } });
  renderPage("EN", "999");
  expect(await screen.findByText(langData.EN.productNotFound)).toBeInTheDocument();
  expect(document.querySelector(".admin-variant-management")).toBeNull();
  expect(screen.queryByRole("button", { name: langData.EN.editProduct })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: langData.EN.backToProducts }));
  expect(await screen.findByText("Product list destination")).toBeInTheDocument();
  expect(axios.post).not.toHaveBeenCalled();
  expect(axios.put).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
});

it("shows a safe product-load failure without exposing raw server details or variant actions", async () => {
  axios.get.mockRejectedValueOnce({ response: { status: 500, data: { message: "Private server trace" } } });
  renderPage();
  expect(await screen.findByText(langData.EN.failedToLoadProducts)).toBeInTheDocument();
  expect(screen.queryByText("Private server trace")).not.toBeInTheDocument();
  expect(document.querySelector(".admin-variant-management")).toBeNull();
  expect(screen.getByRole("button", { name: langData.EN.backToProducts })).toBeEnabled();
  expect(axios.post).not.toHaveBeenCalled();
  expect(axios.put).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
});

it.each(["missing", "0", "-1"])("treats invalid direct product ID %s as not found without requesting product data", async id => {
  renderPage("EN", id);
  expect(screen.getByRole("status")).toHaveTextContent(langData.EN.productNotFound);
  expect(screen.getByRole("button", { name: langData.EN.backToProducts })).toBeEnabled();
  expect(document.querySelector(".admin-variant-management")).toBeNull();
  expect(axios.get).not.toHaveBeenCalled();
  expect(axios.post).not.toHaveBeenCalled();
  expect(axios.put).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
});

it("retries a failed read using the same product detail source", async () => {
  axios.get.mockRejectedValueOnce(new Error("Connection interrupted"));
  renderPage();
  expect(await screen.findByRole("alert")).toHaveTextContent(langData.EN.failedToLoadProducts);
  fireEvent.click(screen.getByRole("button", { name: langData.EN.retry }));
  await waitFor(() => expect(document.querySelector(".admin-variant-management")).toBeInTheDocument());
  expect(axios.get.mock.calls).toEqual([["/admin/products/49"], ["/admin/products/49"]]);
  expect(axios.post).not.toHaveBeenCalled();
  expect(axios.put).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
});
