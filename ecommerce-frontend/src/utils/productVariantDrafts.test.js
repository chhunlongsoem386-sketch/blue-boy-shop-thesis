import { describe, expect, it } from "vitest";
import {
  combinationKey,
  duplicateSkuKeys,
  generateVariantDrafts,
  normalizeOptionValues,
  suggestVariantSku,
} from "./productVariantDrafts";

describe("normalizeOptionValues", () => {
  it("trims and deduplicates case-insensitively while keeping the first display spelling", () => {
    expect(normalizeOptionValues(["  Midnight Blue ", "midnight blue", "BLACK", " black ", "Brown"]))
      .toEqual(["Midnight Blue", "BLACK", "Brown"]);
  });

  it("ignores empty options and keeps free-text sizes and Unicode values", () => {
    expect(normalizeOptionValues(["", "  ", null, undefined, " XL ", "xl", "29", " One size ", " ខ្មៅ ", "黑色"]))
      .toEqual(["XL", "29", "One size", "ខ្មៅ", "黑色"]);
    expect(normalizeOptionValues()).toEqual([]);
  });

  it("leaves the input options untouched", () => {
    const values = Object.freeze([" Black ", "black", " Brown "]);
    expect(normalizeOptionValues(values)).toEqual(["Black", "Brown"]);
    expect(values).toEqual([" Black ", "black", " Brown "]);
  });
});

describe("combinationKey", () => {
  it("compares trimmed case-insensitive Color and Size without Sizing Type", () => {
    expect(combinationKey({ color: " Black ", size: " XL ", size_type: "Shoe" }))
      .toBe(combinationKey({ color: "black", size: "xl", size_type: "Clothing" }));
  });

  it("treats empty options as null and distinguishes literal null text", () => {
    expect(combinationKey({ color: " ", size: "39" }))
      .toBe(combinationKey({ color: null, size: "39" }));
    expect(combinationKey({ size: "39" }))
      .not.toBe(combinationKey({ color: "null", size: "39" }));
    expect(combinationKey()).toBe("[null,null]");
  });

  it("keeps Color, Size, and separator-containing values unambiguous", () => {
    expect(combinationKey({ color: "39", size: null }))
      .not.toBe(combinationKey({ color: null, size: "39" }));
    expect(combinationKey({ color: "Black / 39", size: "XL" }))
      .not.toBe(combinationKey({ color: "Black", size: "39 / XL" }));
  });
});

describe("suggestVariantSku", () => {
  it("suggests a product code, Color, and Size SKU", () => {
    expect(suggestVariantSku(" BBS-CL-001 ", " Black ", " 39 ")).toBe("BBS-CL-001-BLACK-39");
    expect(suggestVariantSku("BBS-CL-001", "Black", null)).toBe("BBS-CL-001-BLACK");
    expect(suggestVariantSku("BBS-CL-001", null, "39")).toBe("BBS-CL-001-39");
  });

  it.each([undefined, null, "", "  ", "--- / __"])(
    "leaves SKU optional when product code %s cannot supply a suggestion",
    (productCode) => {
      expect(suggestVariantSku(productCode, "Black", "39")).toBeNull();
    },
  );

  it("normalizes spaces and unsafe separators without repeated or edge hyphens", () => {
    expect(suggestVariantSku(" --bbs / cl___001.. ", " Light   Blue / Green ", " M & L "))
      .toBe("BBS-CL-001-LIGHT-BLUE-GREEN-M-L");
  });

  it("preserves Khmer and Chinese option text", () => {
    expect(suggestVariantSku("BBS", "ខ្មៅ", "大")).toBe("BBS-ខ្មៅ-大");
  });

  it("keeps suggestions within 255 characters without splitting Unicode characters", () => {
    const suggestion = suggestVariantSku("𠮷".repeat(260), "Black", "39");
    expect(Array.from(suggestion)).toHaveLength(255);
    expect(suggestion).toBe("𠮷".repeat(255));
    expect(suggestVariantSku("A".repeat(254), "Black", "39")).toBe("A".repeat(254));
  });
});

