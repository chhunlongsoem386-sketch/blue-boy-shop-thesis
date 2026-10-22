import { describe, expect, it } from "vitest";
import { formatVariantColorLabel, normalizeVariantColorKey, sameVariantColor, variantColorOptions } from "./variantColors";

describe("customer color identity and labels", () => {
  it.each(["BLACK", " Black ", "black"])("groups %s as black", value => {
    expect(normalizeVariantColorKey(value)).toBe("black");
    expect(sameVariantColor(value, "Black")).toBe(true);
    expect(formatVariantColorLabel(value)).toBe("Black");
  });

  it.each([
    ["NAVY BLUE", "Navy Blue"], ["navy blue", "Navy Blue"],
    ["DARK-BROWN", "Dark-Brown"], ["dark-brown", "Dark-Brown"],
    [" ខ្មៅ ", "ខ្មៅ"], [" 黑色 ", "黑色"], ["ខ្មៅ BLACK", "ខ្មៅ BLACK"],
    ["RAL 9005", "RAL 9005"], ["BLUE/黑色", "BLUE/黑色"], ["ÉCRU", "ÉCRU"],
  ])("formats %s without rewriting meaningful non-English text", (value, expected) => {
    expect(formatVariantColorLabel(value)).toBe(expected);
  });

  it.each([null, undefined, "", "  ", 42])("does not invent a label for %s", value => {
    expect(normalizeVariantColorKey(value)).toBe("");
    expect(formatVariantColorLabel(value)).toBe("");
    expect(variantColorOptions([{ color: value }])).toEqual([]);
  });

  it("preserves first appearance, raw variants, IDs, sizes, prices, and stock", () => {
    const variants = Object.freeze([
      Object.freeze({ id: 21, color: "BLACK", size: "29", stock_quantity: 3, selling_price: 35 }),
      Object.freeze({ id: 22, color: " Black ", size: "30", stock_quantity: 12, selling_price: 40 }),
      Object.freeze({ id: 23, color: "Blue", size: "39", stock_quantity: 5, selling_price: 45 }),
      Object.freeze({ id: 24, color: "black", size: "29", stock_quantity: 7, selling_price: 50 }),
    ]);
    const snapshot = JSON.stringify(variants);
    expect(variantColorOptions(variants)).toEqual([
      { key: "black", label: "Black" }, { key: "blue", label: "Blue" },
    ]);
    expect(JSON.stringify(variants)).toBe(snapshot);
  });

  it("normalizes only outer whitespace and casing for identity", () => {
    expect(sameVariantColor(" NAVY BLUE ", "navy blue")).toBe(true);
    expect(sameVariantColor("navy blue", "navy-blue")).toBe(false);
    expect(sameVariantColor("navy  blue", "navy blue")).toBe(false);
  });
});
