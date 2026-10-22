// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import axios from "axios";
import AdminPayments from "./AdminPayments";
import AdminSidebar from "../components/admin/AdminSidebar";
import AdminTopbar from "../components/admin/AdminTopbar";
import langData from "../lang";
vi.mock("axios", () => ({ default: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() } }));
vi.mock("../components/ThemeSelector", () => ({ default: () => null }));
vi.mock("../components/UserAvatar", () => ({ default: () => null }));
vi.mock("../components/ProfilePhotoDialog", () => ({ default: () => null }));
const statuses = ["pending", "processing", "approved", "declined", "cancelled", "failed", "expired"];
let checked, detailFailure, listFailure, detailOverrides;
const payment = (status = "failed", id = 1) => ({ id, merchant_tran_id: `BBS-REF-${id}`, order_id: 149, provider: "aba_payway", payment_method: "ABA", amount: "28.00", currency: "USD", status, created_at: "2026-10-20T10:00:00Z", expires_at: null, closed_at: null,
  order: { id: 149, status: "pending", is_checked: checked, checked_at: checked ? "2026-10-20T11:00:00Z" : null, checked_by: checked ? { name: "Admin Reviewer", role: "admin" } : null, customer: { name: "Alice", email: "alice@example.test", phone: "012345678" } } });
const rows = () => statuses.map((status, i) => payment(status, i + 1));
const open = (lang = "EN") => render(<MemoryRouter><AdminPayments lang={lang} /></MemoryRouter>);
const details = async (lang = "EN") => {
  const table = await screen.findByRole("table");
  fireEvent.click(within(table).getAllByRole("button", { name: langData[lang].details })[0]);
  const dialog = screen.getByRole("dialog");
  await within(dialog).findByText("BBS-REF-1");
  return dialog;
};
beforeEach(() => {
  checked = false; detailFailure = false; listFailure = false; detailOverrides = {};
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: vi.fn(function () { this.setAttribute("open", ""); }) });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: vi.fn(function () { this.removeAttribute("open"); }) });
  axios.get.mockImplementation(async (url, config) => {
    if (url === "/admin/payments") {
      if (listFailure) throw new Error("secret exception");
      return { data: { data: rows(), meta: { current_page: config.params.page, total: 17, last_page: 2 }, summary: { total_attempts: 17, approved: 3, pending_processing: 4, failed: 2 } } };
    }
    if (detailFailure) throw new Error("secret exception");
    return { data: { data: { ...payment(), gateway_result: { http_status: 403, error_code: "21", message: "End of API lifetime." }, other_attempts: [{ ...payment("expired", 9), merchant_tran_id: "BBS-OLDER" }], ...detailOverrides } } };
  });
  axios.put.mockImplementation(async () => { checked = true; return { data: { order: { is_checked: true } } }; });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); localStorage.clear(); });