describe("generateVariantDrafts", () => {
  it("does not generate a compatibility draft when no options are entered", () => {
    expect(generateVariantDrafts()).toEqual({ total: 0, existingCount: 0, drafts: [] });
    expect(generateVariantDrafts({ colors: [" "], sizes: ["", " "] }))
      .toEqual({ total: 0, existingCount: 0, drafts: [] });
  });

  it("generates Color-only variants with null Size and inherited defaults", () => {
    const result = generateVariantDrafts({ colors: [" Black ", "Brown"], productCode: "BBS-CL-001" });
    expect(result.total).toBe(2);
    expect(result.existingCount).toBe(0);
    expect(result.drafts[0]).toEqual({
      client_key: "draft-0",
      color: "Black",
      size: null,
      size_type: null,
      variant_sku: "BBS-CL-001-BLACK",
      selling_price: null,
      original_price: null,
      purchase_cost: null,
      stock_quantity: 0,
      is_active: true,
      low_stock_threshold: 3,
      sort_order: 0,
    });
    expect(result.drafts[1]).toMatchObject({ color: "Brown", size: null, low_stock_threshold: 3, sort_order: 1 });
  });

  it("generates Size-only variants with null Color and optional SKU", () => {
    const result = generateVariantDrafts({ sizes: [" 29 ", "30", "One size"] });
    expect(result.total).toBe(3);
    expect(result.drafts.map(draft => draft.low_stock_threshold)).toEqual([3, 3, 3]);
    expect(result.drafts.map(({ color, size, variant_sku }) => ({ color, size, variant_sku })))
      .toEqual([
        { color: null, size: "29", variant_sku: null },
        { color: null, size: "30", variant_sku: null },
        { color: null, size: "One size", variant_sku: null },
      ]);
  });

  it("generates each unique Color and Size pair in stable display order", () => {
    const options = { colors: ["Black", " black ", "Brown"], sizes: ["39", " 39 ", "40"] };
    const result = generateVariantDrafts(options);
    expect(result.total).toBe(4);
    expect(result.drafts.map(draft => draft.low_stock_threshold)).toEqual([3, 3, 3, 3]);
    expect(result.drafts.map(({ color, size, sort_order }) => [color, size, sort_order]))
      .toEqual([
        ["Black", "39", 0],
        ["Black", "40", 1],
        ["Brown", "39", 2],
        ["Brown", "40", 3],
      ]);
    expect(new Set(result.drafts.map((draft) => draft.client_key)).size).toBe(4);
    expect(generateVariantDrafts(options)).toEqual(result);
  });

  it("sorts new numeric sizes before assigning draft keys and sort orders while retaining Color order", () => {
    const colors = Object.freeze([" Brown ", "Black", " black "]);
    const sizes = Object.freeze(["39", " 29 ", "30", "29"]);
    const result = generateVariantDrafts({ colors, sizes, productCode: "BBS" });

    expect(result.total).toBe(6);
    expect(result.drafts.map(({ color, size, sort_order, client_key, variant_sku }) =>
      [color, size, sort_order, client_key, variant_sku]))
      .toEqual([
        ["Brown", "29", 0, "draft-0", "BBS-BROWN-29"],
        ["Brown", "30", 1, "draft-1", "BBS-BROWN-30"],
        ["Brown", "39", 2, "draft-2", "BBS-BROWN-39"],
        ["Black", "29", 3, "draft-3", "BBS-BLACK-29"],
        ["Black", "30", 4, "draft-4", "BBS-BLACK-30"],
        ["Black", "39", 5, "draft-5", "BBS-BLACK-39"],
      ]);
    result.drafts.forEach((draft) => expect(draft).toMatchObject({
      size_type: null,
      stock_quantity: 0,
      low_stock_threshold: 3,
      selling_price: null,
      original_price: null,
      purchase_cost: null,
      is_active: true,
    }));
    expect(colors).toEqual([" Brown ", "Black", " black "]);
    expect(sizes).toEqual(["39", " 29 ", "30", "29"]);
  });

  it.each([
    [["40", "29", "30", "39"], ["29", "30", "39", "40"]],
    [["10", "8", "9"], ["8", "9", "10"]],
    [["38.5", "40", "38", "39"], ["38", "38.5", "39", "40"]],
    [["XL", "S", "XXL", "M", "XS", "L"], ["XS", "S", "M", "L", "XL", "XXL"]],
    [["3XL", "2XS", "2XL", "XXS", "XXXL", "XXL", "s"], ["2XS", "XXS", "s", "2XL", "XXL", "3XL", "XXXL"]],
    [["Custom 10", "Custom 2", "Custom 1"], ["Custom 1", "Custom 2", "Custom 10"]],
  ])("uses semantic Size order for %j without rewriting display values", (sizes, expected) => {
    const result = generateVariantDrafts({ sizes });
    expect(result.drafts.map((draft) => draft.size)).toEqual(expected);
    expect(result.drafts.map((draft) => draft.sort_order)).toEqual(expected.map((_, index) => index));
  });

  it("sorts only missing generated pairs and leaves historical rows and custom options untouched", () => {
    const existingVariants = Object.freeze([
      Object.freeze({
        id: 70,
        color: " BLACK ",
        size: " 30 ",
        size_type: "historical sizing",
        variant_sku: "HISTORY-30",
        sort_order: 99,
        low_stock_threshold: 7,
        stock_quantity: 10,
        selling_price: "25.00",
      }),
      Object.freeze({ id: 71, color: "Brown", size: "39", sort_order: -2 }),
    ]);
    const before = JSON.stringify(existingVariants);
    const result = generateVariantDrafts({
      colors: ["Black", "Brown"],
      sizes: ["39", "29", "30"],
      existingVariants,
    });

    expect(result.total).toBe(6);
    expect(result.existingCount).toBe(2);
    expect(result.drafts.map(({ color, size, sort_order }) => [color, size, sort_order])).toEqual([
      ["Black", "29", 0],
      ["Black", "39", 1],
      ["Brown", "29", 2],
      ["Brown", "30", 3],
    ]);
    expect(JSON.stringify(existingVariants)).toBe(before);

    const customSizes = ["ទំហំធំ", "大码", "One size"];
    const customDrafts = generateVariantDrafts({ sizes: customSizes }).drafts;
    expect(customDrafts.map((draft) => draft.size)).toEqual(expect.arrayContaining(customSizes));
    expect(customDrafts).toHaveLength(customSizes.length);
  });

  it.each([
    ["Shoe", "Shoe"],
    [" Clothing ", "Clothing"],
    [null, null],
    ["", null],
    ["unsupported", null],
  ])("uses supported batch sizing type %s as %s", (sizeType, expected) => {
    const { drafts } = generateVariantDrafts({ colors: ["Black", "Brown"], sizeType });
    expect(drafts.map((draft) => draft.size_type)).toEqual([expected, expected]);
  });

  it("counts existing combinations once and generates only missing pairs regardless of sizing type", () => {
    const existingVariants = Object.freeze([
      Object.freeze({
        id: 7,
        color: " black ",
        size: "39 ",
        size_type: "Clothing",
        variant_sku: "Keep / This SKU",
        selling_price: "12.50",
        original_price: "18.00",
        purchase_cost: "5.00",
        stock_quantity: 9,
        is_active: false,
        sort_order: 4,
      }),
      Object.freeze({ id: 8, color: "BLACK", size: "39", size_type: "Shoe" }),
      Object.freeze({ id: 9, color: "Brown", size: "40" }),
    ]);
    const before = JSON.stringify(existingVariants);
    const result = generateVariantDrafts({
      colors: Object.freeze(["Black", "Brown"]),
      sizes: Object.freeze(["39", "40"]),
      existingVariants,
      sizeType: "Shoe",
      productCode: "NEW-CODE",
    });
    expect(result.total).toBe(4);
    expect(result.existingCount).toBe(2);
    expect(result.drafts.map(({ color, size, sort_order }) => [color, size, sort_order]))
      .toEqual([["Black", "40", 0], ["Brown", "39", 1]]);
    expect(JSON.stringify(existingVariants)).toBe(before);
  });

  it("matches existing one-option variants using null-aware comparison", () => {
    const existingVariants = [
      { color: "Black", size: null },
      { color: "", size: " 39 " },
      { color: null, size: null },
    ];
    expect(generateVariantDrafts({ colors: [" black "], existingVariants }))
      .toEqual({ total: 1, existingCount: 1, drafts: [] });
    expect(generateVariantDrafts({ sizes: ["39"], existingVariants }))
      .toEqual({ total: 1, existingCount: 1, drafts: [] });
    expect(generateVariantDrafts({ colors: ["Brown"], existingVariants }).drafts)
      .toHaveLength(1);
  });

  it("keeps local client keys bounded for long free-text options", () => {
    const { drafts } = generateVariantDrafts({
      colors: ["A".repeat(100)],
      sizes: ["B".repeat(100)],
    });
    expect(drafts[0].client_key.length).toBeLessThanOrEqual(100);
  });
});

