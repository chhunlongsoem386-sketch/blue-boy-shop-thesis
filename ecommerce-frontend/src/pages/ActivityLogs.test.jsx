// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { createElement } from "react";
import { cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import axios from "axios";
import { toast } from "react-toastify";
import ActivityLogs from "./ActivityLogs";
import langData from "../lang";

vi.mock("axios", () => ({ default: { get: vi.fn(), delete: vi.fn(), put: vi.fn() } }));
vi.mock("react-toastify", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); });

it.each(["EN", "KH", "CN"])("localizes account transitions and preserves actor/target history in %s", async lang => {
  const t = langData[lang];
  axios.get.mockResolvedValue({ data: ["deactivate", "reactivate"].map((action, index) => ({
    id: index + 1, action, admin_id: 1, target_user_id: 2,
    description: action === "deactivate" ? "Account state: active -> inactive" : "Account state: inactive -> active",
    admin: { id: 1, name: "Actor Admin", role: "admin" },
    target_user: { id: 2, name: "Preserved Staff", role: "staff" },
  })) });
  render(<ActivityLogs lang={lang} />);
  const list = within(screen.getByRole("table"));
  expect(await list.findAllByText(t.adminUserState.deactivateAudit)).toHaveLength(2);
  expect(list.getAllByText(t.adminUserState.reactivateAudit)).toHaveLength(2);
  expect(list.getAllByText("Preserved Staff")).toHaveLength(2);
  expect(list.getAllByText(t.adminUserState.active).length).toBeGreaterThan(0);
  expect(list.getAllByText(t.adminUserState.inactive).length).toBeGreaterThan(0);
  expect(axios.get).toHaveBeenCalledExactlyOnceWith("/activity-logs");
});

