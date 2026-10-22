// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import axios from "axios";
import ProductVariantDrafts from "./ProductVariantDrafts";
import langData from "../lang";
import { confirmToast } from "../utils/notify";
import { formatVariantText } from "../utils/variantText";

vi.mock("axios", () => ({
  default: {
    get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn(), request: vi.fn(),
  },
}));
vi.mock("../utils/notify", () => ({ confirmToast: vi.fn() }));

const baseProduct = {
  id: 49, product_code: "BBS-CL-001", stock: 0,
  selling_price: 35, original_price: 50, purchase_cost: 20,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", vi.fn());
  vi.spyOn(window, "confirm").mockImplementation(() => { throw new Error("Use the custom confirmation dialog."); });
  confirmToast.mockResolvedValue(false);
});

afterEach(() => {
  for (const request of Object.values(axios)) expect(request).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
  expect(window.confirm).not.toHaveBeenCalled();
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setup({ product = baseProduct, existingVariants = [], lang = "EN" } = {}) {
  const t = langData[lang];
  const submit = vi.fn();
  const onAddManually = vi.fn();
  const form = translations => (
    <form onSubmit={event => { event.preventDefault(); submit(); }}>
      <ProductVariantDrafts t={translations} product={product} existingVariants={existingVariants} onAddManually={onAddManually} />
    </form>
  );
  const view = render(form(t));
  return { ...view, t, submit, onAddManually, changeLanguage: nextLang => view.rerender(form(langData[nextLang])) };
}

function openOption(kind, lang = "EN") {
  fireEvent.click(screen.getByRole("button", {
    name: langData[lang].variantGenerator[kind === "color" ? "addColor" : "addSize"],
  }));
  return document.getElementById(`draft-option-${kind}`);
}

function addOption(kind, value, key = "Enter", lang = "EN") {
  const input = openOption(kind, lang);
  fireEvent.change(input, { target: { value } });
  return fireEvent.keyDown(input, { key, code: key === "Enter" ? "Enter" : "Comma" });
}

function action(name, variant, lang = "EN") {
  return screen.getByRole("button", {
    name: langData[lang].variantGenerator[name].replace("{variant}", variant),
  });
}

function draftField(label, variant) {
  return screen.getByLabelText(`${label}: ${variant}`);
}

function generate() {
  fireEvent.click(document.querySelector(".variant-generate"));
}

it.each(["EN", "KH", "CN"])("places a visible secondary manual action beside Add New Variants in %s without submitting", lang => {
  const { t, submit, onAddManually, container } = setup({ lang });
  const heading = screen.getByRole("heading", { name: t.variantGenerator.addNew, level: 3 });
  const intro = screen.getByText(t.variantGenerator.intro);
  const manual = screen.getByRole("button", { name: t.variantGenerator.addManually });
  expect(heading).toBeVisible();
  expect(heading).toHaveAttribute("id", "variant-options-heading");
  expect(heading.parentElement).toContainElement(manual);
  expect(heading.compareDocumentPosition(intro) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(intro.compareDocumentPosition(screen.getByText(t.variantColor)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(manual).toBeVisible();
  expect(manual).not.toHaveClass("btn-primary");
  expect(screen.getByText(t.variantColor)).toBeVisible();
  expect(screen.getByText(t.variantSize)).toBeVisible();
  expect(screen.getByRole("button", { name: t.variantGenerator.addColor })).toBeVisible();
  expect(screen.getByRole("button", { name: t.variantGenerator.addSize })).toBeVisible();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: t.variantGenerator.generated })).not.toBeInTheDocument();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  expect(container.querySelector(".variant-draft-review")).not.toBeInTheDocument();
  expect(container.querySelector("details, summary, .variant-drafts-advanced")).not.toBeInTheDocument();
  expect(screen.queryByText("More settings")).not.toBeInTheDocument();
  expect(screen.queryByText(t.productEditor.sizingType)).not.toBeInTheDocument();
  expect(screen.queryByLabelText(t.productEditor.sizingType)).not.toBeInTheDocument();
  expect(screen.queryByRole("textbox", { name: t.variantSku })).not.toBeInTheDocument();
  for (const button of screen.getAllByRole("button", { hidden: true })) expect(button).toHaveAttribute("type", "button");
  manual.focus();
  expect(manual).toHaveFocus();
  fireEvent.click(manual);
  expect(onAddManually).toHaveBeenCalledTimes(1);
  expect(submit).not.toHaveBeenCalled();
});

it.each(["color", "size"])("reveals and focuses the %s input only while adding and returns to chips after Enter", kind => {
  const { t, submit } = setup();
  const addLabel = t.variantGenerator[kind === "color" ? "addColor" : "addSize"];
  const removeLabel = t.variantGenerator[kind === "color" ? "removeColor" : "removeSize"];
  const label = t[kind === "color" ? "variantColor" : "variantSize"];
  const input = openOption(kind);
  expect(input).toHaveFocus();
  expect(input).toHaveAccessibleName(label);
  expect(screen.queryByRole("button", { name: addLabel })).not.toBeInTheDocument();
  fireEvent.change(input, { target: { value: "  Free text  " } });
  expect(fireEvent.keyDown(input, { key: "Enter", code: "Enter" })).toBe(false);
  expect(screen.queryByRole("textbox", { name: label })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: removeLabel.replace("{value}", "Free text") })).toBeVisible();
  expect(screen.getByRole("button", { name: addLabel })).toHaveFocus();
  expect(openOption(kind)).toHaveValue("");
  expect(submit).not.toHaveBeenCalled();
});

