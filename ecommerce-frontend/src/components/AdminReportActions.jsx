import { useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { buildReportTable, buildReportTabText, downloadReportCsv, reportCsvFilename } from "../utils/adminReportExport";
import "./admin-report-actions.css";

export default function AdminReportActions({ report, title, columns, rows, summaries, filters, dateFrom, dateTo, note, lang, t }) {
  const [feedback, setFeedback] = useState("");
  const [copying, setCopying] = useState(false);
  const [printReport, setPrintReport] = useState(null);
  const mounted = useRef(true);
  const inFlight = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const finishPrint = () => setPrintReport(null);
    window.addEventListener("afterprint", finishPrint);
    return () => {
      mounted.current = false;
      window.removeEventListener("afterprint", finishPrint);
    };
  }, []);
  useEffect(() => {
    if (!feedback) return;
    const timeout = setTimeout(() => setFeedback(""), 4000);
    return () => clearTimeout(timeout);
  }, [feedback]);

  const copy = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setCopying(true);
    setFeedback("");
    try {
      await navigator.clipboard.writeText(buildReportTabText(buildReportTable(columns, rows)));
      if (mounted.current) setFeedback(t.adminReportsCopied);
    } catch {
      if (mounted.current) setFeedback(t.adminReportsCopyFailed);
    } finally {
      inFlight.current = false;
      if (mounted.current) setCopying(false);
    }
  };
  const csv = () => {
    setFeedback("");
    try {
      downloadReportCsv(buildReportTable(columns, rows), reportCsvFilename(report, dateFrom, dateTo));
    } catch {
      setFeedback(t.adminReportsExportFailed);
    }
  };
  const print = () => {
    setFeedback("");
    try {
      const generated = new Date().toLocaleString(lang === "KH" ? "km-KH" : lang === "CN" ? "zh-CN" : "en-US");
      // Commit the complete snapshot before the synchronous browser print call.
      flushSync(() => setPrintReport({ ...buildReportTable(columns, rows), generated, title, summaries, filters, note }));
      window.print();
    } catch {
      setPrintReport(null);
      setFeedback(t.adminReportsPrintFailed);
    }
  };

  return <>
    <div className="admin-report-actions no-print">
      <div className="admin-report-action-buttons">
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={copy} disabled={copying}>
          <i className="bi bi-copy" aria-hidden="true" />{t.adminReportsCopyTable}
        </button>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={csv}>
          <i className="bi bi-file-earmark-spreadsheet" aria-hidden="true" />{t.adminReportsExportCsv}
        </button>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={print}>
          <i className="bi bi-printer" aria-hidden="true" />{t.adminReportsPrintA4}
        </button>
      </div>
      {feedback && <span className="admin-report-feedback" role="status">{feedback}</span>}
    </div>
    {printReport && createPortal(
      <article className="bbs-report-print" lang={lang === "KH" ? "km" : lang === "CN" ? "zh" : "en"}>
        <header>
          <strong>{t.blueBoyShop}</strong>
          <h1>{printReport.title}</h1>
          <p>{t.adminReportsGenerated}: {printReport.generated}</p>
          {printReport.filters.length > 0 && <dl className="bbs-report-print-filters">
            {printReport.filters.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>}
        </header>
        <dl className="bbs-report-print-kpis">
          {printReport.summaries.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        {printReport.note && <p className="bbs-report-print-note">{printReport.note}</p>}
        <table>
          <thead><tr>{printReport.headers.map((label, index) => <th key={index} scope="col">{label}</th>)}</tr></thead>
          <tbody>{printReport.rows.map((row, index) => <tr key={index}>
            {row.map((value, cell) => <td key={cell}>{value}</td>)}
          </tr>)}</tbody>
        </table>
        {printReport.rows.length === 0 && <p>{t.noReportData}</p>}
      </article>, document.body
    )}
  </>;
}
