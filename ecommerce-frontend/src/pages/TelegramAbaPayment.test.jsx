// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, fireEvent, cleanup, screen } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { StrictMode } from "react";
import axios from "axios";
import { clearTelegramSessionBinding, getTelegramSessionUser, invalidateTelegramSessionIfCurrent, primeTelegramSessionBinding } from "../utils/telegramSession";
import TelegramAbaPayment from "./TelegramAbaPayment";
import { clearTelegramCheckoutDraft, saveTelegramCheckoutDraft, TELEGRAM_CHECKOUT_DRAFT_KEY } from "../utils/telegramCheckoutDraft";
import { changeLanguage, render } from "../testUtils/telegramLanguage";
import langData from "../lang";
vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn() } }));
afterEach(() => { cleanup(); clearTelegramCheckoutDraft(); clearTelegramSessionBinding(); delete axios.defaults.headers.common.Authorization; sessionStorage.clear(); vi.useRealTimers(); vi.clearAllMocks(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear(); delete window.Telegram; });
function setup(status = "pending", options = {}) {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-09-29T10:00:00Z"));
  localStorage.setItem("token", "payment-token");
  window.Telegram = { WebApp: { platform: "ios", initData: "launch", colorScheme: "dark", onEvent: vi.fn(), offEvent: vi.fn(), ready: vi.fn() } };
  const response = { data: { payment_transaction: { merchant_tran_id: "merchant-77", order_id: 134, order: { status: "pending" }, can_retry: options.canRetry ?? true, closed_at: options.closed === false ? null : "2026-09-29T09:59:00Z", amount: "39.00", currency: "USD", status, expires_at: options.past ? "2026-09-29T09:59:00Z" : "2026-09-29T10:05:32Z" }, payment_gateway: { qr_image: "data:image/png;base64,aGVsbG8=" } } };
  Object.assign(response.data.payment_transaction, options.transaction);
  const load = vi.fn().mockResolvedValue(response);
  if (options.failure) load.mockRejectedValue(options.failure);
  const get = vi.fn(url => url === "/me" ? Promise.resolve({ data: { email: "customer@test.com", role: "customer" } }) : load());
  const expire = vi.fn(options.expire || (() => Promise.resolve({ data: { ...response.data, payment_transaction: { ...response.data.payment_transaction, status: "expired" } } })));
  const retry = vi.fn(options.retry || (() => Promise.reject(new Error("offline"))));
  const post = vi.fn(url => url.endsWith("/retry") ? retry() : url.endsWith("/expire") ? expire() : Promise.resolve({ data: { restored: true, user: { id: 28, role: "customer", email: "customer@test.com" } } }));
  const remove = vi.fn();
  axios.create.mockReturnValue({ get, post, delete: remove });
  const view = render(<MemoryRouter initialEntries={[options.entry || "/telegram-app/payment/merchant-77"]}><Routes><Route path="/telegram-app/payment/:merchantTranId" element={options.strict ? <StrictMode><TelegramAbaPayment /></StrictMode> : <TelegramAbaPayment />} /><Route path="/telegram-app/orders/:id" element={<h1>Order destination</h1>} /><Route path="/telegram-app/shop" element={<h1>Shop destination</h1>} /></Routes><NavigationKind />{options.nextRoute && <Link to={options.nextRoute}>Open another payment</Link>}</MemoryRouter>);
  return { retry, expire, load, response, get, post, remove, ...view };
}
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });
it("restores QR, authoritative amount/status and countdown without router state", async () => {
  const api = setup(); await flush();
  expect(screen.getByAltText(langData.EN.abaPaymentQrAlt)).toHaveAttribute("src", api.response.data.payment_gateway.qr_image);
  for (const text of ["merchant-77", "$39.00 USD", "USD", langData.EN.paymentSimulatorStatus_pending, "QR expires in 05:32"]) expect(screen.getByText(text)).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith("/payment-gateway/payway/merchant-77", expect.objectContaining({ headers: { Authorization: "Bearer payment-token" } }));
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session"]);
  expect(api.remove).not.toHaveBeenCalled();
  expect(localStorage.length).toBe(2);
});
it.each(["pending", "processing"])("polls %s every four seconds then stops on approved", async status => {
  const api = setup(status); await flush();
  api.load.mockResolvedValue({ data: { ...api.response.data, payment_transaction: { ...api.response.data.payment_transaction, status: "approved" } } });
  await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
  expect(api.load).toHaveBeenCalledTimes(2);
  expect(screen.getByText("Payment confirmed")).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
  expect(api.load).toHaveBeenCalledTimes(2);
});
it.each(["expired", "declined", "cancelled", "failed"])("displays terminal %s without polling or mutations", async status => {
  const api = setup(status); await flush();
  expect(screen.getByText(langData.EN[`paymentSimulatorStatus_${status}`])).toBeInTheDocument();
  if (status === "expired") expect(screen.getByText("Payment QR Expired")).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
  expect(api.load).toHaveBeenCalledTimes(1);
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session"]);
});
it("countdown zero requests authoritative expiry once", async () => {
  const api = setup(); await flush();
  await act(async () => { await vi.advanceTimersByTimeAsync(333000); });
  expect(screen.getByText("Payment QR Expired")).toBeInTheDocument();
  expect(api.expire).toHaveBeenCalledTimes(1);
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session", "/payment-gateway/payway/merchant-77/expire"]);
});
it("401 stays in Mini App", async () => {
  setup("pending", { failure: { response: { status: 401 } } }); await flush();
  expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Return to Mini App" })).toHaveAttribute("href", "/telegram-app");
});
it("cleans timers on unmount", async () => {
  const api = setup(); await flush(); api.unmount();
  await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
  expect(api.load).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});
it("missing session prevents payment request", async () => {
  const api = setup(); localStorage.clear(); await flush();
  expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
  expect(api.load).not.toHaveBeenCalled();
});