it("adds trimmed free-text chips with Enter and comma, prevents case duplicates, and removes both kinds", () => {
  const { t, submit } = setup();
  addOption("color", "  Black  ");
  expect(addOption("color", "BLACK", "Enter")).toBe(false);
  expect(addOption("color", "black", "Enter")).toBe(false);
  expect(addOption("color", "  Brown ", ",")).toBe(false);
  addOption("size", " One size ");
  addOption("size", " one SIZE ", "Enter");
  addOption("size", "XL", ",");
  const removeColor = value => screen.getByRole("button", {
    name: t.variantGenerator.removeColor.replace("{value}", value),
  });
  const removeSize = value => screen.getByRole("button", {
    name: t.variantGenerator.removeSize.replace("{value}", value),
  });
  expect(removeColor("Black")).toBeVisible();
  expect(removeColor("Brown")).toBeVisible();
  expect(removeSize("One size")).toBeVisible();
  expect(removeSize("XL")).toBeVisible();
  expect(screen.queryByRole("button", { name: t.variantGenerator.removeColor.replace("{value}", "BLACK") })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: t.variantGenerator.removeColor.replace("{value}", "black") })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: t.variantGenerator.removeSize.replace("{value}", "one SIZE") })).not.toBeInTheDocument();
  fireEvent.click(removeColor("Brown"));
  fireEvent.click(removeSize("XL"));
  generate();
  expect(action("editDraft", "Black / One size")).toBeVisible();
  expect(screen.getAllByRole("row")).toHaveLength(2);
  expect(submit).not.toHaveBeenCalled();
});

it.each([
  ["color", " Black, Brown, black, White, BROWN ", ["Black", "Brown", "White"]],
  ["size", " 39, 40, 41, 42, 39 ", ["39", "40", "41", "42"]],
  ["size", " S, M, L, XL, s ", ["S", "M", "L", "XL"]],
])("accepts a comma-separated %s paste as individual chips immediately", (kind, pasted, values) => {
  const { t, submit } = setup();
  const input = openOption(kind);
  fireEvent.paste(input, { clipboardData: { getData: () => pasted } });
  for (const value of values) {
    expect(screen.getByRole("button", {
      name: t.variantGenerator[kind === "color" ? "removeColor" : "removeSize"].replace("{value}", value),
    })).toBeVisible();
  }
  expect(document.querySelectorAll(".variant-option-chip")).toHaveLength(values.length);
  expect(document.getElementById(`draft-option-${kind}`)).not.toBeInTheDocument();
  expect(screen.queryByDisplayValue(pasted)).not.toBeInTheDocument();
  expect(submit).not.toHaveBeenCalled();
});

