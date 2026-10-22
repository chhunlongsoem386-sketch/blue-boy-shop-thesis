import { describe, expect, it } from "vitest";
import { calculateCheckoutPreview, getRepeatCustomerOffer } from "./checkout";

describe("getRepeatCustomerOffer", () => {
  it.each([
    [0, 0],
    [1, 0],
    [2, 2],
    [3, 3],
    [4, 4],
    [5, 10],
    [6, 10],
    [100, 10],
  ])("returns purchase %s's expected fixed discount of $%s", (purchaseNumber, amount) => {
    expect(getRepeatCustomerOffer(purchaseNumber)).toBe(amount);
  });
});

describe("calculateCheckoutPreview", () => {
  it("preserves an unavailable offer as null while applying no discount", () => {
    expect(calculateCheckoutPreview(20, null, 3)).toEqual({
      repeatOfferAmount: null,
      appliedRepeatOffer: 0,
      grandTotal: 23,
    });
  });

  it("keeps a known first-purchase zero offer distinct from an unavailable offer", () => {
    expect(calculateCheckoutPreview(20, getRepeatCustomerOffer(1), 2)).toEqual({
      repeatOfferAmount: 0,
      appliedRepeatOffer: 0,
      grandTotal: 22,
    });
  });

  it.each([
    [2, 2, 101],
    [3, 3, 100],
    [4, 4, 99],
    [5, 10, 93],
  ])("subtracts the purchase %s fixed offer before adding shipping", (purchaseNumber, amount, total) => {
    expect(calculateCheckoutPreview(100, getRepeatCustomerOffer(purchaseNumber), 3)).toEqual({
      repeatOfferAmount: amount,
      appliedRepeatOffer: amount,
      grandTotal: total,
    });
  });

  it("caps the discount at the item subtotal without discounting shipping", () => {
    expect(calculateCheckoutPreview(1.25, 10, 3)).toEqual({
      repeatOfferAmount: 1.25,
      appliedRepeatOffer: 1.25,
      grandTotal: 3,
    });
  });

  it("retains free shipping when the offer covers the subtotal", () => {
    expect(calculateCheckoutPreview(10, 10, 0)).toEqual({
      repeatOfferAmount: 10,
      appliedRepeatOffer: 10,
      grandTotal: 0,
    });
  });

  it("caps an available offer to zero for an empty subtotal", () => {
    expect(calculateCheckoutPreview(0, 10, 2)).toEqual({
      repeatOfferAmount: 0,
      appliedRepeatOffer: 0,
      grandTotal: 2,
    });
  });

  it("floors the item total before adding shipping when no offer is available", () => {
    expect(calculateCheckoutPreview(-5, null, 3)).toEqual({
      repeatOfferAmount: null,
      appliedRepeatOffer: 0,
      grandTotal: 3,
    });
  });
});