const t = langData.EN;
let logs;
let trashLogs;
const metric = name => screen.getByText(name, { selector: ".activity-log-summary-card span" }).closest("article");
const list = () => within(screen.getByRole("table"));
const row = action => screen.getByRole("table").querySelectorAll("tbody tr")[logs.findIndex(log => log.action === action)];
const start = async () => {
  render(<ActivityLogs lang="EN" />);
  await waitFor(() => expect(metric(t.totalLogs)).toHaveTextContent("4"));
};
beforeEach(() => {
  toast.mockImplementation((Content) => {
    const confirmation = render(createElement(Content, { closeToast: () => confirmation.unmount() }));
    return "test-confirmation";
  });
  const now = new Date();
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  logs = [
    { action: "deactivate", description: "Account state: active -> inactive" },
    { action: "reactivate", description: "Account state: inactive -> active" },
    { action: "role_change", description: "Changed role: staff -> admin" },
    { action: "check_order", description: "Checked order #152 (customer: Customer Example, phone: 012345678, total: $28.00)" },
  ].map((log, index) => ({ ...log, id: 101 + index, admin_id: 17, target_user_id: 29,
    admin: { id: 17, name: "Actor Admin", email: "admin@example.test", role: "admin" },
    target_user: { id: 29, name: "Preserved Staff", email: "staff@example.test", role: "staff" },
    created_at: (index === 3 ? yesterday : now).toISOString(),
  }));
  trashLogs = [{ ...logs[0], id: 201 }];
  axios.get.mockImplementation(async url => ({ data: url === "/activity-logs-trash" ? trashLogs : logs }));
  axios.delete.mockResolvedValue({ data: {} }); axios.put.mockResolvedValue({ data: {} });
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

it("keeps three compact metrics, removes duplicate context and moves count beside filters", async () => {
  await start();
  expect(document.querySelectorAll(".activity-log-summary-card")).toHaveLength(3);
  expect(metric(t.todaysActivity)).toHaveTextContent("3");
  expect(metric(t.distinctActionTypes)).toHaveTextContent("4");
  expect(screen.queryByText(t.showing)).toBeNull();
  expect(screen.queryByText(t.auditTrail)).toBeNull();
  expect(screen.queryByText(t.activityLogsDescription)).toBeNull();
  const filters = screen.getByRole("heading", { name: t.adminCustomersSearchFilters }).parentElement;
  expect(within(filters).getByRole("status")).toHaveTextContent(`4 ${t.logs}`);
  expect(list().getAllByRole("columnheader")).toHaveLength(5);
  expect(list().queryByRole("columnheader", { name: t.id })).toBeNull();
  expect(within(row("deactivate")).getByText("#101")).toBeInTheDocument();
  const actions = document.querySelector(".activity-logs-actions");
  expect(within(actions).getAllByRole("button")[0]).toHaveAccessibleName(t.refreshLogs);
  expect(within(actions).getByRole("button", { name: t.trash })).toHaveClass("btn-outline-secondary");
});

it.each(["check_order", "Customer Example", "admin@example.test", "staff@example.test", "17", "29"])("preserves search for %s without fetching or mutating logs", async query => {
  await start();
  fireEvent.change(screen.getByLabelText(t.search), { target: { value: query } });
  const count = ["check_order", "Customer Example"].includes(query) ? 1 : 4;
  expect(list().getAllByRole("row")).toHaveLength(count + 1);
  expect(screen.getByRole("status")).toHaveTextContent(`${count} / 4 ${t.logs}`);
  expect(metric(t.totalLogs)).toHaveTextContent("4");
  expect(axios.get).toHaveBeenCalledTimes(1);
  expect(axios.delete).not.toHaveBeenCalled(); expect(axios.put).not.toHaveBeenCalled();
});

it("preserves action filtering, clear filters and compact empty state", async () => {
  await start();
  fireEvent.change(screen.getByLabelText(t.action), { target: { value: "role_change" } });
  expect(list().getAllByRole("row")).toHaveLength(2);
  expect(screen.getByRole("status")).toHaveTextContent(`1 / 4 ${t.logs}`);
  fireEvent.change(screen.getByLabelText(t.search), { target: { value: "no match" } });
  expect(list().getByText(t.noActivityLogsFound)).toHaveAttribute("colspan", "5");
  fireEvent.click(screen.getByRole("button", { name: t.clearFilters }));
  expect(list().getAllByRole("row")).toHaveLength(5);
});

it("refreshes the current view and preserves the separate Trash view", async () => {
  await start();
  fireEvent.click(screen.getByRole("button", { name: t.refreshLogs }));
  await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByRole("button", { name: t.trash, exact: true }));
  await waitFor(() => expect(axios.get).toHaveBeenLastCalledWith("/activity-logs-trash"));
  expect(screen.getByRole("heading", { name: `${t.trash} ${t.activityLogs}` })).toBeInTheDocument();
  await waitFor(() => expect(metric(t.totalLogs)).toHaveTextContent("1"));
  fireEvent.click(screen.getByRole("button", { name: t.refreshLogs }));
  await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(4));
  expect(axios.get).toHaveBeenLastCalledWith("/activity-logs-trash");
  fireEvent.click(screen.getByRole("button", { name: t.activityLogs, exact: true }));
  await waitFor(() => expect(metric(t.totalLogs)).toHaveTextContent("4"));
  expect(axios.delete).not.toHaveBeenCalled(); expect(axios.put).not.toHaveBeenCalled();
});

it("retains actor, role-change/payment summaries, full details and local date/time", async () => {
  await start();
  const roleRow = within(row("role_change"));
  expect(roleRow.getByText(`${t.staff} -> ${t.admin}`, { selector: ".activity-log-audit-summary > strong" })).toBeInTheDocument();
  expect(roleRow.getByText("Actor Admin", { selector: ".activity-log-user-card strong" })).toBeInTheDocument();
  const paymentRow = row("check_order");
  expect(paymentRow.querySelector(".activity-log-action-badge")).toHaveTextContent(t.paymentCheckedAudit);
  expect(paymentRow.querySelector(".activity-log-audit-summary > strong")).toHaveTextContent("#152");
  const detail = paymentRow.querySelector("details");
  const summary = within(detail).getByText(t.viewDetails);
  expect(summary.querySelector(".bi-eye")).toBeInTheDocument();
  fireEvent.click(summary); expect(detail).toHaveAttribute("open");
  expect(detail).toHaveTextContent("Customer Example"); expect(detail).toHaveTextContent("$28.00");
  expect(detail).toHaveTextContent("#104");
  const date = new Date(logs[3].created_at);
  const stamp = paymentRow.querySelector("time");
  expect(stamp).toHaveAttribute("datetime", date.toISOString());
  expect(stamp).toHaveTextContent(date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }));
  expect(stamp).toHaveTextContent(date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }));
});

