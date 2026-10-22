// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import axios from "axios";
import AdminReports from "./AdminReports";
import langData from "../lang";
import { downloadReportCsv } from "../utils/adminReportExport";

vi.mock("../utils/adminReportExport", async (importOriginal) => ({ ...await importOriginal(), downloadReportCsv: vi.fn() }));

vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
const variant = { id: 11, variant_sku: "SHIRT-B-M", color: "Blue", size: "M", stock_quantity: 7, purchase_cost: 10, selling_price: 40, is_active: true };
const products = [{ id: 1, name: "Shirt", product_code: "SHIRT", category_id: 1, category: { name: "Clothing" }, variants: [variant], is_active: true }];
const item = { product_id: 1, product_variant_id: 11, product_name: "Shirt", product_code: "SHIRT", quantity: 2, price: 40, original_unit_price: 50, line_discount_amount: 20, variant };
const orders = [
  { id: 1, user_id: 3, customer_name: "Alice", customer_email: "alice@example.com", status: "completed", order_type: "online", created_at: "2026-10-01T04:00:00Z", payment_method: "ABA", subtotal_amount: 80, discount_amount: 5, total_amount: 75, items: [item] },
  { id: 2, user_id: 4, customer_name: "Bob", status: "completed", order_type: "walk_in", created_at: "2026-10-01T05:00:00Z", payment_method: "Cash", subtotal_amount: 40, discount_amount: 0, total_amount: 40, items: [{ ...item, quantity: 1, line_discount_amount: 10 }] },
  { id: 3, user_id: 5, customer_name: "Pending Customer", status: "pending", created_at: "2026-10-02T04:00:00Z", total_amount: 999, items: [item] },
];
const movements = [
  { id: 1, product_id: 1, product_variant_id: 11, product_name: "Shirt", product_sku: "SHIRT", variant, type: "add_stock", quantity_change: 5, purchase_cost: 10, stock_before: 2, stock_after: 7, created_at: "2026-10-01T04:00:00Z", user_name: "Admin", note: "Delivery" },
  { id: 2, order_id: 1, product_id: 1, product_variant_id: 11, product_name: "Shirt", variant, type: "sale", quantity_change: -2, purchase_cost: 10, created_at: "2026-10-01T04:00:00Z" },
  { id: 3, order_id: 2, product_id: 1, product_name: "Legacy Shirt", type: "sale", quantity_change: -1, purchase_cost: null, created_at: "2026-10-01T05:00:00Z" },
];
let data;
const tableRows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);
const cells = (row) => within(row).getAllByRole("cell").map((cell) => cell.textContent);
const metric = (label) => within(document.querySelector(".admin-reports-summary-grid")).getByText(label).closest("article");
const selectReport = (label) => fireEvent.click(within(screen.getByRole("navigation")).getByRole("button", { name: label }));
async function show(lang = "EN") {
  const view = render(<AdminReports lang={lang} />);
  await screen.findByRole("navigation");
  return view;
}