it("expired-on-load triggers exactly once under StrictMode", async () => {
  const api = setup("pending", { past: true, strict: true }); await flush();
  expect(api.expire).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Payment QR Expired")).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(12000); });
  expect(api.expire).toHaveBeenCalledTimes(1);
});
it("pauses polling while closing and accepts approved race", async () => {
  let resolve;
  const api = setup("pending", { past: true, expire: () => new Promise(done => { resolve = done; }) }); await flush();
  expect(screen.getByText("Checking payment status...")).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
  expect(screen.getByText(langData.EN.abaPaymentClosingExpired)).toBeInTheDocument();
  expect(api.load).toHaveBeenCalledTimes(1);
  await act(async () => resolve({ data: { payment_transaction: { ...api.response.data.payment_transaction, status: "approved" } } }));
  expect(screen.getByText("Payment confirmed")).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
  expect(api.load).toHaveBeenCalledTimes(1); expect(api.expire).toHaveBeenCalledTimes(1);
});
it("failure keeps pending and explicit Try Again calls only expiry", async () => {
  const api = setup("pending", { past: true, expire: () => Promise.reject(new Error("offline")) }); await flush();
  expect(screen.getByText(langData.EN.paymentSimulatorStatus_pending)).toBeInTheDocument();
  expect(screen.getByText(langData.EN.abaPaymentUnableClose)).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
  expect(api.expire).toHaveBeenCalledTimes(1);
  api.expire.mockResolvedValue({ data: { payment_transaction: { ...api.response.data.payment_transaction, status: "expired" } } });
  fireEvent.click(screen.getByRole("button", { name: langData.EN.retry })); await flush();
  expect(api.expire).toHaveBeenCalledTimes(2);
  expect(screen.getByText("Payment QR Expired")).toBeInTheDocument();
  expect(api.post.mock.calls.every(([url]) => url === "/telegram-mini-app/restore-session" || url === "/payment-gateway/payway/merchant-77/expire")).toBe(true);
});
it("expiry 401 remains inside Mini App", async () => {
  setup("pending", { past: true, expire: () => Promise.reject({ response: { status: 401 } }) }); await flush();
  expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Return to Mini App" })).toHaveAttribute("href", "/telegram-app");
});

function NavigationKind() { return <><span data-testid="navigation-kind">{useNavigationType()}</span><span data-testid="current-path">{useLocation().pathname}</span></>; }
it.each(["expired", "declined", "cancelled", "failed"])("shows eligible Pay Again for %s only after click", async status => {
  const api = setup(status); await flush();
  expect(screen.getByRole("button", { name: "Pay Again" })).toBeEnabled();
  expect(api.retry).not.toHaveBeenCalled();
});
it.each([["expired", { closed: false }], ["failed", { canRetry: false }], ["approved", {}], ["pending", {}], ["processing", {}]])("hides Pay Again for ineligible %s %j", async (status, options) => {
  setup(status, options); await flush(); expect(screen.queryByRole("button", { name: "Pay Again" })).not.toBeInTheDocument();
});
it("retry uses empty payload once and replace navigation resets old state", async () => {
  let resolve;
  const api = setup("expired", { retry: () => new Promise(done => { resolve = done; }) }); await flush();
  const button = screen.getByRole("button", { name: "Pay Again" }); fireEvent.click(button); fireEvent.click(button); await flush();
  expect(screen.getByRole("button", { name: "Creating new payment..." })).toBeDisabled();
  expect(api.retry).toHaveBeenCalledTimes(1);
  expect(api.post).toHaveBeenCalledWith("/payment-gateway/payway/merchant-77/retry", {}, { headers: { Authorization: "Bearer payment-token" } });
  const next = { ...api.response.data.payment_transaction, merchant_tran_id: "new-88", status: "pending", closed_at: null };
  api.load.mockResolvedValue({ data: { payment_transaction: next, payment_gateway: { qr_image: "new-qr.png" } } });
  await act(async () => resolve({ status: 201, data: { outcome: "retry_created", payment_transaction: next } })); await flush();
  expect(screen.getByText("new-88")).toBeInTheDocument();
  expect(screen.getByAltText(langData.EN.abaPaymentQrAlt)).toHaveAttribute("src", "new-qr.png");
  expect(screen.queryByText("Payment QR Expired")).not.toBeInTheDocument();
  expect(screen.getByTestId("navigation-kind")).toHaveTextContent("REPLACE");
});
it.each(["approved", "reconciliation_required"])("handles 409 %s without another attempt", async outcome => {
  const api = setup("expired"); await flush();
  api.retry.mockRejectedValue({ response: { status: 409, data: { outcome, payment_transaction: { ...api.response.data.payment_transaction, status: "approved" } } } });
  fireEvent.click(screen.getByRole("button", { name: "Pay Again" })); await flush();
  expect(screen.getByText(outcome === "approved" ? "Payment confirmed" : "Payment requires review.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Pay Again" })).not.toBeInTheDocument();
  expect(api.retry).toHaveBeenCalledTimes(1);
});
it.each(["qr", "network", "server"])("recovers once after %s failure without further mutations", async mode => {
  const failure = mode === "qr" ? { response: { status: 422, data: { error_code: "payway_retry_failed", message: "ABA payment could not be initialized." } } } : mode === "server" ? { response: { status: 500 } } : new Error("timeout");
  const api = setup("expired", { retry: () => Promise.reject(failure) }); await flush();
  api.load.mockResolvedValue({ data: { recoverable_payment: { order_id: 134, merchant_tran_id: "new-failed", status: "failed" } } });
  fireEvent.click(screen.getByRole("button", { name: "Pay Again" })); await flush();
  expect(screen.getByText("Latest payment status: Failed")).toBeInTheDocument();
  expect(screen.getByText("Merchant Transaction ID: new-failed")).toBeInTheDocument();
  expect(api.get.mock.calls.filter(([url]) => url === "/me/recoverable-payment")).toHaveLength(1);
  expect(api.retry).toHaveBeenCalledTimes(1);
  expect(api.post.mock.calls.every(([url]) => ["/telegram-mini-app/restore-session", "/payment-gateway/payway/merchant-77/retry"].includes(url))).toBe(true);
});
it("retry revalidation failure and retry 401 stay inside Mini App", async () => {
  setup("expired", { retry: () => Promise.reject({ response: { status: 401 } }) }); await flush();
  fireEvent.click(screen.getByRole("button", { name: "Pay Again" })); await flush();
  expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
});
it("missing token blocks retry before request", async () => {
  const api = setup("expired"); await flush(); localStorage.clear();
  fireEvent.click(screen.getByRole("button", { name: "Pay Again" })); await flush();
  expect(api.retry).not.toHaveBeenCalled();
  expect(screen.getByText("Please sign in to BBS again.")).toBeInTheDocument();
});

