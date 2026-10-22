// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import axios from "axios";
import { toast } from "react-toastify";
import ProductVariantDrafts from "./ProductVariantDrafts";
import langData from "../lang";
import { confirmToast } from "../utils/notify";
import { formatVariantText as format } from "../utils/variantText";
import { generateVariantDrafts } from "../utils/productVariantDrafts";

vi.mock("axios", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn(), request: vi.fn() },
}));
vi.mock("../utils/notify", () => ({ confirmToast: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("../utils/productVariantDrafts", async importOriginal => {
  const actual = await importOriginal();
  return { ...actual, generateVariantDrafts: vi.fn(actual.generateVariantDrafts) };
});

const product = Object.freeze({
  id: 49, product_code: "BBS-CL-001", stock: 0,
  selling_price: 35, original_price: 50, purchase_cost: 20,
});
const payloadFields = [
  "client_key", "color", "size", "size_type", "variant_sku", "selling_price",
  "original_price", "purchase_cost", "low_stock_threshold", "stock_quantity", "is_active", "sort_order",
].sort();
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

function failure(status, errorCode, errors = {}) {
  return { response: { status, data: { error_code: errorCode, errors, message: "SQLSTATE private implementation details" } } };
}

function created(rows) {
  return {
    status: 201,
    data: { created: true, count: rows.length, variants: rows.map((row, index) => ({ ...row, id: 100 + index })) },
  };
}

function setup({ currentProduct = product, existingVariants = [], lang = "EN", reload } = {}) {
  const t = langData[lang];
  const onReloadVariants = reload ?? vi.fn().mockResolvedValue({ ...currentProduct, variants: existingVariants });
  const onBusyChange = vi.fn();
  const onAddManually = vi.fn();
  const onSubmit = vi.fn();
  const form = (nextProduct = currentProduct, nextVariants = existingVariants) => (
    <form onSubmit={event => { event.preventDefault(); onSubmit(); }}>
      <ProductVariantDrafts
        t={t} product={nextProduct} existingVariants={nextVariants}
        onReloadVariants={onReloadVariants} onBusyChange={onBusyChange} onAddManually={onAddManually}
      />
    </form>
  );
  const view = render(form());
  return {
    ...view, t, onReloadVariants, onBusyChange, onAddManually, onSubmit,
    refreshProps: refreshed => view.rerender(form(refreshed, refreshed.variants)),
  };
}

function addOptions(colors = ["Black"], sizes = [], t = langData.EN) {
  for (const [kind, values] of [["color", colors], ["size", sizes]]) {
    for (const value of values) {
      fireEvent.click(screen.getByRole("button", {
        name: t.variantGenerator[kind === "color" ? "addColor" : "addSize"],
      }));
      const input = document.getElementById(`draft-option-${kind}`);
      fireEvent.change(input, { target: { value } });
      fireEvent.keyDown(input, { key: "Enter", code: "Enter" });
    }
  }
}

function generate() {
  fireEvent.click(document.querySelector(".variant-generate"));
}

function rowAction(kind, label, t = langData.EN) {
  return screen.getByRole("button", { name: format(t.variantGenerator[kind], { variant: label }) });
}

function field(label, variant = "Black") {
  return screen.getByLabelText(`${label}: ${variant}`);
}

function keyFor(label) {
  return rowAction("editDraft", label).getAttribute("aria-controls").replace(/^editor-/, "");
}

function saveButton(count = 1, t = langData.EN) {
  return screen.getByRole("button", { name: format(t.variantGenerator.saveCount, { count }) });
}

async function save(count = 1, t = langData.EN) {
  fireEvent.click(saveButton(count, t));
  await waitFor(() => expect(axios.post).toHaveBeenCalled());
}

beforeEach(() => {
  vi.resetAllMocks();
  confirmToast.mockResolvedValue(true);
  vi.stubGlobal("fetch", vi.fn());
  vi.spyOn(window, "confirm").mockImplementation(() => { throw new Error("Use the existing custom confirmation."); });
});

afterEach(() => {
  for (const method of ["get", "put", "patch", "delete", "request"]) expect(axios[method]).not.toHaveBeenCalled();
  for (const [url] of axios.post.mock.calls) expect(url).toBe("/products/49/variants/batch");
  expect(fetch).not.toHaveBeenCalled();
  expect(window.confirm).not.toHaveBeenCalled();
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  {
    colors: ["Black"], count: 1, stock: "1", saveLabel: "Save 1 Variant",
    summary: "Using product pricing: 1 · Custom pricing: 0 · Opening stock: 1 unit",
    title: "Save 1 variant?",
    body: "1 new variant will be created. Opening stock: 1 unit. Existing variants will not be changed.",
    success: "1 variant created successfully.",
  },
  {
    colors: ["Black", "Brown"], count: 2, stock: "2", saveLabel: "Save 2 Variants",
    summary: "Using product pricing: 2 · Custom pricing: 0 · Opening stock: 2 units",
    title: "Save 2 variants?",
    body: "2 new variants will be created. Opening stock: 2 units. Existing variants will not be changed.",
    success: "2 variants created successfully.",
  },
])("uses English singular/plural wording when saving $count drafts", async ({ colors, count, stock, saveLabel, summary, title, body, success }) => {
  axios.post.mockImplementation(async (_url, { variants }) => created(variants));
  const { t, onReloadVariants, onSubmit } = setup();
  addOptions(colors);
  generate();
  fireEvent.change(field(t.variantGenerator.openingStock), { target: { value: stock } });
  expect(screen.getByText(summary)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: saveLabel }));
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith(success));
  expect(confirmToast).toHaveBeenCalledWith(body, expect.objectContaining({
    title, confirmText: t.variantGenerator.saveConfirm, cancelText: t.cancel,
  }));
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(axios.post.mock.calls[0][1].variants).toHaveLength(count);
  expect(axios.post.mock.calls[0][1].variants.every(draft => draft.size_type === null)).toBe(true);
  expect(axios.post.mock.calls[0][1].variants.every(draft => draft.low_stock_threshold === 3)).toBe(true);
  expect(onReloadVariants).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: t.variantGenerator.generated })).not.toBeInTheDocument();
  expect(screen.queryByText(format(t.variantGenerator.unsaved, { count: 0 }))).not.toBeInTheDocument();
  expect(onSubmit).not.toHaveBeenCalled();
});