it("cancels unfinished input with Escape and accepts nonempty values on blur", () => {
  const { t, submit } = setup();
  const input = openOption("color");
  fireEvent.change(input, { target: { value: "Discard me" } });
  fireEvent.keyDown(input, { key: "Escape", code: "Escape" });
  expect(screen.queryByText("Discard me")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: t.variantGenerator.addColor })).toHaveFocus();
  const nextInput = openOption("color");
  expect(nextInput).toHaveValue("");
  fireEvent.change(nextInput, { target: { value: " Black " } });
  fireEvent.blur(nextInput);
  expect(screen.getByRole("button", {
    name: t.variantGenerator.removeColor.replace("{value}", "Black"),
  })).toBeVisible();
  expect(document.getElementById("draft-option-color")).not.toBeInTheDocument();
  expect(submit).not.toHaveBeenCalled();
});

it.each(["EN", "KH", "CN"])("keeps sizing, sort order and More settings absent while the draft threshold stays editable in %s", lang => {
  const { t, container, onAddManually, submit } = setup({ lang });
  addOption("color", "Black", "Enter", lang);
  addOption("size", "39", "Enter", lang);
  generate();
  expect(screen.getByRole("heading", { name: t.variantGenerator.generated })).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent(t.variantGenerator.unsaved.replace("{count}", "1"));
  fireEvent.click(action("editDraft", "Black / 39", lang));
  expect(draftField(t.variantSku, "Black / 39")).toBeVisible();
  expect(screen.queryByText(t.productEditor.sizingType)).not.toBeInTheDocument();
  expect(screen.queryByLabelText(`${t.productEditor.sizingType}: Black / 39`)).not.toBeInTheDocument();
  expect(screen.queryByLabelText(`${t.sortOrder}: Black / 39`)).not.toBeInTheDocument();
  expect(draftField(t.lowStockThreshold, "Black / 39")).toHaveValue(3);
  expect(draftField(t.lowStockThreshold, "Black / 39")).not.toHaveAttribute("readonly");
  expect(container.querySelector("details, summary, .variant-drafts-advanced")).not.toBeInTheDocument();
  const manual = screen.getByRole("button", { name: t.variantGenerator.addManually });
  expect(manual).toBeVisible();
  fireEvent.click(manual);
  expect(onAddManually).toHaveBeenCalledTimes(1);
  expect(submit).not.toHaveBeenCalled();
});

it.each([
  { isComposing: true },
  { keyCode: 229 },
])("preserves Chinese IME composition until a committed Enter adds the chip (%j)", composition => {
  const { t, submit } = setup({ lang: "CN" });
  const input = openOption("color", "CN");
  const removeLabel = t.variantGenerator.removeColor.replace("{value}", "红色");
  fireEvent.change(input, { target: { value: "红色" } });
  expect(fireEvent.keyDown(input, { key: "Enter", code: "Enter", ...composition })).toBe(true);
  expect(input).toHaveValue("红色");
  expect(screen.queryByRole("button", { name: removeLabel })).not.toBeInTheDocument();
  expect(fireEvent.keyDown(input, { key: "Enter", code: "Enter" })).toBe(false);
  expect(screen.queryByRole("textbox", { name: t.variantColor })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: removeLabel })).toBeVisible();
  expect(openOption("color", "CN")).toHaveValue("");
  expect(submit).not.toHaveBeenCalled();
});

it("disables generation until there are accepted options without creating draft rows", () => {
  const { t } = setup();
  expect(screen.getByRole("button", { name: t.variantGenerator.generate })).toBeDisabled();
  generate();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
});

it.each(["EN", "KH", "CN"])("updates the combination count and Generate label before and after generation in %s", lang => {
  const { t } = setup({ lang });
  const englishLabels = {
    1: ["1 variant will be created", "Generate 1 Variant"],
    2: ["2 variants will be created", "Generate 2 Variants"],
    4: ["4 variants will be created", "Generate 4 Variants"],
  };
  const expectCount = count => {
    expect(screen.getByText(formatVariantText(t.variantGenerator.createCount, { count }))).toBeVisible();
    expect(screen.getByRole("button", {
      name: formatVariantText(t.variantGenerator.generateCount, { count }),
    })).toBeEnabled();
    if (lang === "EN") {
      expect(screen.getByText(englishLabels[count][0])).toBeVisible();
      expect(screen.getByRole("button", { name: englishLabels[count][1] })).toBeEnabled();
    }
  };
  expect(screen.getByRole("button", { name: t.variantGenerator.generate })).toBeDisabled();
  addOption("color", "Black", "Enter", lang);
  expectCount(1);
  addOption("color", "Brown", "Enter", lang);
  expectCount(2);
  addOption("size", "39", "Enter", lang);
  addOption("size", "40", "Enter", lang);
  expectCount(4);
  generate();
  expectCount(4);
  expect(screen.getByRole("status")).toHaveTextContent(t.variantGenerator.unsaved.replace("{count}", 4));
  if (lang === "EN") expect(screen.getByRole("status")).toHaveTextContent("4 unsaved");
  fireEvent.click(screen.getByRole("button", {
    name: t.variantGenerator.removeSize.replace("{value}", "40"),
  }));
  expectCount(2);
  expect(screen.getByRole("status")).toHaveTextContent(t.variantGenerator.unsaved.replace("{count}", 4));
});

