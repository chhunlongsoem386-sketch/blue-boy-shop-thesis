import { describe, expect, it } from "vitest";
import { generateVariantDrafts } from "./productVariantDrafts";
import {
  buildVariantBatchPayload,
  isVariantBatchSuccess,
  isVariantProductSnapshot,
  mapVariantBatchErrors,
  reconcileVariantDrafts,
  validateVariantDrafts,
} from "./productVariantBatch";

const row = overrides => ({
  ...generateVariantDrafts({ colors: ["Black"], sizes: ["39"], productCode: "BBS" }).drafts[0],
  ...overrides,
});
const responseFor = rows => ({
  status: 201,
  data: {
    created: true,
    count: rows.length,
    variants: rows.map((draft, index) => ({ ...draft, id: index + 1 })),
  },
});

describe("buildVariantBatchPayload", () => {
  it("sends only the twelve backend fields from the current generated rows", () => {
    const draft = Object.freeze(row({
      client_key: "stable-after-removal",
      displayPrice: 25,
      combinationLabel: "Black / 39",
      error: "Do not send",
      inherited: true,
      id: "react-only",
    }));
    const payload = buildVariantBatchPayload(Object.freeze([draft]));
    expect(Object.keys(payload)).toEqual(["variants"]);
    expect(Object.keys(payload.variants[0])).toEqual([
      "client_key", "color", "size", "size_type", "variant_sku", "selling_price",
      "original_price", "purchase_cost", "low_stock_threshold", "stock_quantity", "is_active", "sort_order",
    ]);
    expect(payload.variants[0]).toEqual(row({ client_key: "stable-after-removal" }));
    expect(payload.variants[0]).not.toBe(draft);
    expect(draft.error).toBe("Do not send");
  });

  it("preserves inherited null prices instead of copying display prices", () => {
    expect(buildVariantBatchPayload([row({ displayPrice: 25 })]).variants[0]).toMatchObject({
      selling_price: null, original_price: null, purchase_cost: null,
      low_stock_threshold: 3,
    });
  });

  it("preserves explicit numeric zeros and false status", () => {
    const zeros = {
      selling_price: 0, original_price: 0, purchase_cost: 0,
      stock_quantity: 0, low_stock_threshold: 0, sort_order: 0, is_active: false,
    };
    expect(buildVariantBatchPayload([row(zeros)]).variants[0]).toMatchObject(zeros);
  });

  it("keeps submitted client keys and current edited values after earlier rows were removed", () => {
    const drafts = generateVariantDrafts({ colors: ["Black", "Blue", "Red"] }).drafts;
    const edited = [{ ...drafts[2], variant_sku: null, stock_quantity: 7, selling_price: 4.5 }];
    expect(buildVariantBatchPayload(edited).variants).toEqual(edited);
    expect(buildVariantBatchPayload().variants).toEqual([]);
  });
});

