// Only the selected report's visible columns are serialized; never raw row objects.
export function buildReportTable(columns, rows) {
  const text = (value) => value == null ? "-" : String(value);
  return {
    headers: columns.map((column) => text(column.label)),
    rows: rows.map((row) => columns.map((column) =>
      text(column.exportValue ? column.exportValue(row) : column.render ? column.render(row) : row[column.key] ?? "-")
    )),
  };
}

// Treat user-entered names/notes as text when pasted/opened in a spreadsheet.
const spreadsheetText = (value) => /^\s*(?:[=+@]|-(?!\d|\s*$))/.test(value) ? `'${value}` : value;
export function buildReportTabText(table) {
  return [table.headers, ...table.rows].map((row) => row.map((value) =>
    spreadsheetText(value.replace(/[\t\r\n]+/g, " "))
  ).join("\t")).join("\n");
}

export function buildReportCsv(table) {
  return "\uFEFF" + [table.headers, ...table.rows].map((row) => row.map((value) =>
    `"${spreadsheetText(value).replace(/"/g, '""')}"`
  ).join(",")).join("\r\n");
}

const reportSlugs = {
  sales_daily: "daily-sales", sales_monthly: "monthly-sales", best_seller: "best-seller",
  stock: "stock", stock_in: "stock-in", customer: "customer", profit: "profit",
};
export function reportCsvFilename(report, from, to, now = new Date()) {
  const safeDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value || "") ? value : "";
  const period = [safeDate(from), safeDate(to)].filter(Boolean).join("-to-");
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return `bbs-${reportSlugs[report] || "report"}-report-${period || today}.csv`;
}

export function downloadReportCsv(table, filename) {
  const blob = new Blob([buildReportCsv(table)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  try {
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    // Allow the browser to consume the download before releasing its object URL.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