it("saves six reviewed drafts in one whitelisted request, preserves keys/nulls/zero, and reloads once", async () => {
  const saved = Object.freeze({
    id: 11, color: "Gray", size: "42", size_type: "Legacy / custom sizing", variant_sku: "EXISTING-OWNER-SKU",
    stock_quantity: 9, selling_price: 12, is_active: false,
  });
  const existingVariants = Object.freeze([saved]);
  const before = JSON.stringify(existingVariants);
  let refreshed;
  const reload = vi.fn(() => Promise.resolve(refreshed));
  axios.post.mockImplementation(async (_url, { variants }) => {
    const response = created(variants);
    refreshed = { ...product, stock: 19, variants: [saved, ...response.data.variants] };
    return response;
  });
  const { t, refreshProps, onSubmit } = setup({ existingVariants, reload });
  addOptions(["Black", "Brown"], ["39", "40", "41"]);
  generate();
  expect(generateVariantDrafts).toHaveBeenCalledWith(expect.objectContaining({ sizeType: null }));
  const labels = ["Black / 39", "Black / 40", "Black / 41", "Brown / 39", "Brown / 40", "Brown / 41"];
  const stableKeys = labels.map(keyFor);
  fireEvent.click(rowAction("editDraft", labels[0]));
  for (const label of [t.productEditor.sellingPrice, t.productEditor.originalPrice, t.productEditor.costPrice, t.lowStockThreshold]) {
    fireEvent.change(field(label, labels[0]), { target: { value: "0" } });
  }
  fireEvent.change(field(t.variantSku, labels[0]), { target: { value: "OWNER-ZERO" } });
  fireEvent.change(field(t.status, labels[0]), { target: { value: "0" } });
  fireEvent.change(field(t.variantGenerator.openingStock, labels[1]), { target: { value: "23" } });
  expect(screen.getByText(format(t.variantGenerator.saveSummary, { inherited: 5, custom: 1, stock: 23 }))).toBeVisible();

  await save(6);
  expect(axios.post).toHaveBeenCalledTimes(1);
  const body = axios.post.mock.calls[0][1];
  expect(Object.keys(body)).toEqual(["variants"]);
  expect(body.variants).toHaveLength(6);
  expect(body.variants.map(row => row.client_key)).toEqual(stableKeys);
  for (const row of body.variants) expect(Object.keys(row).sort()).toEqual(payloadFields);
  expect(body.variants[0]).toMatchObject({
    color: "Black", size: "39", size_type: null, variant_sku: "OWNER-ZERO",
    selling_price: 0, original_price: 0, purchase_cost: 0, low_stock_threshold: 0,
    stock_quantity: 0, sort_order: 0, is_active: false,
  });
  for (const row of body.variants.slice(1)) {
    expect(row).toMatchObject({ size_type: null, selling_price: null, original_price: null, purchase_cost: null, low_stock_threshold: 3 });
  }
  expect(body.variants.map(row => row.sort_order)).toEqual([0, 1, 2, 3, 4, 5]);
  expect(body.variants[1].stock_quantity).toBe(23);
  expect(body.variants.some(row => row.variant_sku === saved.variant_sku)).toBe(false);
  expect(confirmToast).toHaveBeenCalledWith(
    format(t.variantGenerator.saveConfirmBody, { count: 6, stock: 23 }),
    expect.objectContaining({
      title: format(t.variantGenerator.saveConfirmTitle, { count: 6 }),
      confirmText: t.variantGenerator.saveConfirm, cancelText: t.cancel,
    }),
  );
  await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.queryByRole("table")).not.toBeInTheDocument());
  expect(screen.queryByRole("heading", { name: t.variantGenerator.generated })).not.toBeInTheDocument();
  expect(screen.queryByText(format(t.variantGenerator.unsaved, { count: 0 }))).not.toBeInTheDocument();
  expect(toast.success).toHaveBeenCalledWith(format(t.variantGenerator.createdSuccess, { count: 6 }));
  expect(JSON.stringify(existingVariants)).toBe(before);
  expect(onSubmit).not.toHaveBeenCalled();
  for (const value of ["Black", "Brown"]) {
    expect(screen.getByRole("button", { name: format(t.variantGenerator.removeColor, { value }) })).toBeVisible();
  }
  for (const value of ["39", "40", "41"]) {
    expect(screen.getByRole("button", { name: format(t.variantGenerator.removeSize, { value }) })).toBeVisible();
  }
  refreshProps(refreshed);
  generate();
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: t.variantGenerator.generated })).not.toBeInTheDocument();
  expect(screen.queryByText(format(t.variantGenerator.generationSummary, { total: 6, existing: 6, count: 0 }))).not.toBeInTheDocument();
  expect(screen.queryByText(format(t.variantGenerator.unsaved, { count: 0 }))).not.toBeInTheDocument();
  expect(axios.post).toHaveBeenCalledTimes(1);
});