describe("duplicateSkuKeys", () => {
  it("flags each colliding draft against saved and generated SKUs case-insensitively", () => {
    const drafts = [
      { client_key: "one", variant_sku: " BBS-BLACK-39 " },
      { client_key: "two", variant_sku: "BBS-BROWN-39" },
      { client_key: "three", variant_sku: " bbs-brown-39 " },
      { client_key: "four", variant_sku: "UNIQUE" },
    ];
    expect(duplicateSkuKeys(drafts, [{ variant_sku: "bbs-black-39" }]))
      .toEqual(new Set(["one", "two", "three"]));
  });

  it("ignores blank optional SKUs, including blank saved SKUs", () => {
    expect(duplicateSkuKeys([
      { client_key: "one", variant_sku: null },
      { client_key: "two", variant_sku: "" },
      { client_key: "three", variant_sku: "   " },
      { client_key: "four" },
    ], [{ variant_sku: null }, { variant_sku: " " }])).toEqual(new Set());
    expect(duplicateSkuKeys()).toEqual(new Set());
  });

  it("reports normalization collisions without inventing numeric suffixes", () => {
    const { drafts } = generateVariantDrafts({
      colors: ["Blue / Green", "Blue-Green"],
      productCode: "BBS",
    });
    expect(drafts.map((draft) => draft.variant_sku)).toEqual(["BBS-BLUE-GREEN", "BBS-BLUE-GREEN"]);
    expect(duplicateSkuKeys(drafts)).toEqual(new Set(drafts.map((draft) => draft.client_key)));
  });

  it("reevaluates manual SKU edits without changing SKUs or combination identity", () => {
    const generated = generateVariantDrafts({ colors: ["Black", "Brown"], productCode: "BBS" }).drafts;
    const edited = Object.freeze([
      Object.freeze({ ...generated[0], variant_sku: "  Custom / sku  " }),
      Object.freeze({ ...generated[1], variant_sku: "" }),
    ]);
    const saved = Object.freeze([Object.freeze({ variant_sku: "custom / SKU" })]);
    const identity = combinationKey(edited[0]);
    expect(duplicateSkuKeys(edited, saved)).toEqual(new Set([edited[0].client_key]));
    expect(edited[0].variant_sku).toBe("  Custom / sku  ");
    expect(edited[1].variant_sku).toBe("");
    expect(saved[0].variant_sku).toBe("custom / SKU");
    expect(combinationKey(edited[0])).toBe(identity);
    expect(edited[0].client_key).toBe(generated[0].client_key);
  });
});
