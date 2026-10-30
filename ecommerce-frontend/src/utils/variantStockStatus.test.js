import { describe, expect, it } from "vitest";
import {
  getProductStockAlertItems,
  getProductStockQuantity,
  getProductStockStatusKey,
  getVariantStockStatusKey,
} from "./variantStockStatus";

describe("shared inventory stock status", () => {
  it("uses the existing default and supplied thresholds for variant status", () => {
    expect(getVariantStockStatusKey(0, 2)).toBe("out");
    expect(getVariantStockStatusKey(2, 2)).toBe("low");
    expect(getVariantStockStatusKey(3, 2)).toBe("in");
    expect(getVariantStockStatusKey(5, null)).toBe("low");
    expect(getVariantStockStatusKey(6, null)).toBe("in");
  });

  it("uses active variant quantities and keeps per-variant alert records", () => {
    const product = {
      id: 4,
      name: "Classic Shirt",
      stock: 100,
      variants: [
        { id: 41, stock_quantity: 9, low_stock_threshold: 5, is_active: true },
        { id: 42, stock_quantity: 2, low_stock_threshold: 2, is_active: true },
        { id: 43, stock_quantity: 0, low_stock_threshold: 5, is_active: true },
        { id: 44, stock_quantity: 0, is_active: false },
      ],
    };

    expect(getProductStockQuantity(product)).toBe(11);
    expect(getProductStockStatusKey(product)).toBe("low");
    expect(getProductStockAlertItems(product).map(({ variant, stock, status }) => ({
      variantId: variant.id,
      stock,
      status,
    }))).toEqual([
      { variantId: 42, stock: 2, status: "low" },
      { variantId: 43, stock: 0, status: "out" },
    ]);
  });

  it("respects custom variant thresholds and falls back to product stock when no variants are active", () => {
    const thresholdProduct = {
      id: 8,
      stock: 0,
      variants: [
        { id: 81, stock_quantity: 3, low_stock_threshold: 2, is_active: true },
        { id: 82, stock_quantity: 9, low_stock_threshold: 8, is_active: true },
      ],
    };
    expect(getProductStockQuantity(thresholdProduct)).toBe(12);
    expect(getProductStockStatusKey(thresholdProduct)).toBe("in");
    expect(getProductStockAlertItems(thresholdProduct)).toEqual([]);

    const inactiveVariantsOnly = {
      id: 9,
      stock: 2,
      variants: [{ id: 91, stock_quantity: 100, is_active: false }],
    };
    expect(getProductStockQuantity(inactiveVariantsOnly)).toBe(2);
    expect(getProductStockAlertItems(inactiveVariantsOnly)).toMatchObject([
      { product: inactiveVariantsOnly, variant: null, stock: 2, status: "low" },
    ]);
  });

  it("uses the product's configured threshold for product stock and variant fallback thresholds", () => {
    const productThreshold = {
      id: 12,
      stock: 8,
      low_stock_threshold: 8,
    };
    expect(getProductStockStatusKey(productThreshold)).toBe("low");
    expect(getProductStockAlertItems(productThreshold)).toMatchObject([
      { variant: null, stock: 8, status: "low" },
    ]);

    const inheritedVariantThreshold = {
      id: 13,
      stock: 3,
      low_stock_threshold: 3,
      variants: [{ id: 131, stock_quantity: 3, is_active: true }],
    };
    expect(getProductStockStatusKey(inheritedVariantThreshold)).toBe("low");
    expect(getProductStockAlertItems(inheritedVariantThreshold)).toMatchObject([
      { variant: { id: 131 }, stock: 3, status: "low" },
    ]);
  });
});