it("saves an explicitly edited threshold while other new drafts retain the default and automatic order", async () => {
  axios.post.mockImplementation(async (_url, { variants }) => created(variants));
  const { t } = setup();
  addOptions(["Black", "Brown"]);
  generate();
  expect(screen.queryByLabelText(`${t.lowStockThreshold}: Black`)).not.toBeInTheDocument();
  fireEvent.click(rowAction("editDraft", "Black"));
  expect(field(t.lowStockThreshold)).toHaveValue(3);
  fireEvent.change(field(t.lowStockThreshold), { target: { value: "5" } });
  await save(2);
  expect(axios.post.mock.calls[0][1].variants.map(draft => [draft.low_stock_threshold, draft.sort_order]))
    .toEqual([[5, 0], [3, 1]]);
});

it.each([7, 0, null])("preserves a populated draft threshold %s and hidden sort order during unrelated edits", async threshold => {
  const actual = await vi.importActual("../utils/productVariantDrafts");
  generateVariantDrafts.mockImplementationOnce(options => {
    const result = actual.generateVariantDrafts(options);
    return { ...result, drafts: result.drafts.map(draft => ({ ...draft, low_stock_threshold: threshold, sort_order: 42 })) };
  });
  axios.post.mockImplementation(async (_url, { variants }) => created(variants));
  const { t } = setup();
  addOptions();
  generate();
  fireEvent.click(rowAction("editDraft", "Black"));
  expect(field(t.lowStockThreshold)).toHaveValue(threshold);
  expect(screen.queryByLabelText(`${t.sortOrder}: Black`)).not.toBeInTheDocument();
  fireEvent.change(field(t.variantSku), { target: { value: "REVIEWED-SKU" } });
  await save();
  expect(axios.post.mock.calls[0][1].variants[0]).toMatchObject({
    low_stock_threshold: threshold, sort_order: 42, variant_sku: "REVIEWED-SKU",
  });
});