beforeEach(() => {
  data = { "/orders": orders, "/products": products, "/categories": [{ id: 1, name: "Clothing" }, { id: 2, name: "Shoes" }], "/admin/customers": [], "/admin/stock-movements": movements };
  axios.get.mockImplementation((url) => Promise.resolve({ data: data[url] }));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("AdminReports compact UI", () => {
  it.each(["EN", "KH", "CN"])("uses one selector, one report heading and preserved discount help in %s", async (lang) => {
    const t = langData[lang];
    await show(lang);
    expect(within(screen.getByRole("navigation", { name: t.reports })).getAllByRole("button")).toHaveLength(7);
    expect(screen.getAllByRole("heading", { name: t.salesDailyReport })).toHaveLength(1);
    expect(screen.queryByText(t.reportsDescription)).not.toBeInTheDocument();
    expect(document.querySelector(".admin-reports-nav-group")).toBeNull();
    expect(document.querySelector(".admin-panel-kicker")).toBeNull();
    const help = screen.getByText(t.adminReportsDiscountHelp).closest("details");
    expect(help).not.toHaveAttribute("open");
    expect(within(help).getByText(t.salesReportSchemaNote)).toBeInTheDocument();
    fireEvent.click(screen.getByText(t.adminReportsDiscountHelp));
    expect(help).toHaveAttribute("open");
    expect(metric(t.grossSales)).toHaveTextContent("$150.00");
    expect(metric(t.netSales)).toHaveTextContent("$115.00");
    expect(within(screen.getByRole("table")).getAllByRole("columnheader")).toHaveLength(10);
    const reports = [
      [t.adminReportsDaily, t.salesDailyReport, 10], [t.adminReportsMonthly, t.salesMonthlyReport, 10],
      [t.adminReportsBestSeller, t.bestSellerProduct, 7], [t.stock, t.stockReport, 12],
      [t.adminReportsStockIn, t.purchaseStockInReport, 13], [t.customers, t.customerReport, 8], [t.profit, t.profitReport, 9],
    ];
    for (const [label, title, columns] of reports) {
      selectReport(label);
      expect(within(screen.getByRole("navigation")).getByRole("button", { name: label })).toHaveAttribute("aria-pressed", "true");
      expect(within(screen.getByRole("navigation")).getAllByRole("button", { pressed: true })).toHaveLength(1);
      expect(screen.getAllByRole("heading", { name: title })).toHaveLength(1);
      expect(within(screen.getByRole("table")).getAllByRole("columnheader")).toHaveLength(columns);
      expect(document.querySelectorAll(".admin-reports-summary-card")).toHaveLength(4);
    }
    expect(screen.getByText(t.profitReliabilityNote)).toBeInTheDocument();
    expect(metric(t.revenue)).toHaveTextContent("$80.00");
    expect(metric(t.cost)).toHaveTextContent("$20.00");
    expect(metric(t.profit)).toHaveTextContent("$60.00");
    expect(metric(t.unavailableRecords)).toHaveTextContent("1");
  });

  it("preserves daily/monthly snapshots, discounts, channel sales, payments and items", async () => {
    await show();
    const expected = ["2", "3", "$150.00", "$30.00", "$5.00", "$115.00", "$75.00", "$40.00", "ABA: 1, Cash: 1"];
    expect(cells(tableRows()[0]).slice(1)).toEqual(expected);
    selectReport(langData.EN.adminReportsMonthly);
    expect(cells(tableRows()[0]).slice(1)).toEqual(expected);
    expect(metric(langData.EN.orders)).toHaveTextContent("2");
    expect(metric(langData.EN.itemsSold)).toHaveTextContent("3");
  });

  it("keeps search/date/status/category filters, conditional fields and Clear", async () => {
    const t = langData.EN;
    await show();
    fireEvent.change(screen.getByLabelText(t.search), { target: { value: "Alice" } });
    expect(cells(tableRows()[0]).slice(1, 3)).toEqual(["1", "2"]);
    fireEvent.change(screen.getByLabelText(t.dateFrom), { target: { value: "2026-10-02" } });
    expect(screen.getByText(t.noReportData)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.clearFilters }));
    fireEvent.change(screen.getByLabelText(t.dateTo), { target: { value: "2026-09-30" } });
    expect(screen.getByText(t.noReportData)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.clearFilters }));
    fireEvent.change(screen.getByLabelText(t.status), { target: { value: "pending" } });
    expect(screen.getByText(t.noReportData)).toBeInTheDocument();
    selectReport(t.customers);
    expect(tableRows()).toHaveLength(1);
    expect(cells(tableRows()[0])[0]).toBe("Pending Customer");
    fireEvent.click(screen.getByRole("button", { name: t.clearFilters }));
    expect(tableRows()).toHaveLength(3);
    selectReport(t.stock);
    expect(screen.queryByLabelText(t.dateFrom)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(t.status)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(t.category), { target: { value: "2" } });
    expect(screen.getByText(t.noReportData)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.clearFilters }));
    expect(tableRows()).toHaveLength(1);
    expect(metric(t.totalStock)).toHaveTextContent("7");
    selectReport(t.adminReportsStockIn);
    expect(screen.getByLabelText(t.dateFrom)).toBeInTheDocument();
    expect(metric(t.quantityAdded)).toHaveTextContent("5");
    expect(metric(t.totalPurchaseCost)).toHaveTextContent("$50.00");
    expect(cells(tableRows()[0])).toContain("Delivery");
    selectReport(t.adminReportsBestSeller);
    expect(metric(t.unitsSold)).toHaveTextContent("3");
    expect(metric(t.revenue)).toHaveTextContent("$120.00");
  });

  it.each([
    ["EN", "Stock Items"],
    ["KH", "មុខទំនិញក្នុងស្តុក"],
    ["CN", "库存项目"],
  ])("labels mixed stock entries and preserves filtered totals across pagination in %s", async (lang, label) => {
    const t = langData[lang];
    data["/products"] = [
      { ...products[0], variants: Array.from({ length: 11 }, (_, i) => ({ ...variant, id: 11 + i, variant_sku: `SHIRT-${i}` })) },
      { id: 2, name: "Plain Shoe", product_code: "SHOE", category_id: 2, category: { name: "Shoes" }, variants: [], stock: 3, is_active: true },
    ];
    await show(lang);
    selectReport(t.stock);
    const count = () => metric(label).querySelector("strong").textContent;
    expect(count()).toBe("12");
    expect(tableRows()).toHaveLength(10);
    fireEvent.click(screen.getByRole("button", { name: t.next }));
    expect(tableRows()).toHaveLength(2);
    expect(count()).toBe("12");

    fireEvent.change(screen.getByLabelText(t.search), { target: { value: "Shirt" } });
    expect(count()).toBe("11");
    fireEvent.click(screen.getByRole("button", { name: t.clearFilters }));
    expect(count()).toBe("12");
    fireEvent.change(screen.getByLabelText(t.category), { target: { value: "2" } });
    expect(count()).toBe("1");
    expect(tableRows()).toHaveLength(1);
    expect(within(tableRows()[0]).getByText("Plain Shoe")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.clearFilters }));
    expect(count()).toBe("12");
  });

  it("preserves ten-row pagination, sorting and refresh without writes", async () => {
    const t = langData.EN;
    data["/orders"] = Array.from({ length: 13 }, (_, i) => ({ ...orders[0], id: i + 1, created_at: `2026-10-${String(i + 1).padStart(2, "0")}T04:00:00Z` }));
    await show();
    expect(tableRows()).toHaveLength(10);
    expect(screen.getByText("Showing 10 of 13 rows")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t.previous })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: t.next }));
    expect(tableRows()).toHaveLength(3);
    expect(screen.getByRole("button", { name: t.next })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: t.previous }));
    const firstDate = cells(tableRows()[0])[0];
    fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: t.date }));
    fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: t.date }));
    expect(cells(tableRows()[0])[0]).not.toBe(firstDate);
    fireEvent.click(screen.getByRole("button", { name: t.refreshData }));
    await screen.findByRole("table");
    expect(axios.get).toHaveBeenCalledTimes(10);
    expect(axios.get.mock.calls.map(([url]) => url)).toEqual([...Object.keys(data), ...Object.keys(data)]);
    expect(axios.post).not.toHaveBeenCalled();
    expect(axios.put).not.toHaveBeenCalled();
    expect(axios.delete).not.toHaveBeenCalled();
  });
});