it.each([247, "52"])("approved direct load links to backend order %s and stays until explicit navigation", async orderId => {
  const api = setup("approved", { transaction: { order_id: orderId } }); await flush();
  expect(screen.getByText("Payment confirmed")).toBeInTheDocument();
  expect(screen.getByText(`Order #${orderId}`)).toBeInTheDocument();
  expect(screen.getByText("$39.00 USD")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: langData.EN.telegramQr.viewOrder })).toHaveAttribute("href", `/telegram-app/orders/${orderId}`);
  expect(screen.getByRole("link", { name: "Continue Shopping" })).toHaveAttribute("href", "/telegram-app/shop");
  await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
  expect(screen.getByTestId("current-path")).toHaveTextContent("/telegram-app/payment/merchant-77");
  expect(api.get.mock.calls.map(([url]) => url)).toEqual(["/payment-gateway/payway/merchant-77"]);
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session"]);
  expect(api.retry).not.toHaveBeenCalled(); expect(api.expire).not.toHaveBeenCalled(); expect(api.remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("link", { name: langData.EN.telegramQr.viewOrder })); await flush();
  expect(screen.getByRole("heading", { name: "Order destination" })).toBeInTheDocument();
  expect(screen.getByTestId("current-path")).toHaveTextContent(`/telegram-app/orders/${orderId}`);
  expect(screen.getByTestId("navigation-kind")).toHaveTextContent("PUSH");
  expect(api.post).toHaveBeenCalledTimes(1);
});

it("Continue Shopping uses SPA navigation without payment mutations", async () => {
  const api = setup("approved"); await flush();
  fireEvent.click(screen.getByRole("link", { name: "Continue Shopping" })); await flush();
  expect(screen.getByRole("heading", { name: "Shop destination" })).toBeInTheDocument();
  expect(screen.getByTestId("current-path")).toHaveTextContent("/telegram-app/shop");
  expect(screen.getByTestId("navigation-kind")).toHaveTextContent("PUSH");
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session"]);
  expect(api.remove).not.toHaveBeenCalled();
});

it("ignores unrelated router-state and nested order IDs", async () => {
  setup("approved", {
    entry: { pathname: "/telegram-app/payment/merchant-77", state: { orderId: 999, order: { id: 999 } } },
    transaction: { order_id: 247, order: { id: 999, status: "completed" } },
  }); await flush();
  expect(screen.getByRole("link", { name: langData.EN.telegramQr.viewOrder })).toHaveAttribute("href", "/telegram-app/orders/247");
});

it.each([undefined, null, 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, "", "0", "0247", " 247", "247.0", "1e2", "247/x", "https://example.com", "9007199254740992", true, {}])("omits View Order for invalid backend order ID %j without guessing", async orderId => {
  setup("approved", {
    entry: { pathname: "/telegram-app/payment/merchant-77", state: { orderId: 999 } },
    transaction: { order_id: orderId, order: { id: 999, status: "completed" } },
  }); await flush();
  expect(screen.queryByRole("link", { name: langData.EN.telegramQr.viewOrder })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Continue Shopping" })).toHaveAttribute("href", "/telegram-app/shop");
  expect(screen.getByText("Payment confirmed")).toBeInTheDocument();
});

it("pending-to-approved uses the current approved response's associated order without navigating", async () => {
  const api = setup("pending", { transaction: { order_id: 247 } }); await flush();
  expect(screen.queryByRole("link", { name: langData.EN.telegramQr.viewOrder })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Continue Shopping" })).not.toBeInTheDocument();
  api.load.mockResolvedValue({ data: { payment_transaction: { ...api.response.data.payment_transaction, order_id: 248, status: "approved" } } });
  await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
  expect(screen.getByRole("link", { name: langData.EN.telegramQr.viewOrder })).toHaveAttribute("href", "/telegram-app/orders/248");
  expect(screen.getByRole("link", { name: "Continue Shopping" })).toBeInTheDocument();
  expect(screen.getByTestId("current-path")).toHaveTextContent("/telegram-app/payment/merchant-77");
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session"]);
});

it("approved expiry-race response exposes navigation without extra expiry or retry requests", async () => {
  let resolve;
  const api = setup("pending", { past: true, expire: () => new Promise(done => { resolve = done; }) }); await flush();
  await act(async () => resolve({ data: { payment_transaction: { ...api.response.data.payment_transaction, order_id: 249, status: "approved" } } }));
  expect(screen.getByRole("link", { name: langData.EN.telegramQr.viewOrder })).toHaveAttribute("href", "/telegram-app/orders/249");
  expect(screen.getByRole("link", { name: "Continue Shopping" })).toBeInTheDocument();
  expect(screen.getByTestId("current-path")).toHaveTextContent("/telegram-app/payment/merchant-77");
  await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
  expect(api.expire).toHaveBeenCalledTimes(1); expect(api.retry).not.toHaveBeenCalled();
});

it("approved retry-race response exposes navigation without another retry", async () => {
  const api = setup("expired"); await flush();
  api.retry.mockRejectedValue({ response: { status: 409, data: { outcome: "approved", payment_transaction: { ...api.response.data.payment_transaction, order_id: 250, status: "approved" } } } });
  fireEvent.click(screen.getByRole("button", { name: "Pay Again" })); await flush();
  expect(screen.getByRole("link", { name: langData.EN.telegramQr.viewOrder })).toHaveAttribute("href", "/telegram-app/orders/250");
  expect(screen.getByRole("link", { name: "Continue Shopping" })).toBeInTheDocument();
  expect(screen.getByTestId("current-path")).toHaveTextContent("/telegram-app/payment/merchant-77");
  expect(api.retry).toHaveBeenCalledTimes(1); expect(api.expire).not.toHaveBeenCalled();
});

it("payment route changes clear the previous order destination during loading and use only the new response", async () => {
  const api = setup("approved", { transaction: { order_id: 247 }, nextRoute: "/telegram-app/payment/next-88" }); await flush();
  expect(screen.getByRole("link", { name: langData.EN.telegramQr.viewOrder })).toHaveAttribute("href", "/telegram-app/orders/247");
  let resolve;
  api.load.mockImplementation(() => new Promise(done => { resolve = done; }));
  fireEvent.click(screen.getByRole("link", { name: "Open another payment" })); await flush();
  expect(screen.getByText(langData.EN.loading)).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: langData.EN.telegramQr.viewOrder })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Continue Shopping" })).not.toBeInTheDocument();
  await act(async () => resolve({ data: { payment_transaction: { ...api.response.data.payment_transaction, merchant_tran_id: "next-88", order_id: 251 } } }));
  expect(screen.getByRole("link", { name: langData.EN.telegramQr.viewOrder })).toHaveAttribute("href", "/telegram-app/orders/251");
  expect(screen.getByText("Order #251")).toBeInTheDocument();
  expect(screen.getByTestId("current-path")).toHaveTextContent("/telegram-app/payment/next-88");
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session"]);
  expect(api.expire).not.toHaveBeenCalled(); expect(api.retry).not.toHaveBeenCalled(); expect(api.remove).not.toHaveBeenCalled();
});