it.each(["Shoe", "Clothing", "Legacy / custom sizing"])("preserves an explicitly populated draft size_type of %s through review and save", async sizeType => {
  const actual = await vi.importActual("../utils/productVariantDrafts");
  // Seed a pre-existing draft value without adding a sizing control to the generator.
  generateVariantDrafts.mockImplementationOnce(options => {
    const result = actual.generateVariantDrafts(options);
    return { ...result, drafts: result.drafts.map(draft => ({ ...draft, size_type: sizeType })) };
  });
  axios.post.mockImplementation(async (_url, { variants }) => created(variants));
  const { t } = setup();
  addOptions();
  generate();
  expect(generateVariantDrafts).toHaveBeenCalledWith(expect.objectContaining({ sizeType: null }));
  const key = keyFor("Black");
  fireEvent.click(rowAction("editDraft", "Black"));
  expect(screen.queryByLabelText(`${t.productEditor.sizingType}: Black`)).not.toBeInTheDocument();
  fireEvent.change(field(t.variantSku), { target: { value: "REVIEWED-SKU" } });
  fireEvent.change(field(t.variantGenerator.openingStock), { target: { value: "7" } });
  await save();
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(axios.post.mock.calls[0][1].variants[0]).toMatchObject({
    client_key: key, size_type: sizeType, variant_sku: "REVIEWED-SKU", stock_quantity: 7,
  });
});

it("cancels confirmation without saving, losing edits, or submitting the product form", async () => {
  confirmToast.mockResolvedValue(false);
  const { t, onReloadVariants, onSubmit } = setup();
  addOptions();
  generate();
  const key = keyFor("Black");
  fireEvent.change(field(t.variantGenerator.openingStock), { target: { value: "7" } });
  fireEvent.click(saveButton());
  await waitFor(() => expect(confirmToast).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(saveButton()).toBeEnabled());
  expect(field(t.variantGenerator.openingStock)).toHaveValue(7);
  expect(keyFor("Black")).toBe(key);
  expect(axios.post).not.toHaveBeenCalled();
  expect(onReloadVariants).not.toHaveBeenCalled();
  expect(onSubmit).not.toHaveBeenCalled();
});

it("locks the submitted draft set during confirmation and pending save and prevents duplicate clicks", async () => {
  const confirmation = deferred();
  const request = deferred();
  confirmToast.mockReturnValue(confirmation.promise);
  axios.post.mockReturnValue(request.promise);
  const { t, container, onBusyChange, onAddManually } = setup();
  addOptions(["Black"], ["39"]);
  generate();
  fireEvent.click(rowAction("editDraft", "Black / 39"));
  const button = saveButton();
  fireEvent.click(button);
  fireEvent.click(button);
  expect(confirmToast).toHaveBeenCalledTimes(1);
  expect(axios.post).not.toHaveBeenCalled();
  const manual = screen.getByRole("button", { name: t.variantGenerator.addManually });
  expect(manual).toBeVisible();
  expect(manual).toBeDisabled();
  fireEvent.click(manual);
  expect(onAddManually).not.toHaveBeenCalled();
  await act(async () => { confirmation.resolve(true); });
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: t.variantGenerator.saving })).toBeDisabled();
  for (const control of container.querySelectorAll("input, select, button")) expect(control).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: t.variantGenerator.saving }));
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(onBusyChange).toHaveBeenCalledWith(true);
  await act(async () => { request.reject(failure(500, "variant_batch_failed")); });
  await waitFor(() => expect(saveButton()).toBeEnabled());
  expect(manual).toBeEnabled();
  expect(onBusyChange).toHaveBeenLastCalledWith(false);
  expect(field(t.variantGenerator.openingStock, "Black / 39")).toHaveValue(0);
});