it.each(["EN", "KH", "CN"])("renders metrics, all seven statuses and safe details in %s", async (lang) => {
  const t = langData[lang], tx = t.adminPayments;
  open(lang);
  const table = await screen.findByRole("table");
  expect(screen.getByRole("heading", { name: t.payments })).toBeInTheDocument();
  expect(screen.getByText(tx.totalAttempts).closest("article")).toHaveTextContent("17");
  expect(screen.getByText(tx.pendingProcessing).closest("article")).toHaveTextContent("4");
  expect(within(table).getByRole("columnheader", { name: tx.review })).toBeInTheDocument();
  expect(within(table).getByRole("columnheader", { name: tx.status })).toBeInTheDocument();
  const badges = table.querySelectorAll(".payments-status");
  expect([...badges].map((badge) => badge.textContent)).toEqual(statuses.map((status) => t[`paymentSimulatorStatus_${status}`]));
  statuses.forEach((status, i) => expect(badges[i]).toHaveClass(`is-${status}`));
  expect(table.querySelector(".payments-ellipsis")).toHaveAttribute("title", "BBS-REF-1");
  expect(document.querySelectorAll(".payments-mobile-list article")).toHaveLength(7);
  const dialog = await details(lang);
  expect(within(dialog).getByRole("heading", { name: tx.details })).toBeInTheDocument();
  expect(within(dialog).getByText(tx.reviewHelp)).toBeInTheDocument();
  expect(within(dialog).getByText("End of API lifetime.")).toBeInTheDocument();
  expect(within(dialog).getByText("BBS-OLDER")).toBeInTheDocument();
  expect(within(dialog).queryByText(tx.notRecorded)).not.toBeInTheDocument();
  expect(within(dialog).getByRole("heading", { name: tx.summary })).toBeInTheDocument();
  expect(within(dialog).getByRole("heading", { name: tx.lifecycle })).toBeInTheDocument();
  expect(within(dialog).getByRole("heading", { name: tx.gatewayResult })).toBeInTheDocument();
  expect(within(dialog).getByRole("link", { name: tx.viewOrder })).toHaveAttribute("href", "/admin/orders/149/detail");
  expect(within(dialog).queryByRole("button", { name: /Refund|Retry Payment|Approve Payment/ })).not.toBeInTheDocument();
});
it("sends server filters and resets pagination; refresh only reloads stored data", async () => {
  const t = langData.EN, tx = t.adminPayments;
  open(); await screen.findByRole("table");
  fireEvent.click(screen.getByRole("button", { name: t.next }));
  await waitFor(() => expect(axios.get).toHaveBeenLastCalledWith("/admin/payments", { params: { page: 2 } }));
  const filters = [[tx.search,"search","Alice"],[tx.status,"status","expired"],[tx.method,"payment_method","ABA"],[tx.provider,"provider","aba_payway"],[tx.review,"order_verification","not_checked"],[t.dateFrom,"date_from","2026-10-01"],[t.dateTo,"date_to","2026-10-20"]];
  for (const [label, key, value] of filters) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
    await waitFor(() => expect(axios.get.mock.lastCall[1].params).toMatchObject({ [key]: value, page: 1 }));
  }
  await screen.findByRole("table");
  const count = axios.get.mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: t.refreshData }));
  await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(count + 1));
  fireEvent.click(screen.getByRole("button", { name: t.clearFilters }));
  await waitFor(() => expect(axios.get).toHaveBeenLastCalledWith("/admin/payments", { params: { page: 1 } }));
  expect(axios.post).not.toHaveBeenCalled(); expect(axios.put).not.toHaveBeenCalled(); expect(axios.delete).not.toHaveBeenCalled();
});
it("confirms order review, uses only the existing endpoint and reloads reviewed state", async () => {
  const t = langData.EN, tx = t.adminPayments;
  open(); const dialog = await details();
  fireEvent.click(within(dialog).getByRole("button", { name: t.markPaymentChecked }));
  expect(within(dialog).getByText(tx.confirmReview)).toBeInTheDocument();
  expect(axios.put).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: t.cancel }));
  expect(axios.put).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: t.markPaymentChecked }));
  fireEvent.click(within(dialog).getByRole("button", { name: t.markPaymentChecked }));
  await within(dialog).findByText("Admin Reviewer");
  const reviewer = within(dialog).getByText(tx.reviewer).nextElementSibling;
  expect(within(reviewer).getByText(t.admin)).toHaveClass("admin-users-role-badge", "admin");
  expect(axios.get.mock.calls.filter(([url]) => url === "/admin/payments/1")).toHaveLength(2);
  expect(axios.put).toHaveBeenCalledExactlyOnceWith("/orders/149/checked");
  expect(within(dialog).getByRole("status")).toHaveTextContent(tx.reviewed);
  expect(within(dialog).queryByRole("button", { name: t.markPaymentChecked })).toBeNull();
  expect(within(dialog).getByText(t.paymentSimulatorStatus_failed, { selector: "span.payments-status" })).toHaveClass("is-failed");
  expect(axios.post).not.toHaveBeenCalled(); expect(axios.delete).not.toHaveBeenCalled();
});