it.each(["pending", "processing", "approved", "expired", "declined", "cancelled", "failed"])("translates canonical %s and its actions live without changing payment/session data", async status => {
  const api = setup(status, { transaction: { order_id: 247 } }); await flush();
  const initialTimers = vi.getTimerCount();
  for (const code of ["KH", "CN", "EN"]) {
    changeLanguage(code); await flush();
    const t = langData[code];
    for (const label of (status === "approved" ? [t.telegramQr.confirmed] : [t.abaPaymentTitle, t.telegramQr.reference, t.amount, t.currency, t.paymentStatus, t[`paymentSimulatorStatus_${status}`]])) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    for (const value of (status === "approved" ? ["$39.00 USD", `${t.order} #247`] : ["merchant-77", "$39.00 USD", "USD"])) expect(screen.getByText(value)).toBeInTheDocument();
    if (["pending", "processing"].includes(status)) expect(screen.getByAltText(t.abaPaymentQrAlt)).toHaveAttribute("src", api.response.data.payment_gateway.qr_image);
    if (status === "expired") expect(screen.getByText(t.abaPaymentQrUnusable)).toBeInTheDocument();
    if (["expired", "declined", "cancelled", "failed"].includes(status)) expect(screen.getByRole("button", { name: t.abaPaymentPayAgain })).toBeEnabled();
    else expect(screen.queryByRole("button", { name: t.abaPaymentPayAgain })).not.toBeInTheDocument();
    if (status === "approved") {
      expect(screen.getByText(`${t.telegramQr.confirmed}`)).toBeInTheDocument();
      expect(screen.getByRole("navigation", { name: t.abaPaymentSuccessActions })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: t.telegramQr.viewOrder })).toHaveAttribute("href", "/telegram-app/orders/247");
      expect(screen.getByRole("link", { name: t.cartUi.continueShopping })).toHaveAttribute("href", "/telegram-app/shop");
    }
    expect(api.load).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session"]);
    expect(vi.getTimerCount()).toBe(initialTimers);
    expect(api.response.data.payment_transaction.status).toBe(status);
    expect(api.response.data.payment_transaction.order_id).toBe(247);
    expect(localStorage.getItem("token")).toBe("payment-token");
    expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
    expect(screen.getByTestId("current-path")).toHaveTextContent("/telegram-app/payment/merchant-77");
  }
});

it("keeps countdown and the original four-second poll schedule through language changes", async () => {
  const api = setup(); await flush();
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  changeLanguage("KH"); await flush();
  expect(screen.getByText(`${langData.KH.abaPaymentExpiresIn} 05:30`)).toBeInTheDocument();
  expect(api.load).toHaveBeenCalledTimes(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  changeLanguage("CN"); await flush();
  expect(screen.getByText(`${langData.CN.abaPaymentExpiresIn} 05:29`)).toBeInTheDocument();
  expect(api.load).toHaveBeenCalledTimes(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  expect(screen.getByText(`${langData.CN.abaPaymentExpiresIn} 05:28`)).toBeInTheDocument();
  expect(api.load).toHaveBeenCalledTimes(2);
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session"]);
  expect(api.get.mock.calls.every(([url]) => url === "/payment-gateway/payway/merchant-77")).toBe(true);
});

it("switches language across auto-expiry without restarting the request or losing the approved order", async () => {
  let resolve;
  const api = setup("pending", {
    transaction: { expires_at: "2026-09-29T10:00:02Z" },
    expire: () => new Promise(done => { resolve = done; }),
  }); await flush();
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  changeLanguage("KH"); await flush();
  expect(screen.getByText(`${langData.KH.abaPaymentExpiresIn} 00:01`)).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  expect(screen.getByText(langData.KH.abaPaymentCheckingStatus)).toBeInTheDocument();
  changeLanguage("CN"); await flush();
  expect(screen.getByText(langData.CN.abaPaymentCheckingStatus)).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
  expect(screen.getByText(langData.CN.abaPaymentClosingExpired)).toBeInTheDocument();
  changeLanguage("EN"); await flush();
  expect(api.expire).toHaveBeenCalledTimes(1);
  expect(api.load).toHaveBeenCalledTimes(1);
  await act(async () => resolve({ data: { payment_transaction: { ...api.response.data.payment_transaction, status: "approved", order_id: 248 } } }));
  changeLanguage("KH"); await flush();
  expect(screen.getByText(`${langData.KH.telegramQr.confirmed}`)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: langData.KH.telegramQr.viewOrder })).toHaveAttribute("href", "/telegram-app/orders/248");
  expect(screen.getByText(`${langData.KH.order} #248`)).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
  expect(api.expire).toHaveBeenCalledTimes(1);
  expect(api.load).toHaveBeenCalledTimes(1);
  expect(api.retry).not.toHaveBeenCalled();
});

