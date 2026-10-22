import "./admin-invoices-cleanup.css";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import langData from "../lang";
import { getOrderCustomerName } from "../utils/orderDisplay";

const formatTemplate = (template, values) =>
  Object.entries(values).reduce(
    (message, [key, value]) => message.replace(`{${key}}`, value),
    template
  );

const getInvoiceNumber = (order) =>
  `INV-${new Date(order.created_at || Date.now()).getFullYear()}-${String(
    order.id
  ).padStart(4, "0")}`;

function AdminInvoices({ lang }) {
  const t = langData[lang] || langData.EN;
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const fetchInvoices = async () => {
    try {
      setLoading(true);
      setError("");
      const res = await axios.get("/orders");
      setOrders(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error(t.failedToFetchOrdersLog, err);
      setError(t.failedToLoadInvoices);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInvoices();
  }, []);

  const getStatusLabel = (status) => {
    const normalized = status || "pending";
    return t[normalized] || normalized;
  };

  const getStatusClass = (status) => {
    if (status === "completed") return "bg-success";
    if (status === "cancelled") return "bg-danger";
    return "bg-warning text-dark";
  };

  const getPaymentMethodLabel = (method) => {
    const normalized = String(method || "")
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "_");

    if (["cash", "cod", "cash_on_delivery"].includes(normalized) || normalized.includes("cash")) {
      return t.paymentCash || method || "-";
    }

    if (normalized === "aba") return t.paymentAba;
    if (normalized === "acleda") return t.paymentAcleda;
    if (normalized === "khqr") return t.paymentKhqr;

    return method || "-";
  };

  const invoiceRows = useMemo(() => {
    return orders.map((order) => ({
      ...order,
      invoiceNumber: getInvoiceNumber(order),
      status: order.status || "pending",
      totalAmount: Number(order.total_amount || 0),
      orderDate: order.created_at ? new Date(order.created_at) : null,
    }));
  }, [orders]);

  const filteredInvoices = useMemo(() => {
    const query = search.trim().toLowerCase();
    const fromDate = dateFrom ? new Date(`${dateFrom}T00:00:00`) : null;
    const toDate = dateTo ? new Date(`${dateTo}T23:59:59`) : null;

    return invoiceRows.filter((invoice) => {
      const searchableText = [
        invoice.invoiceNumber,
        `#${invoice.id}`,
        invoice.id,
        invoice.customer_name,
        invoice.customer_email,
        invoice.customer_phone,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const matchesSearch = query ? searchableText.includes(query) : true;
      const matchesStatus = statusFilter === "all" ? true : invoice.status === statusFilter;
      const matchesPayment =
        paymentFilter === "all"
          ? true
          : paymentFilter === "checked"
          ? Boolean(invoice.is_checked)
          : !invoice.is_checked;
      const matchesFrom = fromDate && invoice.orderDate ? invoice.orderDate >= fromDate : true;
      const matchesTo = toDate && invoice.orderDate ? invoice.orderDate <= toDate : true;

      return matchesSearch && matchesStatus && matchesPayment && matchesFrom && matchesTo;
    });
  }, [dateFrom, dateTo, invoiceRows, paymentFilter, search, statusFilter]);

  const hasFilters =
    search.trim() !== "" ||
    statusFilter !== "all" ||
    paymentFilter !== "all" ||
    dateFrom !== "" ||
    dateTo !== "";

  const summary = useMemo(() => {
    const completed = invoiceRows.filter((invoice) => invoice.status === "completed").length;
    const pending = invoiceRows.filter((invoice) => invoice.status === "pending").length;
    const totalAmount = invoiceRows.reduce(
      (sum, invoice) => sum + invoice.totalAmount,
      0
    );

    return {
      total: invoiceRows.length,
      completed,
      pending,
      totalAmount,
    };
  }, [invoiceRows]);

  const summaryCards = [
    {
      label: t.totalInvoices,
      value: summary.total,
      icon: "bi-file-earmark-text",
      tone: "primary",
    },
    {
      label: t.completed,
      value: summary.completed,
      icon: "bi-check2-circle",
      tone: "success",
    },
    {
      label: t.pending,
      value: summary.pending,
      icon: "bi-hourglass-split",
      tone: "warning",
    },
    {
      label: t.totalInvoiceAmount,
      value: `$${summary.totalAmount.toFixed(2)}`,
      icon: "bi-cash-stack",
      tone: "info",
    },
  ];

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setPaymentFilter("all");
    setDateFrom("");
    setDateTo("");
  };

  if (loading) {
    return (
      <div className="admin-invoices-page invoices-cleanup">
        <section className="admin-panel admin-invoices-state">
          <i className="bi bi-arrow-repeat" aria-hidden="true"></i>
          <span>{t.loading}</span>
        </section>
      </div>
    );
  }

  return (
    <div className="admin-invoices-page invoices-cleanup">
      <section className="admin-invoices-header">
        <div>
          <h1>{t.invoices}</h1>
        </div>

        <button
          type="button"
          className="btn btn-outline-secondary btn-sm admin-invoices-refresh"
          onClick={fetchInvoices}
          disabled={loading}
        >
          <i className="bi bi-arrow-clockwise me-2" aria-hidden="true"></i>
          {t.refreshData}
        </button>
      </section>

      {error && <div className="alert alert-danger mb-0">{error}</div>}

      <section className="admin-invoices-summary-grid">
        {summaryCards.map((card) => (
          <article className={`admin-invoice-summary-card ${card.tone}`} key={card.label}>
            <i className={`bi ${card.icon}`} aria-hidden="true"></i>
            <span>{card.label}</span>
            <strong>{card.value}</strong>
          </article>
        ))}
      </section>

      <section className="admin-panel admin-invoices-filter-panel">
        <div className="admin-panel-header">
          <h2>{t.adminInvoicesSearchFilters}</h2>
          <span className="admin-invoices-result-count">
            {formatTemplate(filteredInvoices.length === invoiceRows.length ? t.adminInvoicesCount : t.adminInvoicesFilteredCount, {
              count: filteredInvoices.length, total: invoiceRows.length,
            })}
          </span>
        </div>

        <div className="admin-invoices-filter-grid">
          <div className="admin-invoices-filter-search">
            <label className="form-label" htmlFor="invoices-search">{t.searchInvoices}</label>
            <input
              id="invoices-search"
              className="form-control"
              type="search"
              placeholder={t.searchInvoicesPlaceholder}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <div>
            <label className="form-label" htmlFor="invoices-status">{t.status}</label>
            <select
              id="invoices-status"
              className="form-select"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="all">{t.all}</option>
              <option value="pending">{t.pending}</option>
              <option value="completed">{t.completed}</option>
              <option value="cancelled">{t.cancelled}</option>
            </select>
          </div>

          <div>
            <label className="form-label" htmlFor="invoices-payment">{t.paymentVerification}</label>
            <select
              id="invoices-payment"
              className="form-select"
              value={paymentFilter}
              onChange={(event) => setPaymentFilter(event.target.value)}
            >
              <option value="all">{t.allPaymentVerificationStatuses}</option>
              <option value="checked">{t.paymentCheckedOnly}</option>
              <option value="unchecked">{t.paymentNotCheckedOnly}</option>
            </select>
          </div>

          <div>
            <label className="form-label" htmlFor="invoices-from">{t.dateFrom}</label>
            <input
              id="invoices-from"
              className="form-control"
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
            />
          </div>

          <div>
            <label className="form-label" htmlFor="invoices-to">{t.dateTo}</label>
            <input
              id="invoices-to"
              className="form-control"
              type="date"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
            />
          </div>

          <div className="admin-invoices-filter-clear">
            {hasFilters && (
              <button
                type="button"
                className="btn btn-outline-secondary w-100"
                onClick={clearFilters}
              >
                <i className="bi bi-x-lg me-2" aria-hidden="true"></i>
                {t.clearFilters}
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="admin-panel admin-invoices-table-panel">
        {filteredInvoices.length === 0 ? (
          <div className="admin-invoices-state">
            <i className="bi bi-file-earmark-x" aria-hidden="true"></i>
            <span>{t.noInvoicesFound}</span>
          </div>
        ) : (
          <>
            <div className="table-responsive admin-invoices-table-wrap">
              <table className="table align-middle admin-invoices-table mb-0">
                <thead>
                  <tr>
                    <th>{t.invoice}</th>
                    <th>{t.customer}</th>
                    <th>{t.orderId}</th>
                    <th>{t.totalAmount}</th>
                    <th>{t.payment}</th>
                    <th>{t.status}</th>
                    <th>{t.date}</th>
                    <th>{t.action}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInvoices.map((invoice) => (
                    <tr key={invoice.id}>
                      <td>
                        <div className="admin-invoice-number">
                          <strong>{invoice.invoiceNumber}</strong>
                        </div>
                      </td>
                      <td>
                        <div className="admin-invoice-customer">
                          <strong>{getOrderCustomerName(invoice, t)}</strong>
                          <small>{invoice.customer_phone || t.noPhone}</small>
                          {invoice.customer_email && <small className="admin-invoice-email" title={invoice.customer_email}>{invoice.customer_email}</small>}
                        </div>
                      </td>
                      <td>#{invoice.id}</td>
                      <td>
                        <strong className="admin-invoice-total">
                          ${invoice.totalAmount.toFixed(2)}
                        </strong>
                      </td>
                      <td>
                        <div className="admin-invoice-payment">
                          <span>{getPaymentMethodLabel(invoice.payment_method)}</span>
                          <small className={`admin-invoice-verification ${invoice.is_checked ? "is-checked" : ""}`}>
                            {invoice.is_checked && <i className="bi bi-check2-circle" aria-hidden="true" />}
                            {invoice.is_checked ? t.paymentChecked : t.paymentNotChecked}
                          </small>
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${getStatusClass(invoice.status)}`}>
                          {getStatusLabel(invoice.status)}
                        </span>
                      </td>
                      <td>
                        {invoice.orderDate ? invoice.orderDate.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "2-digit" }) : "-"}
                      </td>
                      <td>
                        <div className="admin-invoice-actions">
                          <Link
                            to={`/admin/orders/${invoice.id}`}
                            className="btn btn-sm btn-primary"
                          >
                            <i className="bi bi-eye me-1" aria-hidden="true"></i>
                            {t.view}
                          </Link>
                          <Link
                            to={`/admin/orders/${invoice.id}`}
                            className="btn btn-sm btn-outline-secondary"
                          >
                            <i className="bi bi-printer me-1" aria-hidden="true"></i>
                            {t.adminInvoicesPrint}
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="admin-invoices-mobile-list">
              {filteredInvoices.map((invoice) => (
                <article className="admin-invoice-mobile-card" key={invoice.id}>
                  <div className="admin-invoice-mobile-head">
                    <div>
                      <strong>{invoice.invoiceNumber}</strong>
                      <small>{t.orderId} #{invoice.id}</small>
                    </div>
                    <span className={`badge ${getStatusClass(invoice.status)}`}>
                      {getStatusLabel(invoice.status)}
                    </span>
                  </div>

                  <div className="admin-invoice-mobile-body">
                    <div>
                      <span>{t.customer}</span>
                      <strong>{getOrderCustomerName(invoice, t)}</strong>
                      <small>{invoice.customer_phone || t.noPhone}</small>
                      {invoice.customer_email && <small className="admin-invoice-email" title={invoice.customer_email}>{invoice.customer_email}</small>}
                    </div>
                    <div>
                      <span>{t.total}</span>
                      <strong>${invoice.totalAmount.toFixed(2)}</strong>
                    </div>
                    <div>
                      <span>{t.payment}</span>
                      <strong>{getPaymentMethodLabel(invoice.payment_method)}</strong>
                      <small className={`admin-invoice-verification ${invoice.is_checked ? "is-checked" : ""}`}>
                        {invoice.is_checked && <i className="bi bi-check2-circle" aria-hidden="true" />}
                        {invoice.is_checked ? t.paymentChecked : t.paymentNotChecked}
                      </small>
                    </div>
                    <div>
                      <span>{t.date}</span>
                      <strong>{invoice.orderDate ? invoice.orderDate.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "2-digit" }) : "-"}</strong>
                    </div>
                  </div>

                  <div className="admin-invoice-mobile-actions">
                    <Link to={`/admin/orders/${invoice.id}`} className="btn btn-sm btn-primary">
                      <i className="bi bi-eye me-1" aria-hidden="true"></i>
                      {t.view}
                    </Link>
                    <Link
                      to={`/admin/orders/${invoice.id}`}
                      className="btn btn-sm btn-outline-secondary"
                    >
                      <i className="bi bi-printer me-1" aria-hidden="true"></i>
                      {t.adminInvoicesPrint}
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

export default AdminInvoices;
