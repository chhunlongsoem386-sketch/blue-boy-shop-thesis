// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { buildReportTable, buildReportTabText, buildReportCsv, reportCsvFilename, downloadReportCsv } from "./adminReportExport";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });
describe("report export serialization", () => {
  it("uses explicit export text instead of stringifying a JSX cell", () => {
    const render = vi.fn(() => createElement("span", null, "Soem Chhunlong", createElement("span", null, "Admin")));
    const table = buildReportTable([{
      key: "user", label: "Recorded By", render,
      exportValue: (row) => row.role ? `${row.user} (${row.role})` : row.user || "-",
    }], [{ user: "Soem Chhunlong", role: "Admin" }, { user: "Dara Sok" }, { user: null }]);
    expect(table.rows).toEqual([["Soem Chhunlong (Admin)"], ["Dara Sok"], ["-"]]);
    expect(render).not.toHaveBeenCalled();
    expect(buildReportTabText(table)).toBe("Recorded By\nSoem Chhunlong (Admin)\nDara Sok\n-");
    expect(buildReportCsv(table)).toContain('"Soem Chhunlong (Admin)"');
    expect(buildReportCsv(table)).not.toContain("[object Object]");
  });
  it("uses visible columns and formatters only, never hidden fields or objects", () => {
    const table = buildReportTable([{ key: "name", label: "Name" }, { key: "amount", label: "Amount", render: (row) => `$${row.amount.toFixed(2)}` }], [{ name: "Shirt", amount: 28, secret: "DO NOT EXPORT", id: 999 }]);
    expect(table).toEqual({ headers: ["Name", "Amount"], rows: [["Shirt", "$28.00"]] });
    expect(buildReportTabText(table)).toBe("Name\tAmount\nShirt\t$28.00");
  });
  it("quotes commas, quotes, line breaks and preserves Khmer/Chinese with a BOM", () => {
    const csv = buildReportCsv({ headers: ["ឈ្មោះ", "名称"], rows: [['A, "B"\nC', "ខ្មែរ 中文"]] });
    expect(csv).toBe('\uFEFF"ឈ្មោះ","名称"\r\n"A, ""B""\nC","ខ្មែរ 中文"');
  });
  it("keeps TSV rectangular and protects spreadsheet formula-like user data", () => {
    const table = { headers: ["Name", "Note"], rows: [["A\tB\nC", '=HYPERLINK("bad")'], ["+CMD", "-"], ["@SUM(1)", "-5"]] };
    expect(buildReportTabText(table)).toBe('Name\tNote\nA B C\t\'=HYPERLINK("bad")\n\'+CMD\t-\n\'@SUM(1)\t-5');
    expect(buildReportCsv(table)).toContain('"\'=HYPERLINK(""bad"")"');
  });
  it.each([
    ["sales_daily", "daily-sales"], ["sales_monthly", "monthly-sales"], ["best_seller", "best-seller"],
    ["stock", "stock"], ["stock_in", "stock-in"], ["customer", "customer"], ["profit", "profit"],
  ])("uses a safe filename for %s and the active filter period", (report, slug) => {
    expect(reportCsvFilename(report, "2026-10-01", "2026-10-20")).toBe(`bbs-${slug}-report-2026-10-01-to-2026-10-20.csv`);
    expect(reportCsvFilename(report, "../../invalid", "", new Date(2026, 9, 20))).toBe(`bbs-${slug}-report-2026-10-20.csv`);
  });
  it("downloads a UTF-8 CSV blob and releases the object URL", () => {
    vi.useFakeTimers();
    const create = vi.fn(() => "blob:report");
    const revoke = vi.fn();
    vi.stubGlobal("URL", { createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () {
      expect(this.download).toBe("bbs-report.csv");
      expect(this.href).toBe("blob:report");
      expect(this.isConnected).toBe(true);
    });
    downloadReportCsv({ headers: ["Name"], rows: [["ខ្មែរ"]] }, "bbs-report.csv");
    expect(click).toHaveBeenCalledOnce();
    expect(create.mock.calls[0][0].type).toBe("text/csv;charset=utf-8");
    expect(document.querySelector("a[download]")).toBeNull();
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith("blob:report");
  });
});
