import { expect, it } from "vitest";
import langData from "../lang";
import { getAdminPaymentFailure } from "./adminPaymentFailure";

const labels = langData.EN.adminPayments;
const known = {
  status: "failed", provider: "aba_payway",
  gateway_result: { http_status: 403, error_code: "21", message: "End of API lifetime." },
};

it.each(["error_code", "payway_status"])("recognizes the exact response using safe %s", (field) => {
  const payment = { ...known, gateway_result: { http_status: 403, [field]: "21", message: "End of API lifetime." } };
  expect(getAdminPaymentFailure(payment, labels).reason).toBe(labels.apiAccessExpired);
});

it("can use the existing safe failure-code/message fallback", () => {
  expect(getAdminPaymentFailure({ ...known, gateway_result: { http_status: 403 }, failure_code: "21", failure_message: "End of API lifetime." }, labels).reason).toBe(labels.apiAccessExpired);
});

it.each([
  { ...known, provider: "another_provider" },
  { ...known, gateway_result: { ...known.gateway_result, http_status: 500 } },
  { ...known, gateway_result: { ...known.gateway_result, http_status: null } },
  { ...known, gateway_result: { ...known.gateway_result, error_code: "22" } },
  { ...known, gateway_result: { ...known.gateway_result, message: "Payment failed in PayWay." } },
  { ...known, gateway_result: {} },
])("does not infer expired API access from a partial or different response: %j", (payment) => {
  expect(getAdminPaymentFailure(payment, labels).reason).toBe(labels.gatewayError);
});

it.each(["approved", "pending", "processing", "cancelled", "expired"])("does not explain a failure for %s", (status) => {
  expect(getAdminPaymentFailure({ ...known, status }, labels)).toBeNull();
});

it("ignores raw payloads and leaves the payment data unchanged", () => {
  const payment = { status: "failed", request_payload: { secret: "PRIVATE" }, response_payload: known.gateway_result };
  const before = JSON.stringify(payment);
  const explanation = getAdminPaymentFailure(payment, labels);
  expect(explanation).toEqual({ title: labels.paymentFailed, reason: labels.gatewayError, explanation: labels.failureFallback, action: labels.gatewayErrorAction });
  expect(JSON.stringify(explanation)).not.toContain("PRIVATE");
  expect(JSON.stringify(payment)).toBe(before);
});
