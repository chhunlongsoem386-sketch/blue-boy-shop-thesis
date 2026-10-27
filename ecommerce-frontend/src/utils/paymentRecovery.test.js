import { describe, expect, it } from "vitest";
import { canResumeOrderPayment, isOrderEligibleForPaymentResume } from "./paymentRecovery";

const order = { id: 173, order_type: "online", status: "pending", payment_method: "ABA" };
const payment = { order_id: 173, merchant_tran_id: "merchant-173", status: "pending", expires_at: "2026-10-28T10:00:00Z" };

describe("payment recovery eligibility", () => {
  it.each(["pending", "processing", "expired", "declined", "cancelled", "failed"])("accepts existing %s ABA attempts for pending online orders", status => {
    expect(canResumeOrderPayment(order, { ...payment, status })).toBe(true);
  });

  it.each([
    { status: "completed" },
    { status: "cancelled" },
    { order_type: "walk_in" },
    { payment_method: "KHQR" },
  ])("rejects ineligible order state %#", patch => {
    expect(isOrderEligibleForPaymentResume({ ...order, ...patch })).toBe(false);
    expect(canResumeOrderPayment({ ...order, ...patch }, payment)).toBe(false);
  });

  it.each([
    null,
    { ...payment, order_id: 174 },
    { ...payment, merchant_tran_id: "" },
    { ...payment, status: "approved" },
    { ...payment, status: "unknown" },
    { ...payment, status: "pending", expires_at: null },
    { ...payment, provider: "other" },
    { ...payment, payment_method: "KHQR" },
  ])("rejects missing, mismatched, legacy, or terminal attempts %#", candidate => {
    expect(canResumeOrderPayment(order, candidate)).toBe(false);
  });
});