it("maps 422 field paths against the submitted row order after a draft was removed", async () => {
  axios.post.mockRejectedValue(failure(422, "variant_batch_invalid", {
    "variants.1.stock_quantity": ["SQLSTATE invalid stock"],
    "variants.0.selling_price": ["SQLSTATE invalid price"],
  }));
  const { t, onReloadVariants } = setup();
  addOptions(["Black", "Brown", "Blue"]);
  generate();
  const brownKey = keyFor("Brown");
  const blueKey = keyFor("Blue");
  fireEvent.click(rowAction("removeDraft", "Black"));
  fireEvent.change(field(t.variantGenerator.openingStock, "Brown"), { target: { value: "8" } });
  await save(2);
  expect(axios.post.mock.calls[0][1].variants.map(row => row.client_key)).toEqual([brownKey, blueKey]);
  await waitFor(() => expect(field(t.variantGenerator.openingStock, "Blue")).toHaveAttribute("aria-invalid", "true"));
  expect(field(t.variantGenerator.openingStock, "Blue")).toHaveAccessibleDescription(t.variantGenerator.invalidStock);
  expect(field(t.variantGenerator.openingStock, "Brown")).toHaveValue(8);
  expect(field(t.variantGenerator.openingStock, "Brown")).not.toHaveAttribute("aria-invalid", "true");
  fireEvent.click(rowAction("editDraft", "Brown"));
  expect(field(t.productEditor.sellingPrice, "Brown")).toHaveAttribute("aria-invalid", "true");
  expect(field(t.productEditor.sellingPrice, "Brown")).toHaveAccessibleDescription(t.variantGenerator.invalidPrice);
  expect(document.body).not.toHaveTextContent("SQLSTATE");
  expect(keyFor("Brown")).toBe(brownKey);
  expect(keyFor("Blue")).toBe(blueKey);
  expect(onReloadVariants).not.toHaveBeenCalled();
  expect(axios.post).toHaveBeenCalledTimes(1);
});

it("keeps a combination conflict until an explicit authoritative reload without retrying", async () => {
  axios.post.mockRejectedValue(failure(409, "variant_batch_conflict", {
    "variants.0.color": ["The combination already exists."],
  }));
  const { t, onReloadVariants } = setup();
  addOptions();
  generate();
  await save();
  await waitFor(() => expect(screen.getByText(t.variantGenerator.conflict)).toBeVisible());
  expect(rowAction("editDraft", "Black")).toBeInTheDocument();
  expect(saveButton()).toBeDisabled();
  expect(screen.getByRole("button", { name: t.variantGenerator.reload })).toBeEnabled();
  expect(onReloadVariants).not.toHaveBeenCalled();
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(document.body).not.toHaveTextContent("SQLSTATE");
});

it("keeps a conflicting SKU editable and allows a deliberate save after clearing that optional value", async () => {
  axios.post.mockRejectedValueOnce(failure(409, "variant_batch_conflict", {
    "variants.0.variant_sku": ["This SKU belongs to another variant."],
  })).mockImplementationOnce(async (_url, { variants }) => created(variants));
  const { t, onReloadVariants } = setup();
  addOptions();
  generate();
  fireEvent.click(rowAction("editDraft", "Black"));
  fireEvent.change(field(t.variantGenerator.openingStock), { target: { value: "6" } });
  await save();
  await waitFor(() => expect(field(t.variantSku)).toHaveAttribute("aria-invalid", "true"));
  expect(field(t.variantSku)).toBeEnabled();
  expect(field(t.variantSku)).toHaveValue("BBS-CL-001-BLACK");
  expect(saveButton()).toBeDisabled();
  expect(onReloadVariants).not.toHaveBeenCalled();
  fireEvent.change(field(t.variantSku), { target: { value: "" } });
  expect(saveButton()).toBeEnabled();
  fireEvent.click(saveButton());
  await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(2));
  expect(axios.post.mock.calls[1][1].variants[0]).toMatchObject({ variant_sku: null, stock_quantity: 6 });
});