it("translates expiry failure and preserves manual expiry retry guards across language changes", async () => {
  const api = setup("pending", { past: true, expire: () => Promise.reject(new Error("offline")) }); await flush();
  for (const code of ["KH", "CN"]) {
    changeLanguage(code); await flush();
    expect(screen.getByText(langData[code].abaPaymentUnableClose)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: langData[code].retry })).toBeEnabled();
    expect(api.expire).toHaveBeenCalledTimes(1);
  }
  let resolve;
  api.expire.mockImplementation(() => new Promise(done => { resolve = done; }));
  fireEvent.click(screen.getByRole("button", { name: langData.CN.retry })); await flush();
  changeLanguage("KH"); await flush();
  await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
  expect(api.expire).toHaveBeenCalledTimes(2);
  await act(async () => resolve({ data: { payment_transaction: { ...api.response.data.payment_transaction, status: "expired" } } }));
  expect(screen.getByText(langData.KH.abaPaymentQrExpired)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: langData.KH.abaPaymentPayAgain })).toBeEnabled();
  expect(api.retry).not.toHaveBeenCalled();
});

it("preserves in-flight Pay Again and new merchant/order IDs through language changes", async () => {
  let resolve;
  const api = setup("expired", { retry: () => new Promise(done => { resolve = done; }) }); await flush();
  changeLanguage("KH"); await flush();
  fireEvent.click(screen.getByRole("button", { name: langData.KH.abaPaymentPayAgain })); await flush();
  changeLanguage("CN"); await flush();
  expect(screen.getByRole("button", { name: langData.CN.abaPaymentCreatingNew })).toBeDisabled();
  changeLanguage("EN"); await flush();
  expect(screen.getByRole("button", { name: langData.EN.abaPaymentCreatingNew })).toBeDisabled();
  expect(api.retry).toHaveBeenCalledTimes(1);
  expect(api.load).toHaveBeenCalledTimes(1);
  const next = { ...api.response.data.payment_transaction, merchant_tran_id: "new-88", status: "approved" };
  api.load.mockResolvedValue({ data: { payment_transaction: next } });
  await act(async () => resolve({ status: 201, data: { outcome: "retry_created", payment_transaction: next } })); await flush();
  changeLanguage("CN"); await flush();
  expect(screen.getByText(`${langData.CN.order} #134`)).toBeInTheDocument();
  expect(screen.queryByText("merchant-77")).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: langData.CN.telegramQr.viewOrder })).toHaveAttribute("href", "/telegram-app/orders/134");
  expect(screen.getByTestId("current-path")).toHaveTextContent("/telegram-app/payment/new-88");
  expect(screen.getByTestId("navigation-kind")).toHaveTextContent("REPLACE");
  expect(api.retry).toHaveBeenCalledTimes(1);
  expect(api.get.mock.calls.map(([url]) => url)).toEqual(["/payment-gateway/payway/merchant-77", "/payment-gateway/payway/new-88"]);
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/restore-session", "/payment-gateway/payway/merchant-77/retry"]);
});

it("translates reconciliation state without reopening retry or recovering another payment", async () => {
  const api = setup("expired", { retry: () => Promise.reject({ response: { status: 409, data: { outcome: "reconciliation_required" } } }) }); await flush();
  fireEvent.click(screen.getByRole("button", { name: langData.EN.abaPaymentPayAgain })); await flush();
  for (const code of ["KH", "CN", "EN"]) {
    changeLanguage(code); await flush();
    expect(screen.getByText(langData[code].abaPaymentReviewRequired)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: langData[code].backToShop })).toHaveAttribute("href", "/telegram-app/shop");
    expect(screen.queryByRole("button", { name: langData[code].abaPaymentPayAgain })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: langData[code].telegramQr.viewOrder })).not.toBeInTheDocument();
    expect(screen.getByText("merchant-77")).toBeInTheDocument();
    expect(api.retry).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledTimes(1);
  }
});

it.each([
  ["Payment retry is not allowed for this transaction.", "abaPaymentRetryNotAllowed"],
  ["Expired payment has not been closed by PayWay.", "abaPaymentRetryNotClosed"],
  ["Payment retry is no longer available.", "abaPaymentRetryUnavailable"],
  ["Order already has an approved payment transaction.", "abaPaymentRetryApprovedExists"],
  ["Order already has an active payment transaction.", "abaPaymentRetryActiveExists"],
  ["PayWay did not confirm the closed payment state.", "abaPaymentRetryCloseUnconfirmed"],
])("keeps blocked retry outcome %s stable while its safe message translates", async (message, key) => {
  const api = setup("expired", { retry: () => Promise.reject({ response: { status: 422, data: { error_code: "payway_retry_failed", message } } }) }); await flush();
  fireEvent.click(screen.getByRole("button", { name: langData.EN.abaPaymentPayAgain })); await flush();
  for (const code of ["KH", "CN", "EN"]) {
    changeLanguage(code); await flush();
    expect(screen.getByText(langData[code][key])).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: langData[code].abaPaymentPayAgain })).not.toBeInTheDocument();
    expect(api.retry).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledTimes(1);
  }
});