it.each(["EN", "KH", "CN"].flatMap((lang) => ["admin", "staff", "customer"].map((role) => [lang, role])))("shows the actual reviewer's translated %s role badge for %s", async (lang, role) => {
  const t = langData[lang], name = "Recorded Reviewer";
  checked = true;
  detailOverrides = { order: { ...payment().order, checked_by: { name, role } } };
  localStorage.setItem("user", JSON.stringify({ name: "Current Viewer", role: role === "admin" ? "staff" : "admin" }));
  open(lang); const dialog = await details(lang);
  const reviewer = within(dialog).getByText(t.adminPayments.reviewer).nextElementSibling;
  expect(within(reviewer).getByText(name)).toBeInTheDocument();
  const badge = within(reviewer).getByText(t[role]);
  expect(badge).toHaveClass("admin-users-role-badge");
  expect(badge.closest(".payment-reviewer-identity")).toContainElement(within(reviewer).getByText(name));
  expect(badge.classList.contains("admin")).toBe(role === "admin");
  expect(badge.classList.contains("staff")).toBe(role === "staff");
  expect(reviewer).not.toHaveTextContent("Current Viewer");
  expect(axios.put).not.toHaveBeenCalled(); expect(axios.post).not.toHaveBeenCalled(); expect(axios.delete).not.toHaveBeenCalled();
});

it.each([
  ["missing", { name: "Legacy Reviewer" }],
  ["null", { name: "Legacy Reviewer", role: null }],
  ["empty", { name: "Legacy Reviewer", role: "" }],
])("preserves the reviewer name without a badge when the role is %s", async (_label, checkedBy) => {
  checked = true;
  detailOverrides = { order: { ...payment().order, checked_by: checkedBy } };
  localStorage.setItem("user", JSON.stringify({ name: "Current Viewer", role: "admin" }));
  open(); const dialog = await details();
  const reviewer = within(dialog).getByText(langData.EN.adminPayments.reviewer).nextElementSibling;
  expect(reviewer).toHaveTextContent("Legacy Reviewer");
  expect(reviewer.querySelector(".admin-users-role-badge")).toBeNull();
});

it.each([undefined, null])("renders a checked order safely when the reviewer is %s", async (checkedBy) => {
  const tx = langData.EN.adminPayments;
  checked = true;
  detailOverrides = { order: { ...payment().order, checked_by: checkedBy } };
  open(); const dialog = await details();
  expect(within(dialog).getByText(tx.checked)).toBeInTheDocument();
  expect(within(dialog).getByText(tx.reviewTime)).toBeInTheDocument();
  expect(within(dialog).queryByText(tx.reviewer)).toBeNull();
  expect(dialog.querySelector(".admin-users-role-badge")).toBeNull();
});