it.each([
  ["product stock", { ...product, stock: 5 }, [], "stockWarning"],
  ["default variant", product, [{ id: 11, color: null, size: null, stock_quantity: 5 }], "compatibilityWarning"],
])("blocks saving when existing %s requires conversion", (_reason, currentProduct, existingVariants, copyKey) => {
  const before = JSON.stringify({ currentProduct, existingVariants });
  const { t } = setup({ currentProduct, existingVariants });
  addOptions();
  generate();
  expect(screen.getByText(t.variantGenerator[copyKey])).toBeVisible();
  expect(saveButton()).toBeDisabled();
  fireEvent.click(saveButton());
  expect(axios.post).not.toHaveBeenCalled();
  expect(confirmToast).not.toHaveBeenCalled();
  expect(JSON.stringify({ currentProduct, existingVariants })).toBe(before);
});

it.each([
  ["variant_stock_conversion_required", "stockWarning"],
  ["variant_compatibility_conversion_required", "compatibilityWarning"],
])("preserves drafts and blocks repeated saves after authoritative %s", async (errorCode, copyKey) => {
  axios.post.mockRejectedValue(failure(409, errorCode));
  const { t, onReloadVariants } = setup();
  addOptions();
  generate();
  await save();
  await waitFor(() => expect(screen.getByText(t.variantGenerator[copyKey])).toBeVisible());
  expect(saveButton()).toBeDisabled();
  expect(field(t.variantGenerator.openingStock)).toHaveValue(0);
  expect(onReloadVariants).not.toHaveBeenCalled();
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(product.stock).toBe(0);
});

it("blocks known duplicate SKUs and has no enabled save action when every draft is removed", () => {
  const { t } = setup();
  addOptions(["Light Blue", "Light-Blue"]);
  generate();
  expect(saveButton(2)).toBeDisabled();
  fireEvent.click(rowAction("editDraft", "Light-Blue"));
  fireEvent.change(field(t.variantSku, "Light-Blue"), { target: { value: "" } });
  expect(saveButton(2)).toBeEnabled();
  fireEvent.click(rowAction("removeDraft", "Light Blue"));
  fireEvent.click(rowAction("removeDraft", "Light-Blue"));
  expect(screen.queryByRole("button", { name: format(t.variantGenerator.saveCount, { count: 0 }) })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: t.variantGenerator.generated })).not.toBeInTheDocument();
  expect(screen.queryByText(format(t.variantGenerator.unsaved, { count: 0 }))).not.toBeInTheDocument();
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(axios.post).not.toHaveBeenCalled();
});

it("blocks a backend-incompatible SKU until the current draft value is corrected", () => {
  const { t } = setup();
  addOptions();
  generate();
  fireEvent.click(rowAction("editDraft", "Black"));
  fireEvent.change(field(t.variantSku), { target: { value: "X".repeat(256) } });
  expect(field(t.variantSku)).toHaveAttribute("aria-invalid", "true");
  expect(field(t.variantSku)).toHaveAccessibleDescription(t.variantGenerator.invalidSku);
  expect(saveButton()).toBeDisabled();
  fireEvent.click(saveButton());
  expect(confirmToast).not.toHaveBeenCalled();
  expect(axios.post).not.toHaveBeenCalled();
  fireEvent.change(field(t.variantSku), { target: { value: "REVIEWED-SKU" } });
  expect(saveButton()).toBeEnabled();
});