const confirmation = () => within(document.querySelector(".app-confirm-toast"));

it("uses custom confirmation, preserves Cancel and sends the existing trash request once", async () => {
  await start();
  const button = within(row("deactivate")).getByRole("button", { name: t.deleteData });
  expect(button).toHaveTextContent(t.trash);
  expect(button).toHaveClass("activity-log-maintenance-action");
  expect(button).not.toHaveClass("btn-outline-danger");
  fireEvent.click(button);
  expect(confirmation().getByText(t.deleteLogConfirm)).toBeInTheDocument();
  expect(confirmation().getByText(t.activityLogTrashMessage)).toBeInTheDocument();
  expect(confirmation().getByRole("button", { name: t.deleteData })).toHaveClass("app-confirm-delete");
  expect(document.querySelector(".app-confirm-delete .bi-trash")).toHaveAttribute("aria-hidden", "true");
  expect(confirmation().getByRole("button", { name: t.cancel })).toHaveClass("app-confirm-cancel");
  expect(window.confirm).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
  fireEvent.click(confirmation().getByRole("button", { name: t.cancel }));
  await waitFor(() => expect(button).toBeEnabled());
  expect(document.querySelector(".app-confirm-toast")).toBeNull();
  expect(metric(t.totalLogs)).toHaveTextContent("4");
  expect(axios.delete).not.toHaveBeenCalled();
  fireEvent.click(button);
  fireEvent.click(confirmation().getByRole("button", { name: t.deleteData }));
  await waitFor(() => expect(axios.delete).toHaveBeenCalledExactlyOnceWith("/activity-logs/101"));
  expect(window.confirm).not.toHaveBeenCalled();
  expect(toast.success).toHaveBeenCalledExactlyOnceWith(t.logDeleted);
  await waitFor(() => expect(metric(t.totalLogs)).toHaveTextContent("3"));
  expect(list().getAllByRole("row")).toHaveLength(4);
});

it("keeps mobile Trash and Trash-view restoration behavior", async () => {
  await start();
  const mobile = document.querySelector(".activity-log-mobile-card");
  fireEvent.click(within(mobile).getByRole("button", { name: t.deleteData }));
  fireEvent.click(confirmation().getByRole("button", { name: t.deleteData }));
  await waitFor(() => expect(axios.delete).toHaveBeenCalledExactlyOnceWith("/activity-logs/101"));
  fireEvent.click(screen.getByRole("button", { name: t.trash, exact: true }));
  await waitFor(() => expect(metric(t.totalLogs)).toHaveTextContent("1"));
  const restore = list().getByRole("button", { name: t.restore });
  window.confirm.mockReturnValueOnce(false);
  fireEvent.click(restore); expect(axios.put).not.toHaveBeenCalled();
  fireEvent.click(restore);
  await waitFor(() => expect(axios.put).toHaveBeenCalledExactlyOnceWith("/activity-logs/201/restore"));
  expect(window.confirm).toHaveBeenCalledWith(t.restoreLogConfirm);
  await waitFor(() => expect(metric(t.totalLogs)).toHaveTextContent("0"));
});