it("renders an unfamiliar reviewer role as plain text with the neutral badge", async () => {
  const role = "<img src=x onerror=alert(1)>";
  checked = true;
  detailOverrides = { order: { ...payment().order, checked_by: { name: "Recorded Reviewer", role } } };
  open(); const dialog = await details();
  const reviewer = within(dialog).getByText(langData.EN.adminPayments.reviewer).nextElementSibling;
  const badge = within(reviewer).getByText(role);
  expect(badge).toHaveClass("admin-users-role-badge");
  expect(badge).not.toHaveClass("admin"); expect(badge).not.toHaveClass("staff");
  expect(reviewer.querySelector("img")).toBeNull();
});
it("reports safe list/detail/review errors without exposing backend exceptions", async () => {
  const t = langData.EN, tx = t.adminPayments;
  listFailure = true; open(); expect(await screen.findByRole("alert")).toHaveTextContent(tx.loadFailed);
  expect(document.body).not.toHaveTextContent("secret exception");
  listFailure = false; fireEvent.click(screen.getByRole("button", { name: t.refreshData }));
  const table = await screen.findByRole("table"); detailFailure = true;
  fireEvent.click(within(table).getAllByRole("button", { name: t.details })[0]);
  const dialog = screen.getByRole("dialog");
  expect(await within(dialog).findByRole("alert")).toHaveTextContent(tx.loadFailed);
  detailFailure = false; fireEvent.click(within(dialog).getByRole("button", { name: t.retry || t.refreshData }));
  await within(dialog).findByText("BBS-REF-1");
  axios.put.mockRejectedValueOnce(new Error("secret exception"));
  fireEvent.click(within(dialog).getByRole("button", { name: t.markPaymentChecked }));
  fireEvent.click(within(dialog).getByRole("button", { name: t.markPaymentChecked }));
  expect(await within(dialog).findByRole("status")).toHaveTextContent(tx.reviewFailed);
  expect(document.body).not.toHaveTextContent("secret exception");
});
it("shows the compact empty state", async () => {
  axios.get.mockResolvedValue({ data: { data: [], meta: { total: 0, last_page: 1 }, summary: {} } });
  open(); expect(await screen.findByText(langData.EN.adminPayments.empty)).toBeInTheDocument(); expect(screen.queryByRole("table")).toBeNull();
});
it("enables Payments sidebar navigation for Admin only", () => {
  localStorage.setItem("user", JSON.stringify({ name: "Admin", role: "admin" }));
  const view = render(<MemoryRouter><AdminSidebar lang="EN" /></MemoryRouter>);
  expect(screen.getByRole("link", { name: "Payments" })).toHaveAttribute("href", "/admin/payments");
  view.unmount(); localStorage.setItem("user", JSON.stringify({ name: "Staff", role: "staff" }));
  render(<MemoryRouter><AdminSidebar lang="EN" /></MemoryRouter>);
  expect(screen.queryByRole("link", { name: "Payments" })).toBeNull();
});


it.each(["EN", "KH", "CN"])("uses the translated Payments workspace title in %s", (lang) => {
  render(<MemoryRouter initialEntries={["/admin/payments"]}><AdminTopbar lang={lang} setLang={vi.fn()} /></MemoryRouter>);
  expect(screen.getByRole("heading", { name: langData[lang].payments })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: langData[lang].adminCms })).toBeNull();
});

it.each(["failed", "declined"])("highlights sanitized gateway results for %s without empty metadata rows", async (status) => {
  const tx = langData.EN.adminPayments;
  detailOverrides = { status };
  open(); const dialog = await details();
  const result = within(dialog).getByRole("region", { name: tx.gatewayResult });
  expect(result).toHaveTextContent("HTTP Status403");
  expect(result).toHaveTextContent("Code21");
  expect(result).toHaveTextContent("End of API lifetime.");
  for (const label of [tx.paid_at, tx.cancelled_at, tx.closed_at, tx.gatewayTransaction, tx.gatewayReference, tx.notRecorded]) {
    expect(within(dialog).queryByText(label)).toBeNull();
  }
  expect(within(dialog).queryByText(tx.technicalDetails)).toBeNull();
});

it.each([
  ["approved", "paid_at"], ["failed", "failed_at"], ["declined", "failed_at"],
  ["cancelled", "cancelled_at"], ["expired", "expires_at"], ["pending", "expires_at"], ["processing", "expires_at"],
])("shows only meaningful %s lifecycle timestamps in the main section", async (status, key) => {
  const tx = langData.EN.adminPayments;
  detailOverrides = { status, updated_at: "2026-10-20T10:30:00Z", [key]: "2026-10-20T11:00:00Z", gateway_result: {} };
  open(); const dialog = await details();
  const lifecycle = within(dialog).getByRole("region", { name: tx.lifecycle });
  expect(within(lifecycle).getAllByRole("term").map((term) => term.textContent)).toEqual([tx.created_at, tx.updated_at, tx[key]]);
  expect(lifecycle.querySelectorAll("dd")[2]).not.toHaveTextContent("—");
  if (!["failed", "declined"].includes(status)) {
    expect(within(dialog).queryByRole("heading", { name: tx.gatewayResult })).toBeNull();
    expect(within(dialog).queryByText(tx.failureFallback)).toBeNull();
    expect(within(dialog).queryByText(tx.failureReason)).toBeNull();
  }
});