it("preserves reviewed values after a known atomic failure and never displays internal errors", async () => {
  axios.post.mockRejectedValue(failure(500, "variant_batch_failed"));
  const { t, onReloadVariants } = setup();
  addOptions();
  generate();
  fireEvent.click(rowAction("editDraft", "Black"));
  fireEvent.change(field(t.variantSku), { target: { value: "REVIEWED-SKU" } });
  fireEvent.change(field(t.variantGenerator.openingStock), { target: { value: "8" } });
  await save();
  await waitFor(() => expect(screen.getByText(t.variantGenerator.saveFailed)).toBeVisible());
  expect(field(t.variantSku)).toHaveValue("REVIEWED-SKU");
  expect(field(t.variantGenerator.openingStock)).toHaveValue(8);
  expect(saveButton()).toBeEnabled();
  expect(document.body).not.toHaveTextContent("SQLSTATE");
  expect(toast.success).not.toHaveBeenCalled();
  expect(onReloadVariants).not.toHaveBeenCalled();
  expect(axios.post).toHaveBeenCalledTimes(1);
});

it.each([
  ["connection interruption", () => Promise.reject(new Error("Network Error"))],
  ["timeout", () => Promise.reject(Object.assign(new Error("timeout"), { code: "ECONNABORTED" }))],
  ["unknown server response", () => Promise.reject(failure(502, "unrecognized_error"))],
  ["malformed 201", () => Promise.resolve({ status: 201, data: { created: true, count: 1, variants: [] } })],
  ["missing real database IDs", (_url, { variants }) => Promise.resolve({
    status: 201, data: { created: true, count: 1, variants },
  })],
  ["unexpected success status", (_url, { variants }) => Promise.resolve({ ...created(variants), status: 200 })],
])("treats %s as uncertain, preserving drafts and requiring reload before another save", async (_reason, response) => {
  axios.post.mockImplementation(response);
  const { t, onReloadVariants } = setup();
  addOptions();
  generate();
  const key = keyFor("Black");
  fireEvent.change(field(t.variantGenerator.openingStock), { target: { value: "9" } });
  await save();
  await waitFor(() => expect(screen.getByText(t.variantGenerator.uncertain)).toBeVisible());
  expect(saveButton()).toBeDisabled();
  expect(field(t.variantGenerator.openingStock)).toHaveValue(9);
  expect(keyFor("Black")).toBe(key);
  expect(screen.getByRole("button", { name: t.variantGenerator.reload })).toBeEnabled();
  fireEvent.click(saveButton());
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(onReloadVariants).not.toHaveBeenCalled();
  expect(toast.success).not.toHaveBeenCalled();
});

it.each([1, 2])("reconciles %i normalized server combinations after a lost response without submitting missing rows", async found => {
  axios.post.mockRejectedValue(new Error("Network Error"));
  const refreshed = {
    ...product, stock: 31,
    variants: [
      { id: 301, color: " black ", size: " 39 ", size_type: "Clothing", stock_quantity: 31 },
      ...(found === 2 ? [{ id: 302, color: "BLACK", size: "40", stock_quantity: 0 }] : []),
    ],
  };
  const reload = vi.fn().mockResolvedValue(refreshed);
  const { t, refreshProps } = setup({ reload });
  addOptions(["Black"], ["39", "40"]);
  generate();
  const missingKey = keyFor("Black / 40");
  fireEvent.change(field(t.variantGenerator.openingStock, "Black / 40"), { target: { value: "7" } });
  await save(2);
  fireEvent.click(await screen.findByRole("button", { name: t.variantGenerator.reload }));
  await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.queryByLabelText(`${t.variantGenerator.openingStock}: Black / 39`)).not.toBeInTheDocument());
  expect(screen.getByText(format(t.variantGenerator.reconciled, { found, remaining: 2 - found }))).toBeVisible();
  expect(screen.getByText(found === 1
    ? "1 variant was found saved. 1 variant still needs review."
    : "2 variants were found saved. 0 variants still need review.")).toBeVisible();
  refreshProps(refreshed);
  if (found === 1) {
    expect(field(t.variantGenerator.openingStock, "Black / 40")).toHaveValue(7);
    expect(keyFor("Black / 40")).toBe(missingKey);
    expect(saveButton()).toBeEnabled();
  } else {
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: t.variantGenerator.generated })).not.toBeInTheDocument();
    expect(screen.queryByText(format(t.variantGenerator.unsaved, { count: 0 }))).not.toBeInTheDocument();
  }
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(confirmToast).toHaveBeenCalledTimes(1);
});

