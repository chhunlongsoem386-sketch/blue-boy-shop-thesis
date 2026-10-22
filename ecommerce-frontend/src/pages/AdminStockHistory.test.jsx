// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import axios from "axios";
import langData from "../lang";
import AdminStockHistory from "./AdminStockHistory";

vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn(), patch: vi.fn() } }));
const base = { product_id: 1, product_name: "Black Shoes", product_sku: "BBS-CL-001", user_name: "Soem Chhunlong-III", purchase_cost: "50.00", created_at: "2026-10-03T11:52:00Z" };
const movements = [
  { ...base, id: 1, type: "sale", quantity_change: -1, stock_before: 4, stock_after: 3, order_id: 148, note: "Stock deducted for order #148: Black Shoes",
    variant: { variant_sku: "BBS-CL-001-Black-39", color: "Black", size: "39" } },
  { ...base, id: 2, type: "add_stock", quantity_change: 7, stock_before: 6, stock_after: 13, order_id: null, note: "Restocked from supplier", variant: null },
  { ...base, id: 3, type: "restore", quantity_change: 3, stock_before: 3, stock_after: 6, order_id: 147, note: "Restored", created_at: "2026-10-02T10:00:00Z", purchase_cost: null },
  { ...base, id: 4, product_id: 2, product_name: "Hat", product_sku: "HAT-2", type: "initial_stock", quantity_change: 10, stock_before: 0, stock_after: 10, created_at: "2026-10-01T10:00:00Z", note: "", user_name: null },
  { ...base, id: 5, type: "manual_adjustment", quantity_change: -2, stock_before: 6, stock_after: 4, note: "Damaged", created_at: "2026-10-01T11:00:00Z" },
];
beforeEach(() => { axios.get.mockResolvedValue({ data: movements }); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });
function page(lang = "EN") {
  return render(<MemoryRouter><Routes>
    <Route path="/" element={<AdminStockHistory lang={lang} />} />
    <Route path="/admin/inventory" element={<p>Inventory destination</p>} />
    <Route path="/admin/orders/148" element={<p>Order destination</p>} />
  </Routes></MemoryRouter>);
}
function dataRows() { return screen.getByRole("table").querySelectorAll("tbody > tr:not(.stock-history-expanded-row)"); }
function assertReadOnly() {
  for (const method of ["post", "put", "patch", "delete"]) expect(axios[method]).not.toHaveBeenCalled();
}

it.each(["EN", "KH", "CN"])("keeps audit values and localized compact headings in %s", async lang => {
  const t = langData[lang]; const { container } = page(lang);
  const table = await screen.findByRole("table");
  expect(screen.getByText(t.stockHistoryReadOnly)).toBeInTheDocument();
  expect(screen.queryByText(t.stockHistoryContext)).not.toBeInTheDocument();
  expect(screen.queryByText(t.stockHistoryTableHelp)).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: t.stockHistorySearchAndFilters })).toBeInTheDocument();
  expect([...container.querySelectorAll(".inventory-summary-card strong")].map(n => n.textContent)).toEqual(["5", "17", "1", "3"]);
  expect(within(table).getAllByRole("columnheader").map(n => n.textContent)).toEqual([
    t.dateTime, t.product, t.variant, t.stockHistoryMovement, t.change, t.stockHistoryLevel, t.user, t.stockHistoryReference, t.details,
  ]);
  const rows = dataRows(); const first = within(rows[0]);
  expect(first.getByText("BBS-CL-001")).toBeInTheDocument();
  expect(first.getByText(`Black · ${t.size} 39`)).toBeInTheDocument();
  expect(first.getByText(t.saleMovement)).toHaveClass("sale");
  expect(first.getByText("-1")).toHaveClass("negative");
  expect(first.getByLabelText(`${t.stockBefore} 4, ${t.stockAfter} 3`)).toHaveTextContent("4 → 3");
  expect(first.getByText("Soem Chhunlong-III")).toHaveAttribute("title", "Soem Chhunlong-III");
  expect(first.getByRole("link", { name: `${t.order} #148` })).toHaveAttribute("href", "/admin/orders/148");
  const locale = lang === "KH" ? "km-KH" : lang === "CN" ? "zh-CN" : "en-US";
  const date = new Date(base.created_at);
  expect(first.getByText(new Intl.DateTimeFormat(locale, { year: "numeric", month: "short", day: "2-digit" }).format(date))).toBeInTheDocument();
  expect(first.getByText(new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(date))).toBeInTheDocument();
  expect(within(rows[1]).getByText("+7")).toHaveClass("positive");
  expect(within(rows[1]).getByText(t.productLevelMovement)).toBeInTheDocument();
  expect(within(rows[1]).queryByRole("link")).not.toBeInTheDocument();
  for (const [index, label] of [[1, t.addStock], [2, t.restoreMovement], [3, t.initialStock], [4, t.manualAdjustment]]) {
    expect(within(rows[index]).getByText(label)).toBeInTheDocument();
  }
  fireEvent.click(first.getByRole("button", { name: t.details }));
  const detail = container.querySelector("#history-details-desktop-1");
  for (const value of ["BBS-CL-001-Black-39", "Black", "39", "$50.00", movements[0].note]) expect(within(detail).getByText(value, { exact: true })).toBeInTheDocument();
  expect(first.getByRole("button", { name: t.details })).toHaveAttribute("aria-expanded", "true");
  expect(detail.closest("td")).toHaveAttribute("colspan", "9");
  assertReadOnly();
});

