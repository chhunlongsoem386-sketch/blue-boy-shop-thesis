const RESUMABLE_PAYMENT_STATUSES = new Set([
  "pending",
  "processing",
  "expired",
  "declined",
  "cancelled",
  "failed",
]);

const ACTIVE_PAYMENT_STATUSES = new Set(["pending", "processing"]);

export function isOrderEligibleForPaymentResume(order) {
  return String(order?.status || "").trim().toLowerCase() === "pending"
    && String(order?.order_type || "").trim().toLowerCase() === "online"
    && String(order?.payment_method || "").trim().toUpperCase() === "ABA";
}

export function canResumeOrderPayment(order, payment) {
  if (!isOrderEligibleForPaymentResume(order) || !payment) return false;
  if (String(payment.order_id) !== String(order.id)) return false;
  if (typeof payment.merchant_tran_id !== "string" || !payment.merchant_tran_id.trim()) return false;

  const status = String(payment.status || "").trim().toLowerCase();
  if (!RESUMABLE_PAYMENT_STATUSES.has(status)) return false;
  if (ACTIVE_PAYMENT_STATUSES.has(status) && payment.expires_at == null) return false;

  if (payment.provider != null && payment.provider !== "aba_payway") return false;
  if (payment.payment_method != null && String(payment.payment_method).toUpperCase() !== "ABA") return false;

  return true;
}