it("prevents duplicate confirmation and requests across desktop/mobile while trash is pending", async () => {
  let resolveDelete;
  axios.delete.mockImplementation(() => new Promise(resolve => { resolveDelete = resolve; }));
  await start();
  const desktop = within(row("deactivate")).getByRole("button", { name: t.deleteData });
  const mobile = within(document.querySelector(".activity-log-mobile-card")).getByRole("button", { name: t.deleteData });
  fireEvent.click(desktop);
  fireEvent.click(desktop); fireEvent.click(mobile);
  expect(toast).toHaveBeenCalledTimes(1);
  expect(desktop).toBeDisabled(); expect(mobile).toBeDisabled();
  fireEvent.click(confirmation().getByRole("button", { name: t.deleteData }));
  await waitFor(() => expect(axios.delete).toHaveBeenCalledTimes(1));
  fireEvent.click(desktop); fireEvent.click(mobile);
  expect(axios.delete).toHaveBeenCalledExactlyOnceWith("/activity-logs/101");
  expect(within(row("reactivate")).getByRole("button", { name: t.deleteData })).toBeEnabled();
  resolveDelete({ data: {} });
  await waitFor(() => expect(metric(t.totalLogs)).toHaveTextContent("3"));
});

it.each(["EN", "KH", "CN"])("localizes confirmation and safe failure feedback in %s", async lang => {
  const tx = langData[lang];
  axios.delete.mockRejectedValue({ response: { data: { message: "PRIVATE SERVER STACK TRACE" } } });
  render(<ActivityLogs lang={lang} />);
  const button = (await within(screen.getByRole("table")).findAllByRole("button", { name: tx.deleteData }))[0];
  fireEvent.click(button);
  expect(confirmation().getByText(tx.deleteLogConfirm)).toBeInTheDocument();
  expect(confirmation().getByText(tx.activityLogTrashMessage)).toBeInTheDocument();
  expect(confirmation().getByRole("button", { name: tx.cancel })).toBeInTheDocument();
  fireEvent.click(confirmation().getByRole("button", { name: tx.deleteData }));
  await waitFor(() => expect(toast.error).toHaveBeenCalledExactlyOnceWith(tx.failedToDeleteLog));
  expect(toast.error).not.toHaveBeenCalledWith(expect.stringContaining("PRIVATE"));
  expect(toast.success).not.toHaveBeenCalled();
  expect(button).toBeEnabled();
  expect(screen.getByRole("table").querySelectorAll("tbody tr")).toHaveLength(4);
  expect(window.confirm).not.toHaveBeenCalled();
  // Failure releases the guard so the Admin can explicitly try again.
  fireEvent.click(button);
  expect(document.querySelector(".app-confirm-toast")).toBeInTheDocument();
  fireEvent.click(confirmation().getByRole("button", { name: tx.cancel }));
  await waitFor(() => expect(button).toBeEnabled());
  expect(axios.delete).toHaveBeenCalledTimes(1);
});

const stockLog = (description = "Added 7 stock to variant #66 for product #50: Historical Belt (6 -> 13)") => ({
  id: 300, action: "add_product_stock", description,
  admin_id: 17, admin: { id: 17, name: "Actor Admin", email: "admin@example.test", role: "admin" },
});
const catalogProduct = () => ({ id: 50, name: "Renamed Current Belt", product_code: "BBS-AC-001", stock: 900,
  // The existing endpoint scopes variants under their product; product_id is omitted.
  variants: [{ id: 66, color: "Black", size: "30", variant_sku: "BBS-ACC-001-BLACK-30", stock_quantity: 900 }],
});
const startStock = async (product = catalogProduct(), log = stockLog(), lang = "EN") => {
  axios.get.mockImplementation(async url => {
    if (url === "/admin/products/50") {
      if (product instanceof Error) throw product;
      return { data: product };
    }
    return { data: [log] };
  });
  render(<ActivityLogs lang={lang} />);
  await waitFor(() => expect(document.querySelectorAll("tbody tr details")).toHaveLength(1));
  const detail = document.querySelector("tbody tr details");
  expect(axios.get).toHaveBeenCalledExactlyOnceWith("/activity-logs");
  fireEvent.click(detail.querySelector("summary"));
  await waitFor(() => expect(axios.get).toHaveBeenCalledWith("/admin/products/50"));
  return detail;
};