it("opens one details panel across desktop/mobile and preserves missing-value fallbacks", async () => {
  const { container } = page(); await screen.findByRole("table");
  fireEvent.click(within(dataRows()[0]).getByRole("button", { name: "Details" }));
  fireEvent.click(within(dataRows()[2]).getByRole("button", { name: "Details" }));
  expect(container.querySelectorAll(".stock-history-audit-details")).toHaveLength(1);
  expect(container.querySelector("#history-details-desktop-1")).toBeNull();
  expect(within(container.querySelector("#history-details-desktop-3")).getByText(langData.EN.notRecorded)).toBeInTheDocument();
  const mobile = container.querySelectorAll(".stock-history-mobile-card")[0];
  expect(within(mobile).getByText("Soem Chhunlong-III")).toBeInTheDocument();
  expect(within(mobile).getByRole("link", { name: "Order #148" })).toHaveAttribute("href", "/admin/orders/148");
  fireEvent.click(within(mobile).getByRole("button", { name: "Details" }));
  expect(container.querySelectorAll(".stock-history-audit-details")).toHaveLength(1);
  expect(within(mobile).getByText(movements[0].note)).toBeInTheDocument();
  fireEvent.click(within(mobile).getByRole("button", { name: "Details" }));
  expect(container.querySelector(".stock-history-audit-details")).toBeNull();
  fireEvent.click(within(dataRows()[3]).getByRole("button", { name: "Details" }));
  expect(screen.getByText(langData.EN.noRemark)).toBeInTheDocument();
  assertReadOnly();
});

it("preserves search, movement/product/date filters and Clear Filters without refetching", async () => {
  page(); await screen.findByRole("table"); const t = langData.EN;
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Black-39" } });
  expect(dataRows()).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: t.clearFilters }));
  fireEvent.change(screen.getByRole("combobox", { name: t.movementType }), { target: { value: "add_stock" } });
  expect(dataRows()).toHaveLength(1); expect(dataRows()[0]).toHaveTextContent("+7");
  fireEvent.click(screen.getByRole("button", { name: t.clearFilters }));
  fireEvent.change(screen.getByRole("combobox", { name: t.product }), { target: { value: "2" } });
  expect(dataRows()).toHaveLength(1); expect(dataRows()[0]).toHaveTextContent("Hat");
  fireEvent.click(screen.getByRole("button", { name: t.clearFilters }));
  fireEvent.change(screen.getByLabelText(t.dateFrom), { target: { value: "2026-10-02" } });
  fireEvent.change(screen.getByLabelText(t.dateTo), { target: { value: "2026-10-02" } });
  expect(dataRows()).toHaveLength(1); expect(dataRows()[0]).toHaveTextContent("+3");
  fireEvent.click(screen.getByRole("button", { name: t.clearFilters }));
  expect(dataRows()).toHaveLength(5);
  expect(screen.getByLabelText(t.dateFrom)).toHaveValue(""); expect(screen.getByLabelText(t.dateTo)).toHaveValue("");
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "not-a-real-product" } });
  expect(screen.getByText(t.noStockMovementsFound)).toBeInTheDocument();
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(axios.get).toHaveBeenCalledExactlyOnceWith("/admin/stock-movements");
  assertReadOnly();
});

it("refreshes through the same GET and keeps Inventory navigation", async () => {
  page(); await screen.findByRole("table");
  fireEvent.click(screen.getByRole("button", { name: langData.EN.refreshData }));
  await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(2)); await screen.findByRole("table");
  fireEvent.click(screen.getByRole("link", { name: langData.EN.inventory }));
  expect(screen.getByText("Inventory destination")).toBeInTheDocument(); assertReadOnly();
});

it("retains actual order navigation", async () => {
  page(); await screen.findByRole("table");
  fireEvent.click(within(dataRows()[0]).getByRole("link", { name: "Order #148" }));
  expect(screen.getByText("Order destination")).toBeInTheDocument(); assertReadOnly();
});