it.each(["failed", "uncertain"])("keeps %s retry recovery and latest transaction stable across language changes", async outcome => {
  let resolve;
  const failure = outcome === "failed" ? { response: { status: 422, data: { error_code: "payway_retry_failed", message: "Untrusted gateway details" } } } : new Error("offline");
  const api = setup("expired", { retry: () => Promise.reject(failure) }); await flush();
  api.load.mockImplementation(() => new Promise(done => { resolve = done; }));
  fireEvent.click(screen.getByRole("button", { name: langData.EN.abaPaymentPayAgain })); await flush();
  changeLanguage("KH"); await flush();
  const messageKey = outcome === "failed" ? "abaPaymentRetryFailedRecovery" : "abaPaymentRetryUncertain";
  expect(screen.getByText(langData.KH[messageKey])).toBeInTheDocument();
  expect(screen.queryByText("Untrusted gateway details")).not.toBeInTheDocument();
  expect(api.get.mock.calls.filter(([url]) => url === "/me/recoverable-payment")).toHaveLength(1);
  await act(async () => resolve({ data: { recoverable_payment: { order_id: 134, merchant_tran_id: "latest-failed", status: "failed" } } }));
  for (const code of ["CN", "EN", "KH"]) {
    changeLanguage(code); await flush();
    expect(screen.getByText(langData[code][messageKey])).toBeInTheDocument();
    expect(screen.getByText(`${langData[code].abaPaymentLatestStatus}: ${langData[code].paymentSimulatorStatus_failed}`)).toBeInTheDocument();
    expect(screen.getByText(`${langData[code].merchantTransactionId}: latest-failed`)).toBeInTheDocument();
    expect(screen.getByText("merchant-77")).toBeInTheDocument();
    expect(api.get.mock.calls.filter(([url]) => url === "/me/recoverable-payment")).toHaveLength(1);
    expect(api.retry).toHaveBeenCalledTimes(1);
  }
});

it.each([401, 403, 404, 500])("translates HTTP %s guidance without repeating initial requests", async status => {
  const api = setup("pending", { failure: { response: { status } } }); await flush();
  for (const code of ["KH", "CN", "EN"]) {
    changeLanguage(code); await flush();
    const t = langData[code];
    expect(screen.getByText(status === 401 ? t.bbsSignInAgain : status === 500 ? t.abaPaymentLoadFailed : t.paymentSimulatorNotFound)).toBeInTheDocument();
    if (status === 401) expect(screen.getByRole("link", { name: t.returnToMiniApp })).toHaveAttribute("href", "/telegram-app");
    if (status === 500) expect(screen.getByRole("button", { name: t.retry })).toBeEnabled();
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.post).toHaveBeenCalledTimes(1);
  }
});

it("translates refresh failure while keeping the existing payment, session, and next poll", async () => {
  const api = setup(); await flush();
  api.load.mockRejectedValue(new Error("offline"));
  await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
  for (const code of ["KH", "CN"]) {
    changeLanguage(code); await flush();
    expect(screen.getByText(langData[code].abaPaymentConnectionIssue)).toBeInTheDocument();
    expect(screen.getByText("merchant-77")).toBeInTheDocument();
    expect(screen.getByText("$39.00 USD")).toBeInTheDocument();
    expect(api.load).toHaveBeenCalledTimes(2);
  }
  await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
  expect(api.load).toHaveBeenCalledTimes(3);
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem("token")).toBe("payment-token");
});

it("uses a neutral display for unknown payment status without inventing approval or retry eligibility", async () => {
  const api = setup("future-private-status"); await flush();
  for (const code of ["EN", "KH", "CN"]) {
    changeLanguage(code); await flush();
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.queryByText("future-private-status")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: langData[code].telegramQr.viewOrder })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: langData[code].abaPaymentPayAgain })).not.toBeInTheDocument();
  }
  expect(api.response.data.payment_transaction.status).toBe("future-private-status");
  expect(api.get).toHaveBeenCalledTimes(1);
  expect(api.post).toHaveBeenCalledTimes(1);
});

it.each(["status", "expire", "retry", "recover"])("invalidates the current session on payment %s 401 while preserving preferences and draft", async endpoint => {
  const api = setup(["retry", "recover"].includes(endpoint) ? "expired" : "pending", {
    transaction: endpoint === "expire" ? { expires_at: "2026-09-29T10:00:02Z" } : {},
  }); await flush();
  saveTelegramCheckoutDraft({ selectedAddressId: 12, deliveryNote: "Keep for sign-in" });
  const draft = sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY);
  localStorage.setItem("lang", "KH"); localStorage.setItem("bbs.theme", "dark");
  changeLanguage("KH");
  const rejected = { response: { status: 401 } };
  if (endpoint === "status") {
    api.load.mockRejectedValue(rejected);
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
  } else if (endpoint === "expire") {
    api.expire.mockRejectedValue(rejected);
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  } else {
    if (endpoint === "retry") api.retry.mockRejectedValue(rejected);
    else api.load.mockRejectedValue(rejected);
    fireEvent.click(screen.getByRole("button", { name: langData.KH.abaPaymentPayAgain })); await flush();
  }
  expect(screen.getByText(langData.KH.bbsSignInAgain)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: langData.KH.returnToMiniApp })).toHaveAttribute("href", "/telegram-app");
  expect(screen.queryByText("merchant-77")).not.toBeInTheDocument();
  expect(localStorage.getItem("token")).toBeNull(); expect(localStorage.getItem("user")).toBeNull();
  expect(getTelegramSessionUser()).toBeNull();
  expect(axios.defaults.headers.common.Authorization).toBeUndefined();
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBe(draft);
  expect(localStorage.getItem("lang")).toBe("KH"); expect(localStorage.getItem("bbs.theme")).toBe("dark");
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  const calls = [api.get.mock.calls.length, api.post.mock.calls.length];
  await act(async () => { await vi.advanceTimersByTimeAsync(12000); });
  expect([api.get.mock.calls.length, api.post.mock.calls.length]).toEqual(calls);
  expect(api.remove).not.toHaveBeenCalled();
  expect(api.post.mock.calls.some(([url]) => url === "/logout")).toBe(false);
});