it.each(["EN", "KH", "CN"])("shows historical product and stock with explicitly current variant/code in %s", async lang => {
  const tx = langData[lang];
  const detail = await startStock(catalogProduct(), stockLog(), lang);
  expect(await within(detail).findByText(`Black · ${tx.size} 30`)).toBeInTheDocument();
  expect(within(detail).getByText("Historical Belt")).toBeInTheDocument();
  expect(detail).not.toHaveTextContent("Renamed Current Belt");
  expect(detail).toHaveTextContent(`${tx.productCodeSku}: BBS-AC-001`);
  expect(detail).toHaveTextContent(`${tx.variantSku}: BBS-ACC-001-BLACK-30`);
  expect(detail).toHaveTextContent(tx.activityVariantDetail.catalogNote);
  expect(detail).toHaveTextContent(`${tx.variantId} #66`);
  expect(detail).toHaveTextContent(`${tx.productId} #50`);
  expect(detail).toHaveTextContent("+7"); expect(detail).toHaveTextContent("6 → 13");
  expect(detail).not.toHaveTextContent("900");
  expect(detail.querySelector(".activity-stock-identities small")).toHaveTextContent(`${tx.productId} #50`);
  expect(axios.delete).not.toHaveBeenCalled(); expect(axios.put).not.toHaveBeenCalled();
});

it.each(["deleted variant", "deleted product", "network failure", "wrong product", "wrong variant"])("keeps historical references when %s is unavailable", async failure => {
  const product = failure === "deleted product" || failure === "network failure" ? new Error("unavailable") : catalogProduct();
  if (failure === "deleted variant") product.variants = [];
  if (failure === "wrong product") product.id = 51;
  if (failure === "wrong variant") product.variants[0].id = 67;
  const detail = await startStock(product);
  await waitFor(() => expect(within(detail).queryByText(t.loading)).toBeNull());
  expect(detail).toHaveTextContent(t.activityVariantDetail.unavailable);
  expect(detail).toHaveTextContent("Historical Belt"); expect(detail).toHaveTextContent(`${t.variantId} #66`);
  expect(detail).toHaveTextContent("6 → 13"); expect(detail).not.toHaveTextContent("Black");
});

it("preserves stock decrease and reason and never invents missing variant attributes", async () => {
  const product = catalogProduct(); product.variants[0] = { id: 66, size: "30", variant_sku: "ONLY-SIZE-SKU" };
  const log = { ...stockLog("Decreased 2 stock from variant #66 for product #50: Historical Belt (6 -> 4). Reason: damaged"), action: "adjust_product_stock" };
  const detail = await startStock(product, log);
  expect(await within(detail).findByText(`${t.size} 30`)).toBeInTheDocument();
  expect(detail).not.toHaveTextContent("Black"); expect(detail).toHaveTextContent("ONLY-SIZE-SKU");
  expect(detail).toHaveTextContent("-2"); expect(detail).toHaveTextContent("6 → 4"); expect(detail).toHaveTextContent("damaged");
});

it("does not add a Variant block to product-only stock logs", async () => {
  const detail = await startStock(catalogProduct(), stockLog("Added 7 stock to product #50: Historical Belt (6 -> 13)"));
  expect(await within(detail).findByText(`${t.productCodeSku}: BBS-AC-001`)).toBeInTheDocument();
  expect(within(detail).queryByText(t.variant, { selector: "dt" })).toBeNull();
  expect(detail).not.toHaveTextContent("BLACK-30");
});

it("shares one lazy read across desktop/mobile and repeated expansion", async () => {
  const detail = await startStock();
  await within(detail).findByText(`Black · ${t.size} 30`);
  fireEvent.click(detail.querySelector("summary"));
  fireEvent.click(detail.querySelector("summary"));
  const mobileDetail = document.querySelector(".activity-log-mobile-card details");
  fireEvent.click(mobileDetail.querySelector("summary"));
  expect(await within(mobileDetail).findByText(`Black · ${t.size} 30`)).toBeInTheDocument();
  expect(axios.get.mock.calls.filter(([url]) => url === "/admin/products/50")).toHaveLength(1);
});

it("does not fetch catalog information for account/payment events", async () => {
  await start();
  for (const summary of screen.getByRole("table").querySelectorAll("summary")) fireEvent.click(summary);
  expect(axios.get).toHaveBeenCalledExactlyOnceWith("/activity-logs");
  expect(document.querySelector(".activity-stock-details")).toBeNull();
});