it.each([
  {
    colors: ["Black"], sizes: [], existingVariants: [], count: 1,
    summary: "1 combination · 0 already exist · 1 new variant generated",
    unsaved: "1 unsaved", saveLabel: "Save 1 Variant",
  },
  {
    colors: ["Black", "Brown"], sizes: [], existingVariants: [{ id: 11, color: "Black", size: null }], count: 1,
    summary: "2 combinations · 1 already exists · 1 new variant generated",
    unsaved: "1 unsaved", saveLabel: "Save 1 Variant",
  },
  {
    colors: ["Black", "Brown"], sizes: ["39", "40"],
    existingVariants: [{ id: 11, color: "Black", size: "39" }, { id: 12, color: "Black", size: "40" }], count: 2,
    summary: "4 combinations · 2 already exist · 2 new variants generated",
    unsaved: "2 unsaved", saveLabel: "Save 2 Variants",
  },
])("uses independent English counts in '$summary'", ({ colors, sizes, existingVariants, count, summary, unsaved, saveLabel }) => {
  setup({ existingVariants });
  for (const color of colors) addOption("color", color);
  for (const size of sizes) addOption("size", size);
  generate();
  expect(screen.getByText(summary)).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent(unsaved);
  expect(screen.getByRole("button", { name: saveLabel })).toBeVisible();
  expect(screen.getAllByRole("row")).toHaveLength(count + 1);
});

it.each([
  ["color", ["Black", "Brown"], ["Black", "Brown"]],
  ["size", ["39", "One size"], ["Size 39", "Size One size"]],
])("generates %s-only combinations with natural labels", (kind, values, labels) => {
  setup();
  for (const value of values) addOption(kind, value);
  generate();
  for (const label of labels) expect(action("editDraft", label)).toBeVisible();
  expect(screen.getAllByRole("row")).toHaveLength(3);
  expect(screen.getByRole("table")).not.toHaveTextContent("null");
});

it.each(["Clothing", "Legacy / custom sizing"])("skips existing normalized combinations and preserves saved sizing type %s exactly", sizeType => {
  const saved = Object.freeze({
    id: 11, color: " black ", size: " 39 ", size_type: sizeType,
    variant_sku: "OWNER-CUSTOM", stock_quantity: 7, selling_price: 12, is_active: false,
  });
  const existingVariants = Object.freeze([saved]);
  const before = JSON.stringify(existingVariants);
  const { t } = setup({ existingVariants });
  for (const color of ["Black", "Brown"]) addOption("color", color);
  for (const size of ["39", "40"]) addOption("size", size);
  generate();
  expect(screen.queryByRole("button", {
    name: t.variantGenerator.editDraft.replace("{variant}", "Black / 39"),
  })).not.toBeInTheDocument();
  for (const label of ["Black / 40", "Brown / 39", "Brown / 40"]) {
    expect(action("editDraft", label)).toBeVisible();
  }
  expect(screen.getAllByRole("row")).toHaveLength(4);
  fireEvent.click(action("editDraft", "Brown / 39"));
  expect(screen.queryByLabelText(`${t.productEditor.sizingType}: Brown / 39`)).not.toBeInTheDocument();
  expect(JSON.stringify(existingVariants)).toBe(before);
  expect(saved.size_type).toBe(sizeType);
});

it("hides the entire generated section when every selected combination already exists", () => {
  const existingVariants = Object.freeze([
    Object.freeze({ id: 11, color: " black ", size: " 39 ", size_type: "Legacy" }),
  ]);
  const { t, container } = setup({ existingVariants });
  addOption("color", "Black");
  addOption("size", "39");
  generate();
  expect(screen.queryByRole("heading", { name: t.variantGenerator.generated })).not.toBeInTheDocument();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(container.querySelector(".variant-draft-review")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: t.variantGenerator.addManually })).toBeVisible();
  expect(existingVariants[0].size_type).toBe("Legacy");
});