it.each(["status", "expire", "retry", "recover"])("does not clear a newer verified session when the old payment %s returns 401", async endpoint => {
  let reject;
  const deferred = () => new Promise((_, fail) => { reject = fail; });
  const api = setup(["retry", "recover"].includes(endpoint) ? "expired" : "pending", {
    transaction: endpoint === "expire" ? { expires_at: "2026-09-29T10:00:02Z" } : {},
    ...(endpoint === "expire" ? { expire: deferred } : endpoint === "retry" ? { retry: deferred } : {}),
  }); await flush();
  if (endpoint === "status") {
    api.load.mockImplementation(deferred);
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
  } else if (endpoint === "expire") await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  else {
    if (endpoint === "recover") api.load.mockImplementation(deferred);
    fireEvent.click(screen.getByRole("button", { name: langData.EN.abaPaymentPayAgain })); await flush();
  }
  const user = { id: 99, role: "customer", email: "next@example.test" };
  localStorage.setItem("token", "next-token"); localStorage.setItem("user", JSON.stringify(user));
  axios.defaults.headers.common.Authorization = "Bearer next-token";
  primeTelegramSessionBinding({ initData: "launch", token: "next-token", account: user, user });
  saveTelegramCheckoutDraft({ deliveryNote: "New customer's draft" });
  const draft = sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY);
  act(() => window.dispatchEvent(new Event("userChanged")));
  await act(async () => reject({ response: { status: 401 } })); await flush();
  expect(localStorage.getItem("token")).toBe("next-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(user);
  expect(getTelegramSessionUser()).toEqual(user);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer next-token");
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBe(draft);
  expect(screen.queryByText("merchant-77")).not.toBeInTheDocument();
  expect(screen.getByText(langData.EN.bbsSignInAgain)).toBeInTheDocument();
  expect(api.remove).not.toHaveBeenCalled();
});

it.each(["approved", "expired", "declined", "failed"])("clears terminal %s customer UI on shared invalidation without payment mutations", async status => {
  const api = setup(status); await flush();
  expect(screen.getByText(status === "approved" ? "Order #134" : "merchant-77")).toBeInTheDocument();
  act(() => invalidateTelegramSessionIfCurrent("payment-token"));
  expect(screen.getByText(langData.EN.bbsSignInAgain)).toBeInTheDocument();
  expect(screen.queryByText("merchant-77")).not.toBeInTheDocument();
  expect(screen.queryByText("$39.00 USD")).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: langData.EN.telegramQr.viewOrder })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: langData.EN.abaPaymentPayAgain })).not.toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(12000); });
  expect(api.load).toHaveBeenCalledTimes(1);
  expect(api.retry).not.toHaveBeenCalled(); expect(api.expire).not.toHaveBeenCalled(); expect(api.remove).not.toHaveBeenCalled();
  expect(api.response.data.payment_transaction.status).toBe(status);
});

it.each([403, 404, 500, 502, 503, null])("retains payment authentication for status-load failure %s", async status => {
  const api = setup(); await flush();
  const user = localStorage.getItem("user");
  api.load.mockRejectedValue(status ? { response: { status } } : new Error("offline"));
  await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
  expect(localStorage.getItem("token")).toBe("payment-token");
  expect(localStorage.getItem("user")).toBe(user);
  expect(getTelegramSessionUser()?.id).toBe(28);
  expect(axios.defaults.headers.common.Authorization).toBe("Bearer payment-token");
  expect(api.remove).not.toHaveBeenCalled();
});

const utilityPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=";
it("shares the current QR with its order filename and does not mutate payment", async () => {
  const api = setup(); api.response.data.payment_gateway.qr_image = utilityPng;
  const share = vi.fn().mockResolvedValue();
  vi.stubGlobal("navigator", { canShare: () => true, share }); await flush();
  const calls = api.get.mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: langData.EN.saveShareQr })); await flush();
  expect(share).toHaveBeenCalledExactlyOnceWith({ files: [expect.objectContaining({ name: "bbs-order-134-qr.png", type: "image/png" })] });
  expect(screen.queryByText(/Saved successfully/)).not.toBeInTheDocument();
  expect(api.get).toHaveBeenCalledTimes(calls); expect(api.expire).not.toHaveBeenCalled(); expect(api.retry).not.toHaveBeenCalled();
});
it.each(["download", "blocked", "cancelled"])("handles %s save fallback without false success", async mode => {
  const api = setup(); api.response.data.payment_gateway.qr_image = utilityPng;
  vi.stubGlobal("navigator", mode === "cancelled" ? { canShare: () => true, share: vi.fn().mockRejectedValue({ name: "AbortError" }) } : {});
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => { if (mode === "blocked") throw new Error("WebView denied"); });
  await flush(); fireEvent.click(screen.getByRole("button", { name: langData.EN.saveShareQr })); await flush();
  if (mode === "cancelled") { expect(click).not.toHaveBeenCalled(); expect(screen.queryByText(langData.EN.telegramQr.saveGuidance)).not.toBeInTheDocument(); }
  else expect(screen.getByText(langData.EN.telegramQr.saveGuidance)).toBeInTheDocument();
  expect(screen.queryByText(/Saved successfully/)).not.toBeInTheDocument();
});
it.each(["EN", "KH", "CN"])("copies safe payment information and localized feedback in %s", async code => {
  const api = setup(); const writeText = vi.fn().mockResolvedValue();
  vi.stubGlobal("navigator", { clipboard: { writeText } }); await flush(); changeLanguage(code); await flush();
  const t = langData[code];
  fireEvent.click(screen.getByRole("button", { name: t.telegramQr.copyInfo })); await flush();
  expect(writeText).toHaveBeenCalledExactlyOnceWith(`Blue Boy Shop\n${t.orderId}: #134\n${t.amount}: $39.00 USD\n${t.telegramQr.reference}: merchant-77\n${t.paymentStatus}: ${t.paymentSimulatorStatus_pending}`);
  expect(screen.getByText(t.telegramQr.copied)).toBeInTheDocument();
  expect(document.querySelector(".telegram-aba-payment__feedback .bi-check-circle")).toBeInTheDocument();
  await act(async () => vi.advanceTimersByTimeAsync(2500));
  expect(screen.queryByText(t.telegramQr.copied)).not.toBeInTheDocument();
  expect(api.load).toHaveBeenCalledTimes(1); expect(api.expire).not.toHaveBeenCalled(); expect(api.retry).not.toHaveBeenCalled();
});
it.each(["copyOrder", "copyReference"])("copies only %s on its accessible icon action", async key => {
  setup(); const writeText = vi.fn().mockResolvedValue(); vi.stubGlobal("navigator", { clipboard: { writeText } }); await flush();
  fireEvent.click(screen.getByRole("button", { name: langData.EN.telegramQr[key] })); await flush();
  expect(writeText).toHaveBeenCalledExactlyOnceWith(key === "copyOrder" ? "#134" : "merchant-77");
});
it("clipboard failure exposes selectable safe text and no technical error", async () => {
  setup(); vi.stubGlobal("navigator", { clipboard: { writeText: () => Promise.reject(new Error("private error")) } }); await flush();
  fireEvent.click(screen.getByRole("button", { name: langData.EN.telegramQr.copyInfo })); await flush();
  expect(screen.getByText(langData.EN.telegramQr.copyFailed)).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: langData.EN.telegramQr.copyInfo }).value).toContain("Payment reference: merchant-77");
  expect(screen.queryByText("private error")).not.toBeInTheDocument();
});
it.each(["approved", "expired", "declined", "cancelled", "failed"])("does not offer usable QR save actions for %s", async status => {
  setup(status); await flush();
  expect(screen.queryByRole("button", { name: langData.EN.saveShareQr })).not.toBeInTheDocument();
  expect(screen.queryByAltText(langData.EN.abaPaymentQrAlt)).not.toBeInTheDocument();
});
it("hides QR save during expiry reconciliation and after image load failure", async () => {
  const api = setup("pending", { past: true, expire: () => new Promise(() => {}) }); await flush();
  expect(api.expire).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: langData.EN.saveShareQr })).not.toBeInTheDocument();
  fireEvent.error(screen.getByAltText(langData.EN.abaPaymentQrAlt));
  expect(screen.getByText(langData.EN.abaPaymentQrImageUnavailable)).toBeInTheDocument();
});
it("does not retain utility feedback or copy a previous transaction across routes", async () => {
  const api = setup("pending", { nextRoute: "/telegram-app/payment/next-88" });
  let finish; const writeText = vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValue();
  vi.stubGlobal("navigator", { clipboard: { writeText } }); await flush();
  fireEvent.click(screen.getByRole("button", { name: langData.EN.telegramQr.copyInfo }));
  api.load.mockResolvedValue({ data: { ...api.response.data, payment_transaction: { ...api.response.data.payment_transaction, merchant_tran_id: "next-88", order_id: 200 } } });
  fireEvent.click(screen.getByRole("link", { name: "Open another payment" })); await flush();
  await act(async () => finish());
  expect(screen.queryByText(langData.EN.telegramQr.copied)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: langData.EN.telegramQr.copyInfo })); await flush();
  expect(writeText.mock.calls[1][0]).toContain("Order ID: #200");
  expect(writeText.mock.calls[1][0]).toContain("Payment reference: next-88");
  expect(writeText.mock.calls[1][0]).not.toContain("merchant-77");
});
it("does not offer a delayed download or copy feedback after session loss", async () => {
  const api = setup(); api.response.data.payment_gateway.qr_image = utilityPng;
  let reject; vi.stubGlobal("navigator", { canShare: () => true, share: () => new Promise((_, fail) => { reject = fail; }) });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  await flush(); fireEvent.click(screen.getByRole("button", { name: langData.EN.saveShareQr }));
  act(() => invalidateTelegramSessionIfCurrent("payment-token"));
  await act(async () => reject(new Error("blocked")));
  expect(click).not.toHaveBeenCalled();
  expect(screen.getByText(langData.EN.bbsSignInAgain)).toBeInTheDocument();
});


