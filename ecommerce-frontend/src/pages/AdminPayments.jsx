import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import langData from "../lang";
import { getAdminPaymentFailure } from "../utils/adminPaymentFailure";
import "./admin-payments.css";
import "./admin-invoices-cleanup.css";

const statuses = ["pending", "processing", "approved", "declined", "cancelled", "failed", "expired"];
const emptyFilters = { search: "", status: "", payment_method: "", provider: "", order_verification: "all", date_from: "", date_to: "" };
const statusLabel = (value, t) => t[`paymentSimulatorStatus_${value}`] || t[value] || value || "—";
const amount = (payment) => `${Number(payment.amount).toFixed(2)} ${payment.currency}`;
const date = (value, lang, time = false) => {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  const locale = lang === "KH" ? "km-KH" : lang === "CN" ? "zh-CN" : "en-US";
  return time ? parsed.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" }) : parsed.toLocaleDateString(locale, { year: "numeric", month: "short", day: "numeric" });
};
const Badge = ({ value, t }) => <span className={`payments-status is-${statuses.includes(value) ? value : "unknown"}`}>{statusLabel(value, t)}</span>;

function PaymentDetail({ id, lang, t, onClose, onReviewed }) {
  const tx = t.adminPayments;
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [feedback, setFeedback] = useState("");
  const dialog = useRef(null);
  const inFlight = useRef(false);
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    element.showModal();
    return () => { element.close(); previous?.focus(); };
  }, []);
  useEffect(() => {
    let active = true;
    setError(false);
    setDetail(null);
    axios.get(`/admin/payments/${id}`).then((response) => { if (active) setDetail(response.data.data); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [id, version]);
  const review = async () => {
    if (inFlight.current || !detail?.order || detail.order.is_checked) return;
    inFlight.current = true;
    setReviewing(true);
    setFeedback("");
    try {
      await axios.put(`/orders/${detail.order.id}/checked`);
      setConfirm(false);
      setFeedback(tx.reviewed);
      setVersion((current) => current + 1);
      onReviewed();
    } catch { setFeedback(tx.reviewFailed); }
    finally { inFlight.current = false; setReviewing(false); }
  };
  const copyReference = async () => {
    try { await navigator.clipboard.writeText(detail.merchant_tran_id); setFeedback(tx.copied); }
    catch { setFeedback(tx.copyFailed); }
  };
  const hasValue = (value) => value !== null && value !== undefined && value !== "";
  const row = (label, value) => hasValue(value) && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>;
  const timestamp = (key) => detail?.[key] ? `${date(detail[key], lang)} ${date(detail[key], lang, true)}` : null;
  const lifecycleKeys = ["created_at", "updated_at", ...({
    approved: ["paid_at"], failed: ["failed_at"], declined: ["failed_at"],
    cancelled: ["cancelled_at"], expired: ["expires_at"], pending: ["expires_at"], processing: ["expires_at"],
  }[detail?.status] || [])];
  const additionalKeys = ["paid_at", "failed_at", "cancelled_at", "expires_at", "closed_at"].filter((key) => !lifecycleKeys.includes(key) && detail?.[key]);
  const failed = ["failed", "declined"].includes(detail?.status);
  const failureExplanation = getAdminPaymentFailure(detail, tx);
  const hasTechnicalDetails = detail && (hasValue(detail.gateway_transaction_id) || hasValue(detail.gateway_reference) || additionalKeys.length > 0 || (!failed && hasValue(detail.gateway_result?.http_status)));
  const reviewer = detail?.order?.checked_by;
  const reviewerRole = typeof reviewer?.role === "string" ? reviewer.role.trim() : "";
  const reviewerRoleKey = reviewerRole.toLowerCase();
  const reviewerRoleLabel = ["admin", "staff", "customer"].includes(reviewerRoleKey) ? t[reviewerRoleKey] : reviewerRole;
  return <dialog ref={dialog} className="admin-payment-dialog" aria-labelledby="payment-details-title" onCancel={onClose} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <header><h2 id="payment-details-title">{tx.details}</h2><button type="button" className="btn btn-sm btn-outline-secondary" onClick={onClose}>{t.close}</button></header>
    {error ? <div role="alert">{tx.loadFailed} <button className="btn btn-sm btn-outline-secondary" onClick={() => setVersion((v) => v + 1)}>{t.retry || t.refreshData}</button></div> : !detail ? <p role="status">{t.loading}</p> : <>
      <div className="payment-detail-identity"><p className="payment-detail-reference">{detail.merchant_tran_id}</p><Badge value={detail.status} t={t} /></div>
      <div className={`payment-detail-layout${failed ? " has-failure" : ""}`}>
      <section className="payment-detail-section payment-detail-summary" aria-labelledby="payment-summary-title">
      <h3 id="payment-summary-title"><i className="bi bi-credit-card" aria-hidden="true" /> {tx.summary}</h3>
      <dl className="payment-detail-grid">
        {row(t.order, detail.order && <Link to={`/admin/orders/${detail.order.id}/detail`}>#{detail.order.id}</Link>)}
        {detail.order?.customer && [detail.order.customer.name, detail.order.customer.email, detail.order.customer.phone].some(hasValue) && row(t.customer, <div className="payment-detail-customer">
          {detail.order.customer.name && <strong>{detail.order.customer.name}</strong>}
          {detail.order.customer.email && <span>{detail.order.customer.email}</span>}
          {detail.order.customer.phone && <span>{detail.order.customer.phone}</span>}
        </div>)}
        {row(tx.method, detail.payment_method)}{row(tx.provider, detail.provider)}{row(t.amount, amount(detail))}
        {row(tx.orderStatus, detail.order && statusLabel(detail.order.status, t))}
      </dl>
      {detail.order && <div className="payment-detail-review">
        <div className="payment-detail-review-heading"><span><i className="bi bi-clipboard-check" aria-hidden="true" /> {tx.review}</span><span className={`admin-invoice-verification ${detail.order.is_checked ? "is-checked" : ""}`}>{detail.order.is_checked ? tx.checked : tx.notChecked}</span></div>
        <p className="payment-review-help">{tx.reviewHelp}</p>
        {detail.order.is_checked && <dl className="payment-detail-grid">
          {hasValue(reviewer?.name) && row(tx.reviewer, <span className="payment-reviewer-identity">
            <span>{reviewer.name}</span>
            {reviewerRole && <span className={`admin-users-role-badge ${["admin", "staff"].includes(reviewerRoleKey) ? reviewerRoleKey : ""}`}>{reviewerRoleLabel}</span>}
          </span>)}
          {row(tx.reviewTime, detail.order.checked_at && `${date(detail.order.checked_at, lang)} ${date(detail.order.checked_at, lang, true)}`)}
        </dl>}
      </div>}
      </section>
      {failureExplanation && <section className="payment-detail-section payment-failure-reason" aria-labelledby="payment-failure-title">
        <h3 id="payment-failure-title"><i className="bi bi-exclamation-circle" aria-hidden="true" /> {failureExplanation.title}</h3>
        <dl>
          <div><dt>{tx.failureReason}</dt><dd className="payment-failure-reason-text">{failureExplanation.reason}</dd></div>
          <div><dt>{tx.explanation}</dt><dd>{failureExplanation.explanation}</dd></div>
          <div><dt>{tx.recommendedAction}</dt><dd>{failureExplanation.action}</dd></div>
        </dl>
      </section>}
      {failed && <section className="payment-detail-section payment-gateway-result" aria-labelledby="payment-gateway-title"><h3 id="payment-gateway-title"><i className="bi bi-info-circle" aria-hidden="true" /> {tx.gatewayResult}</h3><dl className="payment-detail-grid">
        {detail.gateway_result?.http_status && row(tx.httpStatus, detail.gateway_result.http_status)}
        {row(tx.code, detail.gateway_result?.error_code || detail.gateway_result?.payway_status || detail.failure_code)}
        <div className="payment-detail-wide"><dt>{tx.message}</dt><dd>{detail.gateway_result?.message || detail.failure_message || tx.failureFallback}</dd></div>
      </dl></section>}
      {lifecycleKeys.some((key) => detail[key]) && <section className="payment-detail-section payment-detail-lifecycle" aria-labelledby="payment-lifecycle-title"><h3 id="payment-lifecycle-title"><i className="bi bi-clock-history" aria-hidden="true" /> {tx.lifecycle}</h3><dl className="payment-detail-grid">
        {lifecycleKeys.map((key) => row(tx[key], timestamp(key)))}
      </dl></section>}
      </div>
      {hasTechnicalDetails && <details className="payment-detail-section payment-technical-details">
        <summary>{tx.technicalDetails}</summary><dl className="payment-detail-grid">
          {row(tx.gatewayTransaction, detail.gateway_transaction_id)}{row(tx.gatewayReference, detail.gateway_reference)}
          {!failed && row(tx.httpStatus, detail.gateway_result?.http_status)}
          {additionalKeys.map((key) => row(tx[key], timestamp(key)))}
        </dl>
      </details>}
      {detail.other_attempts?.length > 0 && <section><h3>{tx.otherAttempts}</h3><ul className="payment-attempt-list">{detail.other_attempts.map((attempt) => <li key={attempt.merchant_tran_id}>
        <span>{attempt.merchant_tran_id}</span><Badge value={attempt.status} t={t} /><strong>{amount(attempt)}</strong>
        {(attempt.created_at || attempt.closed_at) && <small>{attempt.created_at && <span>{tx.created_at}: {date(attempt.created_at, lang)}</span>}{attempt.created_at && attempt.closed_at && " · "}{attempt.closed_at && <span>{tx.closed_at}: {date(attempt.closed_at, lang)}</span>}</small>}
      </li>)}</ul></section>}
      {confirm ? <section className="payment-review-confirm"><p>{tx.confirmReview}</p><button className="btn btn-primary" disabled={reviewing} onClick={review}>{t.markPaymentChecked}</button> <button className="btn btn-outline-secondary" disabled={reviewing} onClick={() => setConfirm(false)}>{t.cancel}</button></section> : <footer>
        {detail.order && <Link className="btn btn-sm btn-primary" to={`/admin/orders/${detail.order.id}/detail`}><i className="bi bi-eye" aria-hidden="true" /> {tx.viewOrder}</Link>}
        <button className="btn btn-sm btn-outline-secondary" onClick={copyReference}><i className="bi bi-copy" aria-hidden="true" /> {tx.copyReference}</button>
        {detail.order && !detail.order.is_checked && <button className="btn btn-primary" onClick={() => setConfirm(true)}>{t.markPaymentChecked}</button>}
      </footer>}
    </>}
    {feedback && <p role="status">{feedback}</p>}
  </dialog>;
}

export default function AdminPayments({ lang }) {
  const t = langData[lang] || langData.EN;
  const tx = t.adminPayments;
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState(null);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(false);
    const params = Object.fromEntries(Object.entries({ ...filters, page }).filter(([, value]) => value !== "" && value !== "all"));
    axios.get("/admin/payments", { params }).then((response) => {
      if (!active) return;
      if (page > response.data.meta.last_page) { setPage(response.data.meta.last_page); return; }
      setResult(response.data); setLoading(false);
    }).catch(() => { if (active) { setError(true); setLoading(false); } });
    return () => { active = false; };
  }, [filters, page, version]);
  const update = (key, value) => { setFilters((current) => ({ ...current, [key]: value })); setPage(1); };
  const refresh = () => setVersion((current) => current + 1);
  const review = (payment) => payment.order ? <span className={`admin-invoice-verification ${payment.order.is_checked ? "is-checked" : ""}`} title={tx.reviewHelp}>{payment.order.is_checked && <i className="bi bi-check-circle" aria-hidden="true" />} {payment.order.is_checked ? tx.checked : tx.notChecked}</span> : "—";
  const select = (key, label, values) => <label><span className="form-label">{label}</span><select className="form-select" value={filters[key]} onChange={(event) => update(key, event.target.value)}><option value={key === "order_verification" ? "all" : ""}>{t.all}</option>{values.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>;
  return <div className="admin-payments-page admin-invoices-page invoices-cleanup">
    <header className="admin-panel payments-header admin-invoices-header"><h1>{t.payments}</h1><button className="btn btn-outline-primary admin-invoices-refresh" onClick={refresh}><i className="bi bi-arrow-clockwise" aria-hidden="true" /> {t.refreshData}</button></header>
    <section className="payments-metrics admin-invoices-summary-grid">{[["total_attempts", tx.totalAttempts, "credit-card"], ["approved", statusLabel("approved", t), "check-circle"], ["pending_processing", tx.pendingProcessing, "clock"], ["failed", statusLabel("failed", t), "x-circle"]].map(([key, label, icon]) => <article key={key} className={`admin-invoice-summary-card ${{ total_attempts: "primary", approved: "success", pending_processing: "warning", failed: "payments-metric-danger" }[key]}`}><i className={`bi bi-${icon}`} aria-hidden="true" /><span>{label}</span><strong>{loading || error ? "—" : result?.summary[key] ?? 0}</strong></article>)}</section>
    <section className="admin-panel admin-invoices-filter-panel"><div className="payments-filter-heading admin-panel-header"><h2>{tx.filters}</h2><small className="admin-invoices-result-count">{!loading && !error && tx.count.replace("{count}", result?.meta.total ?? 0)}</small></div><div className="payments-filters">
      <label className="payments-search"><span className="form-label">{tx.search}</span><input className="form-control" type="search" value={filters.search} onChange={(event) => update("search", event.target.value)} /></label>
      {select("status", tx.status, statuses.map((value) => [value, statusLabel(value, t)]))}
      {select("payment_method", tx.method, ["ABA", "ACLEDA", "KHQR", "Cash"].map((value) => [value, value === "Cash" ? t.paymentCash : value]))}
      {select("provider", tx.provider, [["aba_payway", "ABA PayWay"]])}
      {select("order_verification", tx.review, [["checked", tx.checked], ["not_checked", tx.notChecked]])}
      <label><span className="form-label">{t.dateFrom}</span><input className="form-control" type="date" value={filters.date_from} onChange={(event) => update("date_from", event.target.value)} /></label>
      <label><span className="form-label">{t.dateTo}</span><input className="form-control" type="date" min={filters.date_from || undefined} value={filters.date_to} onChange={(event) => update("date_to", event.target.value)} /></label>
      <button className="btn btn-outline-secondary" onClick={() => { setFilters(emptyFilters); setPage(1); }}>{t.clearFilters}</button>
    </div></section>
    <section className="admin-panel payments-results" aria-busy={loading}>
      {loading ? <p role="status">{t.loading}</p> : error ? <p role="alert">{tx.loadFailed}</p> : !result?.data.length ? <p>{tx.empty}</p> : <>
        <div className="payments-table-wrap"><table className="table align-middle"><thead><tr>{[tx.reference, t.order, t.customer, tx.method, t.amount, tx.status, tx.review, t.date, t.action].map((label) => <th key={label}>{label}</th>)}</tr></thead><tbody>{result.data.map((payment) => <tr key={payment.id}>
          <td><strong className="payments-ellipsis payments-primary" title={payment.merchant_tran_id}>{payment.merchant_tran_id}</strong></td>
          <td>{payment.order ? <><Link to={`/admin/orders/${payment.order.id}/detail`}>#{payment.order.id}</Link><small>{statusLabel(payment.order.status, t)}</small></> : "—"}</td>
          <td><strong className="payments-primary">{payment.order?.customer?.name || "—"}</strong><small className="payments-ellipsis" title={payment.order?.customer?.email || payment.order?.customer?.phone}>{payment.order?.customer?.email || payment.order?.customer?.phone}</small></td>
          <td><span className="payments-method">{payment.payment_method}</span><small>{payment.provider === "aba_payway" ? "ABA PayWay" : payment.provider}</small></td>
          <td className="payments-amount"><strong className="payments-primary">{amount(payment)}</strong></td><td><Badge value={payment.status} t={t} /></td><td>{review(payment)}</td><td>{date(payment.created_at, lang)}<small>{date(payment.created_at, lang, true)}</small></td>
          <td><button className="btn btn-sm btn-primary payments-details-action" onClick={() => setSelected(payment.id)}><i className="bi bi-eye" aria-hidden="true" /> {t.details}</button></td>
        </tr>)}</tbody></table></div>
        <div className="payments-mobile-list">{result.data.map((payment) => <article key={payment.id}><strong className="payments-ellipsis" title={payment.merchant_tran_id}>{payment.merchant_tran_id}</strong><div><Badge value={payment.status} t={t} /><strong>{amount(payment)}</strong></div><p>{payment.order?.customer?.name} · {payment.payment_method}</p>{payment.order && <Link to={`/admin/orders/${payment.order.id}/detail`}>#{payment.order.id}</Link>}<p>{tx.review}: {review(payment)}</p><small>{date(payment.created_at, lang)} {date(payment.created_at, lang, true)}</small><button className="btn btn-sm btn-primary payments-details-action" onClick={() => setSelected(payment.id)}>{t.details}</button></article>)}</div>
      </>}
      {result && !error && <div className="payments-pagination"><button className="btn btn-sm btn-outline-secondary" disabled={loading || page <= 1} onClick={() => setPage((value) => value - 1)}>{t.previous}</button><span>{page} / {result.meta.last_page}</span><button className="btn btn-sm btn-outline-secondary" disabled={loading || page >= result.meta.last_page} onClick={() => setPage((value) => value + 1)}>{t.next}</button></div>}
    </section>
    {selected && <PaymentDetail key={selected} id={selected} lang={lang} t={t} onClose={() => setSelected(null)} onReviewed={refresh} />}
  </div>;
}