it("hides the entire generated section when its last unsaved draft is removed", () => {
  const { t, container } = setup();
  addOption("color", "Black");
  generate();
  expect(screen.getByRole("heading", { name: t.variantGenerator.generated })).toBeVisible();
  fireEvent.click(action("removeDraft", "Black"));
  expect(screen.queryByRole("heading", { name: t.variantGenerator.generated })).not.toBeInTheDocument();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(container.querySelector(".variant-draft-review")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: t.variantGenerator.addManually })).toBeVisible();
});

it("defaults to inherited prices, zero stock, active status and stable sort order, with optional edits kept local", () => {
  const { t, submit } = setup();
  addOption("color", "Black");
  addOption("size", "39");
  addOption("size", "40");
  generate();
  for (const [index, label] of ["Black / 39", "Black / 40"].entries()) {
    const stock = draftField(t.variantGenerator.openingStock, label);
    expect(stock).toHaveValue(0);
    expect(stock).toHaveAttribute("min", "0");
    expect(stock).toHaveAttribute("step", "1");
    expect(screen.queryByRole("combobox", { name: `${t.status}: ${label}` })).not.toBeInTheDocument();
    fireEvent.click(action("editDraft", label));
    expect(draftField(t.status, label)).toHaveValue("1");
    for (const price of [t.productEditor.sellingPrice, t.productEditor.originalPrice, t.productEditor.costPrice]) {
      expect(draftField(price, label)).toHaveValue(null);
    }
    expect(screen.queryByLabelText(`${t.productEditor.sizingType}: ${label}`)).not.toBeInTheDocument();
    expect(draftField(t.lowStockThreshold, label)).toHaveValue(3);
    expect(screen.queryByLabelText(`${t.sortOrder}: ${label}`)).not.toBeInTheDocument();
    expect(draftField(t.variantSku, label)).toHaveValue(`BBS-CL-001-BLACK-${39 + index}`);
  }
  const label = "Black / 39";
  fireEvent.click(action("editDraft", label));
  const sku = draftField(t.variantSku, label);
  fireEvent.change(sku, { target: { value: " my/Custom SKU " } });
  fireEvent.change(draftField(t.variantGenerator.openingStock, label), { target: { value: "4" } });
  fireEvent.change(draftField(t.status, label), { target: { value: "0" } });
  fireEvent.change(draftField(t.productEditor.sellingPrice, label), { target: { value: "0" } });
  expect(draftField(t.variantSku, label)).toHaveValue(" my/Custom SKU ");
  expect(draftField(t.productEditor.sellingPrice, label)).toHaveValue(0);
  expect(draftField(t.variantGenerator.openingStock, label)).toHaveValue(4);
  expect(draftField(t.status, label)).toHaveValue("0");
  fireEvent.change(draftField(t.productEditor.sellingPrice, label), { target: { value: "" } });
  expect(draftField(t.productEditor.sellingPrice, label)).toHaveValue(null);
  fireEvent.click(action("removeDraft", "Black / 40"));
  expect(screen.queryByLabelText(`${t.variantGenerator.openingStock}: Black / 40`)).not.toBeInTheDocument();
  expect(draftField(t.variantSku, label)).toHaveValue(" my/Custom SKU ");
  expect(submit).not.toHaveBeenCalled();
});