it.each(["EN", "KH", "CN"])("keeps technical metadata collapsed and exposes only explicit safe fields in %s", async (lang) => {
  const tx = langData[lang].adminPayments;
  detailOverrides = { status: "approved", gateway_transaction_id: "GW-123", gateway_reference: "SAFE-REF", closed_at: "2026-10-20T11:00:00Z", gateway_result: { http_status: 200 }, request_payload: { secret: "DO-NOT-RENDER" }, response_payload: { secret: "DO-NOT-RENDER" } };
  open(lang); const dialog = await details(lang);
  const summary = within(dialog).getByText(tx.technicalDetails);
  const technical = summary.closest("details");
  expect(technical).not.toHaveAttribute("open");
  fireEvent.click(summary);
  expect(technical).toHaveAttribute("open");
  expect(technical).toHaveTextContent("GW-123");
  expect(technical).toHaveTextContent("SAFE-REF");
  expect(technical).toHaveTextContent("200");
  expect(within(technical).getByText(tx.closed_at)).toBeInTheDocument();
  expect(within(dialog).getByRole("region", { name: tx.lifecycle })).not.toHaveTextContent(tx.closed_at);
  expect(dialog).not.toHaveTextContent("DO-NOT-RENDER");
  expect(dialog).not.toHaveTextContent(tx.notRecorded);
  expect(axios.post).not.toHaveBeenCalled(); expect(axios.put).not.toHaveBeenCalled(); expect(axios.delete).not.toHaveBeenCalled();
});

it("copies the current payment reference unchanged", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  open(); const dialog = await details();
  fireEvent.click(within(dialog).getByRole("button", { name: langData.EN.adminPayments.copyReference }));
  expect(writeText).toHaveBeenCalledExactlyOnceWith("BBS-REF-1");
  expect(await within(dialog).findByRole("status")).toHaveTextContent(langData.EN.adminPayments.copied);
  expect(axios.put).not.toHaveBeenCalled(); expect(axios.post).not.toHaveBeenCalled();
});

it("keeps View Order navigation on the payment's associated order", async () => {
  render(<MemoryRouter initialEntries={["/admin/payments"]}><Routes>
    <Route path="/admin/payments" element={<AdminPayments lang="EN" />} />
    <Route path="/admin/orders/:id/detail" element={<h1>Order destination</h1>} />
  </Routes></MemoryRouter>);
  const dialog = await details();
  fireEvent.click(within(dialog).getByRole("link", { name: langData.EN.adminPayments.viewOrder }));
  expect(await screen.findByRole("heading", { name: "Order destination" })).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).toBeNull();
});