describe("Admin report actions", () => {
  const installBrowserActions = () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    vi.spyOn(window, "print").mockImplementation(() => {});
    return writeText;
  };
  it.each([
    ["EN", "Recorded By"], ["KH", "កត់ត្រាដោយ"], ["CN", "记录人"],
  ])("renders recorder roles and exports plain localized text in %s", async (lang, heading) => {
    const t = langData[lang];
    const writeText = installBrowserActions();
    const actors = [
      ["Soem Chhunlong", "admin"], ["Dara Sok", "staff"], ["Customer Recorder", "customer"],
      ["Missing Role", null], [null, null], ["Legacy Recorder", "legacy"], [null, "admin"],
    ];
    data["/admin/stock-movements"] = actors.map(([user_name, user_role], i) => ({
      ...movements[0], id: i + 1, user_name, user_role,
      created_at: `2026-10-${String(i + 1).padStart(2, "0")}T04:00:00Z`,
    }));
    await show(lang);
    selectReport(t.adminReportsStockIn);
    expect(screen.getByRole("columnheader", { name: heading })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: t.user })).not.toBeInTheDocument();
    for (const [name, role] of actors.filter(([name]) => name)) {
      const cell = within(screen.getByRole("table")).getByText(name).closest("td");
      if (["admin", "staff", "customer"].includes(role)) {
        expect(within(cell).getByText(t[role])).toHaveClass("admin-users-role-badge", role);
      } else {
        expect(cell.textContent).toBe(name);
        expect(cell.querySelector(".admin-users-role-badge")).toBeNull();
      }
    }
    const actorCells = tableRows().map((row) => within(row).getAllByRole("cell")[11]);
    expect(actorCells.filter((cell) => cell.textContent === "-")).toHaveLength(2);
    expect(document.querySelectorAll(".admin-reports-mobile-list .admin-users-role-badge")).toHaveLength(3);

    const expected = ["-", "Legacy Recorder", "-", "Missing Role", `Customer Recorder (${t.customer})`, `Dara Sok (${t.staff})`, `Soem Chhunlong (${t.admin})`];
    fireEvent.click(screen.getByRole("button", { name: t.adminReportsCopyTable }));
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    const copied = writeText.mock.lastCall[0].split("\n").map((line) => line.split("\t")[11]);
    expect(copied).toEqual([heading, ...expected]);
    fireEvent.click(screen.getByRole("button", { name: t.adminReportsExportCsv }));
    expect(downloadReportCsv.mock.lastCall[0].headers[11]).toBe(heading);
    expect(downloadReportCsv.mock.lastCall[0].rows.map((row) => row[11])).toEqual(expected);
    fireEvent.click(screen.getByRole("button", { name: t.adminReportsPrintA4 }));
    const print = document.querySelector(".bbs-report-print");
    expect([...print.querySelectorAll("tbody tr")].map((row) => row.cells[11].textContent)).toEqual(expected);
    expect(print.textContent).not.toContain("[object Object]");
    expect(print.querySelector(".admin-users-role-badge")).toBeNull();
  });

  it("preserves Stock-In recorder search, filters, sorting, pagination and export row selection", async () => {
    const t = langData.EN;
    const writeText = installBrowserActions();
    data["/admin/stock-movements"] = Array.from({ length: 13 }, (_, i) => ({
      ...movements[0], id: i + 1, user_name: `Recorder ${String(i + 1).padStart(2, "0")}`, user_role: "staff",
      created_at: `2026-10-${String(i + 1).padStart(2, "0")}T04:00:00Z`,
    }));
    await show();
    selectReport(t.adminReportsStockIn);
    expect(tableRows()).toHaveLength(10);
    expect(metric(t.stockInRecords)).toHaveTextContent("13");
    expect(metric(t.quantityAdded)).toHaveTextContent("65");
    expect(metric(t.totalPurchaseCost)).toHaveTextContent("$650.00");
    fireEvent.click(screen.getByRole("button", { name: t.next }));
    expect(tableRows()).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: t.adminReportsCopyTable }));
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    expect(writeText.mock.lastCall[0].split("\n")).toHaveLength(14);
    fireEvent.click(screen.getByRole("button", { name: t.previous }));
    const sort = within(screen.getByRole("table")).getByRole("button", { name: t.recordedBy });
    fireEvent.click(sort);
    expect(cells(tableRows()[0])[11]).toContain("Recorder 13");
    fireEvent.click(sort);
    expect(cells(tableRows()[0])[11]).toContain("Recorder 01");
    fireEvent.change(screen.getByLabelText(t.search), { target: { value: "Recorder 05" } });
    expect(tableRows()).toHaveLength(1);
    expect(metric(t.stockInRecords)).toHaveTextContent("1");
    fireEvent.change(screen.getByLabelText(t.category), { target: { value: "2" } });
    expect(screen.getByText(t.noReportData)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.clearFilters }));
    fireEvent.change(screen.getByLabelText(t.dateFrom), { target: { value: "2026-10-12" } });
    expect(tableRows()).toHaveLength(2);
    expect(metric(t.stockInRecords)).toHaveTextContent("2");
    expect(axios.get).toHaveBeenCalledTimes(5);
    expect(axios.post).not.toHaveBeenCalled();
    expect(axios.put).not.toHaveBeenCalled();
    expect(axios.delete).not.toHaveBeenCalled();
  });

  it.each(["EN", "KH", "CN"])("copies, exports and prints every active report in %s", async (lang) => {
    const t = langData[lang];
    const writeText = installBrowserActions();
    await show(lang);
    const reports = [
      [t.adminReportsDaily, t.salesDailyReport, "daily-sales"], [t.adminReportsMonthly, t.salesMonthlyReport, "monthly-sales"],
      [t.adminReportsBestSeller, t.bestSellerProduct, "best-seller"], [t.stock, t.stockReport, "stock"],
      [t.adminReportsStockIn, t.purchaseStockInReport, "stock-in"], [t.customers, t.customerReport, "customer"], [t.profit, t.profitReport, "profit"],
    ];
    for (const [label, title, slug] of reports) {
      selectReport(label);
      const headers = within(screen.getByRole("table")).getAllByRole("columnheader").map((cell) => cell.textContent);
      const expectedRows = tableRows().map(cells);
      const expectedKpis = [...document.querySelectorAll(".admin-reports-summary-card")].map((card) => card.textContent);
      fireEvent.click(screen.getByRole("button", { name: t.adminReportsCopyTable }));
      await screen.findByRole("status");
      expect(screen.getByRole("status")).toHaveTextContent(t.adminReportsCopied);
      expect(writeText.mock.lastCall[0]).toBe([headers, ...expectedRows].map((row) => row.join("\t")).join("\n"));
      fireEvent.click(screen.getByRole("button", { name: t.adminReportsExportCsv }));
      expect(downloadReportCsv.mock.lastCall[0]).toEqual({ headers, rows: expectedRows });
      expect(downloadReportCsv.mock.lastCall[1]).toMatch(new RegExp(`^bbs-${slug}-report-\\d{4}-\\d{2}-\\d{2}\\.csv$`));
      fireEvent.click(screen.getByRole("button", { name: t.adminReportsPrintA4 }));
      const print = document.querySelector("body > .bbs-report-print");
      expect(print.querySelector("h1")).toHaveTextContent(title);
      expect(print.textContent).toContain(t.blueBoyShop);
      expect(print.textContent).toContain(t.adminReportsGenerated);
      expect(print.querySelectorAll("tbody tr")).toHaveLength(expectedRows.length);
      expect([...print.querySelectorAll("tbody tr")].map((row) => [...row.cells].map((cell) => cell.textContent))).toEqual(expectedRows);
      expect([...print.querySelectorAll(".bbs-report-print-kpis > div")].map((card) => card.textContent)).toEqual(expectedKpis);
      expect(print.querySelector("button, nav, input, .admin-reports-pagination")).toBeNull();
      expect(print.querySelector(".bbs-report-print-filters")).toBeNull();
      expect(document.querySelector(".admin-report-actions")).toHaveClass("no-print");
      fireEvent(window, new Event("afterprint"));
      expect(document.querySelector(".bbs-report-print")).toBeNull();
    }
    expect(window.print).toHaveBeenCalledTimes(7);
    expect(axios.get).toHaveBeenCalledTimes(5);
    expect(axios.post).not.toHaveBeenCalled();
  });

  it("uses all filtered rows in current sort order on page two, with active filters in print", async () => {
    const t = langData.EN;
    const writeText = installBrowserActions();
    data["/orders"] = Array.from({ length: 15 }, (_, i) => ({ ...orders[0], id: i + 1, created_at: `2026-10-${String(i + 1).padStart(2, "0")}T04:00:00Z` }));
    await show();
    fireEvent.change(screen.getByLabelText(t.dateFrom), { target: { value: "2026-10-03" } });
    fireEvent.change(screen.getByLabelText(t.dateTo), { target: { value: "2026-10-15" } });
    fireEvent.change(screen.getByLabelText(t.search), { target: { value: "Alice" } });
    fireEvent.change(screen.getByLabelText(t.status), { target: { value: "completed" } });
    fireEvent.click(screen.getByRole("button", { name: t.next }));
    expect(tableRows()).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: t.adminReportsCopyTable }));
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    expect(writeText.mock.lastCall[0].split("\n")).toHaveLength(14);
    fireEvent.click(screen.getByRole("button", { name: t.adminReportsExportCsv }));
    const [table, filename] = downloadReportCsv.mock.lastCall;
    expect(table.rows).toHaveLength(13);
    expect(table.rows[0][0]).toContain("15");
    expect(table.rows[12][0]).toContain("03");
    expect(filename).toBe("bbs-daily-sales-report-2026-10-03-to-2026-10-15.csv");
    fireEvent.click(screen.getByRole("button", { name: t.adminReportsPrintA4 }));
    const print = document.querySelector(".bbs-report-print");
    expect(print.querySelectorAll("tbody tr")).toHaveLength(13);
    const filters = print.querySelector(".bbs-report-print-filters");
    for (const text of [t.dateFrom, t.dateTo, t.status, t.completed, t.search, "Alice"]) expect(filters.textContent).toContain(text);
    expect(print.textContent).toContain(t.salesReportSchemaNote);
    expect(axios.get).toHaveBeenCalledTimes(5);
  });

  it("shows a safe failure for rejected or unavailable clipboard, without exception details", async () => {
    const writeText = installBrowserActions();
    writeText.mockRejectedValueOnce(new Error("private exception details"));
    await show();
    fireEvent.click(screen.getByRole("button", { name: langData.EN.adminReportsCopyTable }));
    expect(await screen.findByRole("status")).toHaveTextContent(langData.EN.adminReportsCopyFailed);
    expect(document.body).not.toHaveTextContent("private exception details");
    vi.stubGlobal("navigator", {});
    fireEvent.click(screen.getByRole("button", { name: langData.EN.adminReportsCopyTable }));
    await waitFor(() => expect(screen.getByRole("button", { name: langData.EN.adminReportsCopyTable })).toBeEnabled());
    expect(screen.getByRole("status")).toHaveTextContent(langData.EN.adminReportsCopyFailed);
  });
});