it.each(["EN", "KH", "CN"])("groups the generated editor into pricing, inventory and full-width SKU rows with decorative icons in %s", lang => {
  const { t, container, submit } = setup({ lang });
  const label = "Black / 39";
  addOption("color", "Black", "Enter", lang);
  addOption("size", "39", "Enter", lang);
  generate();
  const heading = screen.getByRole("heading", { name: t.variantGenerator.generated });
  expect(heading.querySelector(".bi")).toHaveAttribute("aria-hidden", "true");
  const edit = action("editDraft", label, lang);
  const card = edit.closest(".variant-draft-card");
  expect(card).toBeInTheDocument();
  const header = card.querySelector(".variant-draft-card-header");
  expect(within(header).getByText(label)).toBeVisible();
  expect(within(header).getByText("BBS-CL-001-BLACK-39")).toHaveClass("variant-draft-sku");
  expect(within(header).getByText(t.activeVariant)).toBeVisible();
  expect(edit).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("combobox", { name: `${t.status}: ${label}` })).not.toBeInTheDocument();
  expect(screen.getAllByLabelText(`${t.variantGenerator.openingStock}: ${label}`)).toHaveLength(1);
  fireEvent.click(edit);

  const editor = screen.getByRole("group", { name: t.variantGenerator.editDraft.replace("{variant}", label) });
  expect(editor.closest("tr")).toHaveClass("variant-draft-editor-row");
  const pricing = editor.querySelector(".variant-draft-pricing-grid");
  const inventory = editor.querySelector(".variant-draft-inventory-grid");
  const skuRow = editor.querySelector(".variant-full-sku");
  expect(pricing.querySelectorAll("input")).toHaveLength(3);
  expect(inventory.querySelectorAll("input, select")).toHaveLength(3);
  expect(skuRow.querySelectorAll("input")).toHaveLength(1);
  expect(pricing.compareDocumentPosition(inventory) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(inventory.compareDocumentPosition(skuRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  for (const [index, price] of [t.productEditor.sellingPrice, t.productEditor.originalPrice, t.productEditor.costPrice].entries()) {
    const control = within(pricing).getByLabelText(`${price}: ${label}`);
    expect(control).toHaveValue(null);
    expect(control).toHaveAttribute("placeholder", t.variantGenerator.inheritedPlaceholder);
    fireEvent.change(control, { target: { value: String([28, 35, 18][index]) } });
  }
  const stock = within(inventory).getByLabelText(`${t.variantGenerator.openingStock}: ${label}`);
  const threshold = within(inventory).getByLabelText(`${t.lowStockThreshold}: ${label}`);
  const status = within(inventory).getByLabelText(`${t.status}: ${label}`);
  expect(stock).toHaveValue(0);
  expect(threshold).toHaveValue(3);
  expect(status).toHaveValue("1");
  expect(screen.getAllByLabelText(`${t.variantGenerator.openingStock}: ${label}`)).toHaveLength(1);
  expect(screen.getAllByRole("combobox", { name: `${t.status}: ${label}` })).toHaveLength(1);
  fireEvent.change(stock, { target: { value: "5" } });
  fireEvent.change(threshold, { target: { value: "7" } });
  fireEvent.change(status, { target: { value: "0" } });
  fireEvent.change(within(skuRow).getByLabelText(`${t.variantSku}: ${label}`), { target: { value: "OWNER-CUSTOM-SKU" } });
  for (const fieldLabel of editor.querySelectorAll("label")) {
    expect(fieldLabel.querySelector(".bi")).toHaveAttribute("aria-hidden", "true");
  }
  for (const icon of card.querySelectorAll(".bi")) expect(icon).toHaveAttribute("aria-hidden", "true");
  expect(edit).toHaveTextContent(t.variantGenerator.closeEditor);
  expect(edit).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(edit);

  expect(screen.queryByRole("group", { name: t.variantGenerator.editDraft.replace("{variant}", label) })).not.toBeInTheDocument();
  expect(within(header).getByText(t.inactiveVariant)).toBeVisible();
  expect(within(header).getByText("OWNER-CUSTOM-SKU")).toBeVisible();
  expect(screen.queryByRole("combobox", { name: `${t.status}: ${label}` })).not.toBeInTheDocument();
  expect(draftField(t.variantGenerator.openingStock, label)).toHaveValue(5);
  expect(edit).toHaveTextContent(t.edit);
  fireEvent.click(edit);
  expect(draftField(t.productEditor.sellingPrice, label)).toHaveValue(28);
  expect(draftField(t.productEditor.originalPrice, label)).toHaveValue(35);
  expect(draftField(t.productEditor.costPrice, label)).toHaveValue(18);
  expect(draftField(t.lowStockThreshold, label)).toHaveValue(7);
  expect(draftField(t.status, label)).toHaveValue("0");
  expect(draftField(t.variantSku, label)).toHaveValue("OWNER-CUSTOM-SKU");
  fireEvent.click(action("removeDraft", label, lang));
  expect(container.querySelector(".variant-draft-card")).not.toBeInTheDocument();
  expect(submit).not.toHaveBeenCalled();
});

it("suggests normalized SKUs without changing product code or inventing suffixes for collisions", () => {
  const product = Object.freeze({ ...baseProduct, product_code: "  bbs / cl 001  " });
  const { t } = setup({ product });
  addOption("color", "Light Blue");
  addOption("color", "Light-Blue");
  generate();
  for (const label of ["Light Blue", "Light-Blue"]) {
    fireEvent.click(action("editDraft", label));
    expect(draftField(t.variantSku, label)).toHaveValue("BBS-CL-001-LIGHT-BLUE");
    expect(within(action("editDraft", label).closest("tr")).getByText(t.variantGenerator.duplicateSku)).toBeVisible();
  }
  fireEvent.change(draftField(t.variantSku, "Light-Blue"), { target: { value: "OWNER-CUSTOM" } });
  expect(screen.queryByText(t.variantGenerator.duplicateSku)).not.toBeInTheDocument();
  expect(product.product_code).toBe("  bbs / cl 001  ");
});

it("checks SKU edits against saved variants using trimmed case-insensitive comparison", () => {
  const saved = Object.freeze({ id: 11, color: "Blue", size: null, variant_sku: " OWNER-SKU " });
  const { t } = setup({ existingVariants: Object.freeze([saved]) });
  addOption("color", "Black");
  generate();
  fireEvent.click(action("editDraft", "Black"));
  fireEvent.change(draftField(t.variantSku, "Black"), { target: { value: "owner-sku" } });
  expect(draftField(t.variantSku, "Black")).toHaveAccessibleDescription(t.variantGenerator.duplicateSku);
  expect(draftField(t.variantSku, "Black")).toHaveAttribute("aria-invalid", "true");
  fireEvent.change(draftField(t.variantSku, "Black"), { target: { value: "" } });
  expect(screen.queryByText(t.variantGenerator.duplicateSku)).not.toBeInTheDocument();
  expect(saved.variant_sku).toBe(" OWNER-SKU ");
});

it("leaves an optional SKU blank when the product has no code", () => {
  const { t } = setup({ product: { ...baseProduct, product_code: "  " } });
  addOption("color", "Black");
  generate();
  fireEvent.click(action("editDraft", "Black"));
  expect(draftField(t.variantSku, "Black")).toHaveValue("");
  expect(draftField(t.variantSku, "Black")).not.toBeRequired();
  expect(screen.getByText(t.variantGenerator.noSku)).toBeVisible();
});

it("preserves reviewed drafts when options change or regeneration is cancelled, then replaces only drafts after confirmation", async () => {
  const saved = Object.freeze({ id: 11, color: "Blue", size: null, variant_sku: "SAVED", stock_quantity: 9 });
  const existingVariants = Object.freeze([saved]);
  const before = JSON.stringify(existingVariants);
  const { t, submit } = setup({ existingVariants });
  addOption("color", "Black");
  addOption("color", "Brown");
  generate();
  fireEvent.click(action("editDraft", "Black"));
  fireEvent.change(draftField(t.variantSku, "Black"), { target: { value: "REVIEWED-SKU" } });
  fireEvent.change(draftField(t.variantGenerator.openingStock, "Black"), { target: { value: "8" } });
  fireEvent.click(screen.getByRole("button", {
    name: t.variantGenerator.removeColor.replace("{value}", "Black"),
  }));
  expect(draftField(t.variantSku, "Black")).toHaveValue("REVIEWED-SKU");
  generate();
  await waitFor(() => expect(confirmToast).toHaveBeenCalledTimes(1));
  expect(confirmToast).toHaveBeenCalledWith(t.variantGenerator.regenerateWarning, expect.objectContaining({
    cancelText: t.cancel, confirmText: t.variantGenerator.regenerateConfirm,
  }));
  expect(draftField(t.variantSku, "Black")).toHaveValue("REVIEWED-SKU");
  expect(draftField(t.variantGenerator.openingStock, "Black")).toHaveValue(8);
  confirmToast.mockResolvedValueOnce(true);
  generate();
  await waitFor(() => expect(screen.queryByLabelText(`${t.variantGenerator.openingStock}: Black`)).not.toBeInTheDocument());
  expect(draftField(t.variantGenerator.openingStock, "Brown")).toHaveValue(0);
  expect(JSON.stringify(existingVariants)).toBe(before);
  expect(submit).not.toHaveBeenCalled();
});

it("rejects negative and fractional opening stock without making the parent form own draft controls", () => {
  const { t, submit, container } = setup();
  addOption("color", "Black");
  generate();
  const stock = draftField(t.variantGenerator.openingStock, "Black");
  for (const value of ["-1", "1.5"]) {
    fireEvent.change(stock, { target: { value } });
    expect(stock).toHaveValue(0);
  }
  fireEvent.change(stock, { target: { value: "3" } });
  expect(stock).toHaveValue(3);
  fireEvent.click(action("editDraft", "Black"));
  expect(fireEvent.keyDown(draftField(t.variantSku, "Black"), { key: "Enter" })).toBe(false);
  for (const input of container.querySelectorAll("input, select")) expect(input.form).toBeNull();
  for (const button of screen.getAllByRole("button")) expect(button).toHaveAttribute("type", "button");
  expect(submit).not.toHaveBeenCalled();
});

it("rejects more than 100 projected combinations before creating a draft table", () => {
  const { t } = setup();
  for (let index = 0; index < 11; index += 1) {
    addOption("color", `Color ${index}`);
    addOption("size", `${index}`);
  }
  generate();
  expect(screen.getByRole("alert")).toHaveTextContent(t.variantGenerator.tooMany);
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(confirmToast).not.toHaveBeenCalled();
});

it.each(["EN", "KH", "CN"])("localizes draft review, inherited pricing, stock and compatibility warnings in %s", lang => {
  const view = setup({ lang, product: { ...baseProduct, stock: 5, product_code: "" } });
  const { t } = view;
  expect(screen.getByText(t.variantGenerator.stockWarning)).toBeVisible();
  expect(screen.queryByText(t.variantGenerator.compatibilityWarning)).not.toBeInTheDocument();
  addOption("color", "Black", "Enter", lang);
  generate();
  expect(screen.getByRole("heading", { name: t.variantGenerator.generated })).toBeVisible();
  expect(screen.getByText(t.variantGenerator.inherited)).toBeVisible();
  expect(screen.getByText(t.variantGenerator.noSku)).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent(t.variantGenerator.unsaved.replace("{count}", "1"));
  expect(draftField(t.variantGenerator.openingStock, "Black")).toHaveValue(0);
  expect(screen.queryByRole("combobox", { name: `${t.status}: Black` })).not.toBeInTheDocument();
  expect(screen.getByText(t.activeVariant)).toBeVisible();
  fireEvent.click(action("editDraft", "Black", lang));
  expect(draftField(t.status, "Black")).toHaveDisplayValue(t.activeVariant);
  view.unmount();
  const compatibility = Object.freeze({ id: 11, color: null, size: null, stock_quantity: 5, variant_sku: "LEGACY" });
  setup({ lang, product: { ...baseProduct, stock: 5 }, existingVariants: Object.freeze([compatibility]) });
  expect(screen.getByText(t.variantGenerator.compatibilityWarning)).toBeVisible();
  expect(screen.queryByText(t.variantGenerator.stockWarning)).not.toBeInTheDocument();
  expect(compatibility).toEqual({ id: 11, color: null, size: null, stock_quantity: 5, variant_sku: "LEGACY" });
});

it("keeps unsaved option and draft edits when the interface language changes", () => {
  const { changeLanguage } = setup();
  addOption("size", "39");
  generate();
  fireEvent.click(action("editDraft", "Size 39"));
  fireEvent.change(draftField(langData.EN.variantSku, "Size 39"), { target: { value: "OWNER-39" } });
  fireEvent.change(draftField(langData.EN.variantGenerator.openingStock, "Size 39"), { target: { value: "7" } });
  for (const lang of ["KH", "CN"]) {
    changeLanguage(lang);
    const t = langData[lang];
    const label = `${t.variantSize} 39`;
    expect(screen.getByRole("heading", { name: t.variantGenerator.generated })).toBeVisible();
    expect(draftField(t.variantSku, label)).toHaveValue("OWNER-39");
    expect(draftField(t.variantGenerator.openingStock, label)).toHaveValue(7);
    expect(screen.getByRole("button", { name: t.variantGenerator.removeSize.replace("{value}", "39") })).toBeVisible();
  }
});
