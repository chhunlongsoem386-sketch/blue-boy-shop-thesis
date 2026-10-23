import { describe, expect, it } from "vitest";
import { getCartQuantity } from "./cartQuantity";

describe("getCartQuantity", () => {
  it("sums quantities across cart lines", () => {
    expect(getCartQuantity([{ quantity: 2 }, { quantity: 1 }, { quantity: 1 }, { quantity: 1 }])).toBe(5);
  });

  it("returns zero for empty or invalid cart input", () => {
    expect(getCartQuantity([])).toBe(0);
    expect(getCartQuantity(null)).toBe(0);
    expect(getCartQuantity({ quantity: 3 })).toBe(0);
  });

  it("treats missing, null, and non-numeric quantities as zero", () => {
    expect(getCartQuantity([
      {},
      { quantity: null },
      { quantity: "not a number" },
      { quantity: Symbol("invalid") },
      { quantity: 2 },
    ])).toBe(2);
  });
});