it.each(["EN", "KH", "CN"])("shows only the compact approved customer summary in %s", async code => {
  const api = setup("approved"); await flush(); changeLanguage(code); await flush();
  const t = langData[code];
  expect(screen.getByRole("heading", { level: 1, name: t.telegramQr.confirmed })).toBeInTheDocument();
  expect(screen.getByText("$39.00 USD")).toBeInTheDocument();
  expect(screen.getByText(`${t.order} #134`)).toBeInTheDocument();
  expect(screen.getByRole("combobox", { name: `${t.language} ${code}` })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: t.telegramQr.viewOrder })).toHaveAttribute("href", "/telegram-app/orders/134");
  expect(screen.getByRole("link", { name: t.cartUi.continueShopping })).toHaveAttribute("href", "/telegram-app/shop");
  expect(screen.getAllByRole("link")).toHaveLength(2);
  expect(document.querySelector(".telegram-aba-payment__confirmed .bi-check-circle")).toBeInTheDocument();
  for (const text of [t.abaPaymentTitle, t.abaPaymentScanGuidance, t.telegramQr.details, t.telegramQr.reference, t.paymentStatus, t.currency, "merchant-77", t.paymentSimulatorStatus_approved]) expect(screen.queryByText(text)).not.toBeInTheDocument();
  for (const name of [t.saveShareQr, t.telegramQr.copyInfo, t.telegramQr.copyOrder, t.telegramQr.copyReference]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  for (const alt of [t.abaPaymentQrAlt, "ABA", "KHQR"]) expect(screen.queryByAltText(alt)).not.toBeInTheDocument();
  expect(document.querySelector(".telegram-aba-payment__countdown")).toBeNull();
  expect(api.load).toHaveBeenCalledTimes(1);
  expect(api.retry).not.toHaveBeenCalled(); expect(api.expire).not.toHaveBeenCalled();
});

it.each(["EN", "KH", "CN"])("preserves pending QR instructions, details and actions in %s", async code => {
  setup(); await flush(); changeLanguage(code); await flush();
  const t = langData[code];
  expect(screen.getByRole("heading", { name: t.abaPaymentTitle })).toBeInTheDocument();
  expect(screen.getByText(t.abaPaymentScanGuidance)).toBeInTheDocument();
  for (const alt of [t.abaPaymentQrAlt, "ABA", "KHQR"]) expect(screen.getByAltText(alt)).toBeInTheDocument();
  for (const name of [t.saveShareQr, t.telegramQr.copyInfo, t.telegramQr.copyOrder, t.telegramQr.copyReference]) expect(screen.getByRole("button", { name })).toBeEnabled();
  expect(screen.getByText(`${t.abaPaymentExpiresIn} 05:32`)).toBeInTheDocument();
  expect(screen.getByText(t.telegramQr.details)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: t.backToShop })).toHaveAttribute("href", "/telegram-app/shop");
});
