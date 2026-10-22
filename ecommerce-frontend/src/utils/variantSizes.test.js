import { describe, expect, it } from "vitest";
import { compareVariantSizes, normalizeVariantSizeKey } from "./variantSizes";

const sorted = sizes => [...sizes].sort(compareVariantSizes);

describe("compareVariantSizes", () => {
  it.each([
    [["29", "39", "30"], ["29", "30", "39"]],
    [["40", "29", "30", "39"], ["29", "30", "39", "40"]],
    [["7", "10", "8", "9"], ["7", "8", "9", "10"]],
    [["10", "8", "9"], ["8", "9", "10"]],
    [["38", "39.5", "39", "40"], ["38", "39", "39.5", "40"]],
    [["38.5", "40", "38", "39"], ["38", "38.5", "39", "40"]],
    [["38.5", "38.05", "38.25"], ["38.05", "38.25", "38.5"]],
  ])("orders numeric sizes %j numerically", (input, expected) => {
    expect(sorted(Object.freeze(input))).toEqual(expected);
  });

  it("orders common clothing sizes by their meaning", () => {
    expect(sorted(["XL", "S", "XXL", "M", "XS", "L"]))
      .toEqual(["XS", "S", "M", "L", "XL", "XXL"]);
    expect(sorted(["5XL", "4XL", "XXXL", "XXL", "XL", "L", "M", "S", "XS", "XXS", "XXXS"]))
      .toEqual(["XXXS", "XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL", "4XL", "5XL"]);
  });

  it("compares trimmed clothing labels case-insensitively without changing display text", () => {
    expect(sorted([" xl ", "s", "m", " XS ", "L"]))
      .toEqual([" XS ", "s", "m", "L", " xl "]);
  });

  it.each([["XXXS", "3XS"], ["XXS", "2XS"], ["XXL", "2XL"], ["XXXL", "3XL"]])(
    "gives %s and %s equal rank without merging or renaming either value", (left, right) => {
      expect(compareVariantSizes(left, right)).toBe(0);
      expect(sorted([right, left])).toEqual([right, left]);
      expect(sorted([left, right])).toEqual([left, right]);
    },
  );

  it("retains the exact raw numeric labels for equal numeric values", () => {
    expect(sorted([" 30 ", "030", "30.0", "29", "30"]))
      .toEqual(["29", " 30 ", "030", "30.0", "30"]);
  });

  it.each([
    [["Custom 10", "Custom 2", "Custom 1"], ["Custom 1", "Custom 2", "Custom 10"]],
    [["ទំហំ 10", "ទំហំ 2", "ទំហំ 1"], ["ទំហំ 1", "ទំហំ 2", "ទំហំ 10"]],
    [["特大 10", "特大 2", "特大 1"], ["特大 1", "特大 2", "特大 10"]],
  ])("uses natural text order for custom sizes %j", (input, expected) => {
    expect(sorted(Object.freeze(input))).toEqual(expected);
  });

  it("preserves input order for equivalent custom text keys", () => {
    expect(sorted([" CUSTOM 2 ", "custom 2", "Custom 2"]))
      .toEqual([" CUSTOM 2 ", "custom 2", "Custom 2"]);
  });

  it("uses a consistent numeric, clothing, then custom ordering for mixed sizes", () => {
    const input = Object.freeze(["Custom 10", "XL", "39.5", "Custom 2", "S", "29"]);
    expect(sorted(input)).toEqual(["29", "39.5", "S", "XL", "Custom 2", "Custom 10"]);
    for (const a of input) for (const b of input) for (const c of input) {
      if (compareVariantSizes(a, b) <= 0 && compareVariantSizes(b, c) <= 0) {
        expect(compareVariantSizes(a, c)).toBeLessThanOrEqual(0);
      }
    }
  });

  it("handles missing sizes without inventing labels or treating blanks as numeric zero", () => {
    expect(compareVariantSizes(null, undefined)).toBe(0);
    expect(compareVariantSizes("", " ")).toBe(0);
    expect(compareVariantSizes("0", null)).toBeLessThan(0);
    expect(sorted(["M", null, "29", undefined])).toEqual(["29", "M", null, undefined]);
  });
});

describe("normalizeVariantSizeKey", () => {
  it.each([[" XL ", "xl"], ["ទំហំ", "ទំហំ"], ["特大", "特大"], ["39.5", "39.5"], [0, "0"], [null, ""], [undefined, ""]])(
    "normalizes only the sorting key for %s", (input, expected) => {
      expect(normalizeVariantSizeKey(input)).toBe(expected);
    },
  );
});