describe("validateVariantDrafts", () => {
  it("accepts generated values, nullable overrides, zero, and backend-compatible pricing order", () => {
    expect(validateVariantDrafts([row()])).toEqual({});
    expect(validateVariantDrafts([row({
      selling_price: 20, original_price: 5, purchase_cost: 0,
      stock_quantity: 0, low_stock_threshold: 0, sort_order: 0, is_active: false,
    })])).toEqual({});
  });

  it("uses trimmed Unicode character lengths and permits free-text sizing types", () => {
    expect(validateVariantDrafts([row({
      client_key: "𠮷".repeat(100), color: ` ${"𠮷".repeat(100)} `,
      size: "大".repeat(100), size_type: "A".repeat(50), variant_sku: "𠮷".repeat(255),
    })])).toEqual({});
  });

  it.each([
    ["client_key", "", "invalidField"],
    ["client_key", " ", "invalidField"],
    ["client_key", 1, "invalidField"],
    ["client_key", "a".repeat(101), "invalidField"],
    ["color", "a".repeat(101), "invalidField"],
    ["size", "a".repeat(101), "invalidField"],
    ["size_type", "a".repeat(51), "invalidField"],
    ["variant_sku", "a".repeat(256), "invalidSku"],
    ["color", ["Black"], "invalidField"],
    ["variant_sku", 123, "invalidSku"],
    ["selling_price", -1, "invalidPrice"],
    ["selling_price", "free", "invalidPrice"],
    ["selling_price", Infinity, "invalidPrice"],
    ["selling_price", NaN, "invalidPrice"],
    ["selling_price", true, "invalidPrice"],
    ["selling_price", "0x10", "invalidPrice"],
    ["original_price", -1, "invalidPrice"],
    ["purchase_cost", -1, "invalidPrice"],
    ["stock_quantity", -1, "invalidStock"],
    ["stock_quantity", 1.5, "invalidStock"],
    ["stock_quantity", "1.5", "invalidStock"],
    ["stock_quantity", Infinity, "invalidStock"],
    ["stock_quantity", Number.MAX_SAFE_INTEGER + 1, "invalidStock"],
    ["low_stock_threshold", -1, "invalidStock"],
    ["low_stock_threshold", 1.5, "invalidStock"],
    ["sort_order", -1, "invalidField"],
    ["sort_order", 1.5, "invalidField"],
    ["is_active", "yes", "invalidField"],
  ])("rejects backend-incompatible %s = %s", (field, value, expected) => {
    const draft = row({ [field]: value });
    expect(validateVariantDrafts([draft])[draft.client_key]?.[field]).toBe(expected);
  });

  it.each([true, false, 0, 1, "0", "1", null])("accepts nullable backend boolean %s", is_active => {
    expect(validateVariantDrafts([row({ is_active })])).toEqual({});
  });

  it("accepts finite numeric prices and integer strings without inventing pricing rules", () => {
    expect(validateVariantDrafts([row({
      selling_price: "2.5e1", original_price: "0", purchase_cost: ".5",
      stock_quantity: "2", low_stock_threshold: null, sort_order: "0",
    })])).toEqual({});
  });

  it("requires at least one real option and distinct stable client keys", () => {
    expect(validateVariantDrafts([row({ color: " ", size: null })])).toEqual({
      "draft-0": { color: "invalidField" },
    });
    expect(validateVariantDrafts([
      row({ client_key: "same", variant_sku: null }),
      row({ client_key: "same", color: "Brown", variant_sku: null }),
    ])).toEqual({ same: { client_key: "invalidField" } });
  });

  it("marks each repeated SKU and existing SKU case-insensitively without editing values", () => {
    const drafts = Object.freeze([
      Object.freeze(row({ client_key: "first", variant_sku: " shared " })),
      Object.freeze(row({ client_key: "second", color: "Brown", variant_sku: "SHARED" })),
      Object.freeze(row({ client_key: "third", color: "Blue", variant_sku: "existing" })),
    ]);
    expect(validateVariantDrafts(drafts, [{ color: "Red", variant_sku: " EXISTING " }])).toEqual({
      first: { variant_sku: "duplicateSku" },
      second: { variant_sku: "duplicateSku" },
      third: { variant_sku: "duplicateSku" },
    });
    expect(drafts[0].variant_sku).toBe(" shared ");
  });

  it("marks repeated and saved combinations using only normalized color and size", () => {
    const drafts = [
      row({ client_key: "first", variant_sku: null }),
      row({ client_key: "second", color: " BLACK ", size_type: "Shoe", variant_sku: null }),
      row({ client_key: "third", color: null, size: "One Size", variant_sku: null }),
    ];
    expect(validateVariantDrafts(drafts, [{ color: " ", size: " one size ", size_type: "Clothing" }]))
      .toEqual({
        first: { color: "combinationConflict" },
        second: { color: "combinationConflict" },
        third: { color: "combinationConflict" },
      });
  });
});

