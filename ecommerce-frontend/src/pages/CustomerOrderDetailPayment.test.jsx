// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import axios from "axios";
import { toast } from "react-toastify";
import CustomerOrderDetail from "./CustomerOrderDetail";
import langData from "../lang";

vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api" }, get: vi.fn() } }));
const { toastMock } = vi.hoisted(() => ({ toastMock: { error: vi.fn() } }));
vi.mock("react-toastify", () => ({ toast: toastMock }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const order = {
  id: 173, order_type: "online", status: "pending", payment_method: "ABA", created_at: "2026-10-28T08:00:00Z",
  customer_name: "BBS Customer", customer_phone: "012345678", items: [],
};
const payment = {
  order_id: 173, merchant_tran_id: "BBS-EXISTING-173", provider: "aba_payway", payment_method: "ABA",
  status: "pending", expires_at: "2026-10-28T10:00:00Z",
};

function setup({ lang = "EN", get } = {}) {
  axios.get.mockImplementation(get || (async url => ({ data: url === "/products" ? [] : url === "/me/recoverable-payment"
    ? { recoverable_payment: payment } : order })));
  function LocationProbe() { const location = useLocation(); return <output data-testid="location">{location.pathname}</output>; }
  return render(<MemoryRouter initialEntries={["/orders/173/detail"]}>
    <LocationProbe />
    <Routes>
      <Route path="/orders/:id/detail" element={<CustomerOrderDetail lang={lang} />} />
      <Route path="/aba-payment/:merchantTranId" element={<p>Existing ABA payment page</p>} />
    </Routes>
  </MemoryRouter>);
}

it.each(["EN", "KH", "CN"])("shows the existing eligible ABA resume action in %s", async lang => {
  setup({ lang });
  const button = await screen.findByRole("button", { name: langData[lang].resumePayment });
  expect(button).toBeEnabled();
  expect(screen.getByText(langData[lang].paymentSimulatorStatus_pending, { selector: ".customer-order-resume-payment strong" })).toBeInTheDocument();
  expect(axios.get).toHaveBeenCalledWith("/me/recoverable-payment");
});

it.each([
  { status: "completed" },
  { status: "cancelled" },
  { payment_method: "KHQR" },
  { order_type: "walk_in" },
])("does not fetch or show payment resume for an ineligible order %#", async patch => {
  setup({ get: async url => ({ data: url === "/products" ? [] : { ...order, ...patch } }) });
  await screen.findByText("BBS Customer");
  expect(screen.queryByRole("button", { name: langData.EN.resumePayment })).not.toBeInTheDocument();
  expect(axios.get).not.toHaveBeenCalledWith("/me/recoverable-payment");
});

it.each([
  null,
  { ...payment, status: "approved" },
  { ...payment, status: "unknown" },
])("does not show Resume Payment for absent, paid, or terminal-ineligible attempts %#", async candidate => {
  setup({ get: async url => ({ data: url === "/products" ? [] : url === "/me/recoverable-payment"
    ? { recoverable_payment: candidate } : order }) });
  await screen.findByText("BBS Customer");
  await waitFor(() => expect(axios.get).toHaveBeenCalledWith("/me/recoverable-payment"));
  expect(screen.queryByRole("button", { name: langData.EN.resumePayment })).not.toBeInTheDocument();
});

it("rechecks the customer-owned recovery record and opens the existing website ABA payment route", async () => {
  setup();
  fireEvent.click(await screen.findByRole("button", { name: langData.EN.resumePayment }));
  await screen.findByText("Existing ABA payment page");
  expect(screen.getByTestId("location")).toHaveTextContent("/aba-payment/BBS-EXISTING-173");
  expect(axios.get.mock.calls.filter(([url]) => url === "/me/recoverable-payment")).toHaveLength(2);
  expect(axios.get).not.toHaveBeenCalledWith("/orders/173", expect.anything());
});

it("refreshes order state and does not navigate when payment became ineligible", async () => {
  let recoveryCalls = 0;
  let orderCalls = 0;
  const get = async url => {
    if (url === "/products") return { data: [] };
    if (url === "/me/recoverable-payment") return { data: { recoverable_payment: ++recoveryCalls === 1 ? payment : null } };
    return { data: { ...order, status: ++orderCalls === 1 ? "pending" : "completed" } };
  };
  setup({ get });
  fireEvent.click(await screen.findByRole("button", { name: langData.EN.resumePayment }));
  await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/orders/173/detail"));
  await waitFor(() => expect(screen.getAllByText(langData.EN.completed, { exact: true })).toHaveLength(2));
  expect(screen.queryByRole("button", { name: langData.EN.resumePayment })).not.toBeInTheDocument();
  expect(axios.get).toHaveBeenCalledWith("/orders/173");
});

it("shows a localized safe error and re-enables the action after recovery lookup fails", async () => {
  let recoveryCalls = 0;
  const get = async url => {
    if (url === "/products") return { data: [] };
    if (url === "/me/recoverable-payment" && ++recoveryCalls > 1) throw new Error("internal details");
    return { data: url === "/me/recoverable-payment" ? { recoverable_payment: payment } : order };
  };
  setup({ lang: "KH", get });
  const button = await screen.findByRole("button", { name: langData.KH.resumePayment });
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent(langData.KH.resumePaymentCheckFailed);
  expect(toast.error).toHaveBeenCalledWith(langData.KH.resumePaymentCheckFailed);
  expect(screen.getByRole("button", { name: langData.KH.resumePayment })).toBeEnabled();
  expect(screen.queryByText("internal details")).not.toBeInTheDocument();
  expect(screen.getByTestId("location")).toHaveTextContent("/orders/173/detail");
});

it("disables the action during a recheck and does not issue duplicate requests", async () => {
  let recoveryCalls = 0;
  let resolveLatest;
  const get = url => {
    if (url === "/products") return Promise.resolve({ data: [] });
    if (url === "/me/recoverable-payment" && ++recoveryCalls === 2) return new Promise(resolve => { resolveLatest = resolve; });
    return Promise.resolve({ data: url === "/me/recoverable-payment" ? { recoverable_payment: payment } : order });
  };
  setup({ get });
  const button = await screen.findByRole("button", { name: langData.EN.resumePayment });
  fireEvent.click(button);
  await waitFor(() => expect(button).toBeDisabled());
  fireEvent.click(button);
  expect(axios.get.mock.calls.filter(([url]) => url === "/me/recoverable-payment")).toHaveLength(2);
  resolveLatest({ data: { recoverable_payment: payment } });
  await screen.findByText("Existing ABA payment page");
});