it.each(["EN", "KH", "CN"])("explains PayWay code 21 before the unchanged technical result in %s", async (lang) => {
  const t = langData[lang], tx = t.adminPayments;
  detailOverrides = { id: 987, order: { ...payment().order, id: 987 }, request_payload: { secret: "PRIVATE-REQUEST" }, response_payload: { secret: "PRIVATE-RESPONSE" }, signature: "PRIVATE-SIGNATURE" };
  open(lang); const dialog = await details(lang);
  const explanation = within(dialog).getByRole("region", { name: tx.setupFailed });
  expect(explanation).toHaveTextContent(tx.failureReason);
  expect(explanation).toHaveTextContent(tx.apiAccessExpired);
  expect(explanation).toHaveTextContent(tx.apiAccessExpiredExplanation);
  expect(explanation).toHaveTextContent(tx.recommendedAction);
  expect(explanation).toHaveTextContent(tx.apiAccessExpiredAction);
  const gateway = within(dialog).getByRole("region", { name: tx.gatewayResult });
  expect(explanation.compareDocumentPosition(gateway) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(gateway).toHaveTextContent("403"); expect(gateway).toHaveTextContent("21");
  expect(gateway).toHaveTextContent("End of API lifetime.");
  const summary = within(dialog).getByRole("region", { name: tx.summary });
  expect(within(summary).getByText(tx.orderStatus).nextElementSibling).toHaveTextContent(t.paymentSimulatorStatus_pending);
  expect(within(dialog).getByRole("link", { name: tx.viewOrder })).toHaveAttribute("href", "/admin/orders/987/detail");
  expect(dialog).not.toHaveTextContent("PRIVATE-");
  expect(axios.post).not.toHaveBeenCalled(); expect(axios.put).not.toHaveBeenCalled(); expect(axios.delete).not.toHaveBeenCalled();
});

it.each(["EN", "KH", "CN"])("shows a safe generic explanation for an unrecognized failed payment in %s", async (lang) => {
  const tx = langData[lang].adminPayments;
  detailOverrides = { gateway_result: { http_status: 500 }, failure_message: "Payment failed in PayWay." };
  open(lang); const dialog = await details(lang);
  const explanation = within(dialog).getByRole("region", { name: tx.paymentFailed });
  expect(explanation).toHaveTextContent(tx.gatewayError);
  expect(explanation).toHaveTextContent("Payment failed in PayWay.");
  expect(explanation).toHaveTextContent(tx.gatewayErrorAction);
  expect(dialog).not.toHaveTextContent(tx.apiAccessExpired);
});

it("explains unknown declined payments without inventing a cause when safe details are absent", async () => {
  const tx = langData.EN.adminPayments;
  detailOverrides = { status: "declined", gateway_result: {}, failure_message: null };
  open(); const dialog = await details();
  const explanation = within(dialog).getByRole("region", { name: tx.paymentFailed });
  expect(explanation).toHaveTextContent(tx.gatewayError);
  expect(explanation).toHaveTextContent(tx.failureFallback);
  expect(explanation).toHaveTextContent(tx.gatewayErrorAction);
  expect(dialog).not.toHaveTextContent(tx.apiAccessExpired);
});

it.each(["failed", "declined", "approved", "pending", "processing"])("uses the responsive detail layout for %s without empty failure cards", async (status) => {
  const tx = langData.EN.adminPayments;
  detailOverrides = { status, gateway_reference: "SAFE-REF" };
  open(); const dialog = await details();
  const summary = within(dialog).getByRole("region", { name: tx.summary });
  const layout = summary.parentElement;
  expect(layout).toHaveClass("payment-detail-layout");
  expect(summary).toHaveClass("payment-detail-summary");
  const lifecycle = within(layout).getByRole("region", { name: tx.lifecycle });
  expect(lifecycle).toHaveClass("payment-detail-lifecycle");
  const failed = ["failed", "declined"].includes(status);
  expect(layout.classList.contains("has-failure")).toBe(failed);
  // DOM order remains the narrow-screen reading order; desktop uses grid areas.
  expect([...layout.children].map((section) => section.getAttribute("aria-labelledby"))).toEqual(failed
    ? ["payment-summary-title", "payment-failure-title", "payment-gateway-title", "payment-lifecycle-title"]
    : ["payment-summary-title", "payment-lifecycle-title"]);
  const technical = within(dialog).getByText(tx.technicalDetails).closest("details");
  expect(technical.parentElement).toBe(dialog);
  expect(technical).not.toHaveAttribute("open");
  expect(within(dialog).getByRole("button", { name: tx.copyReference }).closest("footer").parentElement).toBe(dialog);
});