it("keeps uncertain drafts blocked when reload fails, then allows another read without posting", async () => {
  axios.post.mockRejectedValue(new Error("lost response"));
  const reload = vi.fn().mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ ...product, variants: [] });
  const { t } = setup({ reload });
  addOptions();
  generate();
  await save();
  fireEvent.click(await screen.findByRole("button", { name: t.variantGenerator.reload }));
  await waitFor(() => expect(screen.getByText(t.variantGenerator.reloadFailed)).toBeVisible());
  expect(saveButton()).toBeDisabled();
  expect(field(t.variantGenerator.openingStock)).toHaveValue(0);
  fireEvent.click(screen.getByRole("button", { name: t.variantGenerator.reload }));
  await waitFor(() => expect(saveButton()).toBeEnabled());
  expect(reload).toHaveBeenCalledTimes(2);
  expect(axios.post).toHaveBeenCalledTimes(1);
});

it("clears confirmed saved drafts but requires refresh when the subsequent product reload fails", async () => {
  axios.post.mockImplementation(async (_url, { variants }) => created(variants));
  const reload = vi.fn().mockRejectedValue(new Error("reload offline"));
  const { t } = setup({ reload });
  addOptions();
  generate();
  await save();
  await waitFor(() => expect(screen.getByText(t.variantGenerator.refreshRequired)).toBeVisible());
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: t.variantGenerator.generated })).not.toBeInTheDocument();
  expect(screen.getByRole("button", {
    name: format(t.variantGenerator.generateCount, { count: 1 }),
  })).toBeDisabled();
  expect(screen.getByRole("button", { name: t.variantGenerator.reload })).toBeEnabled();
  expect(reload).toHaveBeenCalledTimes(1);
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(toast.success).toHaveBeenCalledWith(format(t.variantGenerator.createdSuccess, { count: 1 }));
});

it.each([[401, "unauthorized"], [403, "forbidden"]])("handles %i safely without discarding drafts or retrying", async (status, copyKey) => {
  axios.post.mockRejectedValue(failure(status, "auth_error"));
  const { t, onReloadVariants } = setup();
  addOptions();
  generate();
  await save();
  await waitFor(() => expect(screen.getByText(t.variantGenerator[copyKey])).toBeVisible());
  expect(field(t.variantGenerator.openingStock)).toHaveValue(0);
  expect(document.body).not.toHaveTextContent("SQLSTATE");
  expect(onReloadVariants).not.toHaveBeenCalled();
  expect(axios.post).toHaveBeenCalledTimes(1);
});

it.each(["EN", "KH", "CN"])("localizes save, confirmation and uncertain recovery in %s", async lang => {
  axios.post.mockRejectedValue(new Error("Network Error"));
  const { t } = setup({ lang });
  addOptions(["Black"], [], t);
  generate();
  fireEvent.change(field(t.variantGenerator.openingStock), { target: { value: "4" } });
  expect(saveButton(1, t)).toBeVisible();
  await save(1, t);
  expect(confirmToast).toHaveBeenCalledWith(
    format(t.variantGenerator.saveConfirmBody, { count: 1, stock: 4 }),
    expect.objectContaining({
      title: format(t.variantGenerator.saveConfirmTitle, { count: 1 }),
      confirmText: t.variantGenerator.saveConfirm, cancelText: t.cancel,
    }),
  );
  await waitFor(() => expect(screen.getByText(t.variantGenerator.uncertain)).toBeVisible());
  expect(screen.getByRole("button", { name: t.variantGenerator.reload })).toBeVisible();
  expect(document.body).not.toHaveTextContent(/\b(?:client_key|transaction|batch)\b/);
});