describe("isVariantBatchSuccess", () => {
  const submitted = [row(), row({ client_key: "draft-5", color: "Brown" })];

  it("accepts 201 with all client keys and unique real IDs, including reordered results", () => {
    const response = responseFor(submitted);
    response.data.variants.reverse();
    expect(isVariantBatchSuccess(response, submitted)).toBe(true);
  });

  it.each([
    undefined, null, {}, { status: 200 }, { status: 201 },
    { status: 201, data: null },
    { status: 201, data: "created" },
    { status: 201, data: { created: true, count: 2, variants: {} } },
  ])("safely rejects absent or malformed success shape %#", response => {
    expect(isVariantBatchSuccess(response, submitted)).toBe(false);
  });

  it.each([
    response => { response.status = 200; },
    response => { response.data.created = false; },
    response => { response.data.created = "true"; },
    response => { response.data.count = 1; },
    response => { response.data.count = "2"; },
    response => { response.data.variants.pop(); },
    response => { response.data.variants[1] = null; },
    response => { response.data.variants[1].id = 1; },
    response => { response.data.variants[1].id = "2"; },
    response => { response.data.variants[1].id = 0; },
    response => { response.data.variants[1].id = -1; },
    response => { response.data.variants[1].id = 1.5; },
    response => { response.data.variants[1].id = Number.MAX_SAFE_INTEGER + 1; },
    response => { response.data.variants[1].client_key = "other"; },
    response => { response.data.variants[1].client_key = "draft-0"; },
    response => { delete response.data.variants[1].client_key; },
  ])("rejects incomplete, duplicate, or mismatched confirmations %#", mutate => {
    const response = responseFor(submitted);
    mutate(response);
    expect(isVariantBatchSuccess(response, submitted)).toBe(false);
  });

  it("requires a nonempty valid submitted key snapshot", () => {
    expect(isVariantBatchSuccess(responseFor([]), [])).toBe(false);
    expect(isVariantBatchSuccess(responseFor(submitted))).toBe(false);
    expect(isVariantBatchSuccess(responseFor([row({ client_key: null })]), [row({ client_key: null })])).toBe(false);
    expect(isVariantBatchSuccess(responseFor([row(), row()]), [row(), row()])).toBe(false);
  });
});

describe("isVariantProductSnapshot", () => {
  const product = overrides => ({
    id: 12, stock: 3, variants: [{ id: 4, color: "Black", size: null }], ...overrides,
  });

  it("accepts the requested product with saved identifiers, nullable options, and numeric aggregate stock", () => {
    expect(isVariantProductSnapshot(product(), 12)).toBe(true);
    expect(isVariantProductSnapshot(product({ stock: "0" }), "12")).toBe(true);
    expect(isVariantProductSnapshot(product({ stock: 0, variants: [] }), 12)).toBe(true);
    expect(isVariantProductSnapshot(product({
      variants: [{ id: 4, color: null, size: null }, { id: 5, color: "", size: "XL" }],
    }), 12)).toBe(true);
  });

  it.each([
    undefined, null, [], "product", {}, { id: 12 },
    { id: 12, stock: 0 }, { id: 12, variants: [] },
  ])("rejects incomplete or non-product refresh results %#", value => {
    expect(isVariantProductSnapshot(value, 12)).toBe(false);
  });

  it.each([null, undefined, "", " ", false, true, -1, NaN, Infinity, "NaN", "Infinity", "0x10", {}, []])(
    "rejects missing or invalid authoritative stock %s",
    stock => {
      expect(isVariantProductSnapshot(product({ stock }), 12)).toBe(false);
    },
  );

  it.each([null, undefined, 0, -1, 1.5, "12", Infinity, Number.MAX_SAFE_INTEGER + 1])(
    "rejects product IDs that are not real positive safe integer IDs: %s",
    id => {
      expect(isVariantProductSnapshot(product({ id }), id)).toBe(false);
    },
  );

  it.each([13, "", null, undefined, true, "0xC", {}, []])(
    "rejects a refresh that does not match a valid requested product ID %s",
    expectedId => {
      expect(isVariantProductSnapshot(product(), expectedId)).toBe(false);
    },
  );

  it.each([
    null, undefined, {}, "variants",
    [null], [[]], [4], [{}],
    [{ id: 4, color: "Black" }],
    [{ id: 4, size: "XL" }],
    [{ id: 4, color: undefined, size: null }],
    [{ id: 4, color: null, size: 39 }],
    [{ id: 4, color: ["Black"], size: null }],
    [{ id: "4", color: "Black", size: null }],
    [{ id: 0, color: "Black", size: null }],
    [{ id: -1, color: "Black", size: null }],
    [{ id: 1.5, color: "Black", size: null }],
    [{ id: Number.MAX_SAFE_INTEGER + 1, color: "Black", size: null }],
    [{ id: 4, color: "Black", size: null }, { id: 4, color: "Brown", size: null }],
  ])("rejects incomplete or invalid variant rows before reconciliation %#", variants => {
    expect(isVariantProductSnapshot(product({ variants }), 12)).toBe(false);
  });

  it("validates without mutating refreshed data", () => {
    const refreshed = Object.freeze(product({
      variants: Object.freeze([Object.freeze({ id: 4, color: "Black", size: null })]),
    }));
    expect(isVariantProductSnapshot(refreshed, 12)).toBe(true);
    expect(refreshed.variants).toEqual([{ id: 4, color: "Black", size: null }]);
  });
});

