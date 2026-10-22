// Presentation only: consume the Admin API's sanitized fields, never raw payloads.
export function getAdminPaymentFailure(payment, labels) {
  if (!payment || !["failed", "declined"].includes(payment.status)) return null;

  const result = payment.gateway_result;
  const code = result?.error_code || result?.payway_status || payment.failure_code;
  const message = result?.message || payment.failure_message;
  const apiExpired = payment.provider === "aba_payway"
    && result?.http_status === 403
    && String(code) === "21"
    && message === "End of API lifetime.";

  if (apiExpired) {
    return {
      title: labels.setupFailed,
      reason: labels.apiAccessExpired,
      explanation: labels.apiAccessExpiredExplanation,
      action: labels.apiAccessExpiredAction,
    };
  }

  return {
    title: labels.paymentFailed,
    reason: labels.gatewayError,
    explanation: message || labels.failureFallback,
    action: labels.gatewayErrorAction,
  };
}