describe("mapVariantBatchErrors", () => {
  const submitted = [
    row({ client_key: "draft-8" }),
    row({ client_key: "draft-3", color: "Brown" }),
  ];

  it("maps 422 indexed paths through the submitted snapshot and never returns server messages", () => {
    expect(mapVariantBatchErrors({
      "variants.0.stock_quantity": ["SQL details must never be displayed"],
      "variants.0.low_stock_threshold": ["Invalid"],
      "variants.1.selling_price": ["Invalid"],
      "variants.1.original_price": ["Invalid"],
      "variants.1.purchase_cost": ["Invalid"],
      "variants.1.variant_sku": ["Invalid"],
      "variants.1.sort_order": ["Invalid"],
    }, submitted)).toEqual({
      "draft-8": { stock_quantity: "invalidStock", low_stock_threshold: "invalidStock" },
      "draft-3": {
        selling_price: "invalidPrice", original_price: "invalidPrice", purchase_cost: "invalidPrice",
        variant_sku: "invalidSku", sort_order: "invalidField",
      },
    });
  });

  it("maps SKU and combination conflicts from 409 without parsing raw messages", () => {
    expect(mapVariantBatchErrors({
      "variants.0.variant_sku": ["Any text"],
      "variants.1.color": ["Any text"],
    }, submitted, 409)).toEqual({
      "draft-8": { variant_sku: "duplicateSku" },
      "draft-3": { color: "combinationConflict" },
    });
  });

  it("ignores top-level, unknown, malformed and out-of-range paths safely", () => {
    expect(mapVariantBatchErrors({
      variants: ["A safe global message belongs to the caller"],
      request: ["Unknown"],
      "variants.-1.color": ["Invalid"],
      "variants.01.color": ["Invalid"],
      "variants.999.color": ["Invalid"],
      "variants.0.unknown": ["Invalid"],
      "variants.0.__proto__": ["Invalid"],
      "variants.0": ["Invalid"],
    }, submitted)).toEqual({});
    for (const errors of [null, undefined, [], "error"]) {
      expect(mapVariantBatchErrors(errors, submitted)).toEqual({});
    }
  });

  it("handles arbitrary client keys as own properties without changing object prototypes", () => {
    const errors = mapVariantBatchErrors({ "variants.0.color": ["Invalid"] }, [row({ client_key: "__proto__" })]);
    expect(Object.keys(errors)).toEqual(["__proto__"]);
    expect(Object.getPrototypeOf(errors)).toBe(Object.prototype);
    expect(errors.__proto__).toEqual({ color: "invalidField" });
  });
});

describe("reconcileVariantDrafts", () => {
  it("removes only combinations found in authoritative data and preserves remaining edits", () => {
    const drafts = Object.freeze([
      Object.freeze(row({ client_key: "one", size_type: "Shoe" })),
      Object.freeze(row({
        client_key: "two", color: "Brown", variant_sku: "EDITED", stock_quantity: 7, selling_price: 0,
      })),
      Object.freeze(row({ client_key: "three", color: null, size: "XL" })),
    ]);
    const saved = Object.freeze([
      Object.freeze({ id: 10, color: " black ", size: " 39 ", size_type: "Clothing", variant_sku: "DIFFERENT" }),
      Object.freeze({ id: 11, color: " ", size: "xl" }),
    ]);
    const result = reconcileVariantDrafts(drafts, saved);
    expect(result).toEqual({ drafts: [drafts[1]], found: 2 });
    expect(result.drafts[0]).toBe(drafts[1]);
    expect(drafts).toHaveLength(3);
    expect(saved[0].id).toBe(10);
  });

  it("supports all, none and empty reconciliation without confusing color with size", () => {
    const drafts = [row({ color: "XL", size: null })];
    expect(reconcileVariantDrafts(drafts, [{ color: null, size: "XL" }])).toEqual({ drafts, found: 0 });
    expect(reconcileVariantDrafts(drafts, [{ color: " xl ", size: "" }])).toEqual({ drafts: [], found: 1 });
    expect(reconcileVariantDrafts()).toEqual({ drafts: [], found: 0 });
  });
});
