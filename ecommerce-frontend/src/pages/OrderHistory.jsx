import "./customer-orders.css";
import "./admin-orders-cleanup.css";
import { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { Link, useLocation, useNavigate } from "react-router-dom";
import langData from "../lang";
import { getCartOptionText } from "../utils/checkout";
import { getDeliveryDisplayRows, getOrderCustomerName } from "../utils/orderDisplay";
import { notify } from "../utils/notify";
import { playStatusSuccess } from "../utils/sounds";

const normalizePaymentMethod = (method) =>
  String(method || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

const normalizeOrderStatus = (status) => String(status || "pending").trim().toLowerCase();

const formatTemplate = (template, values = {}) =>
  Object.entries(values).reduce(
    (message, [key, value]) =>
      message.replaceAll(`{${key}}`, value === undefined || value === null ? "" : String(value)),
    template || ""
  );

const formatInsufficientStockMessage = (errorData, t) => {
  if (errorData?.error_code !== "insufficient_stock" || !errorData?.stock_error) {
    return null;
  }

  const stock = errorData.stock_error;
  const itemLabel =
    stock.variant_sku ||
    stock.product_code ||
    stock.product_name ||
    t.product ||
    "Product";
  const optionValues = [stock.selected_color, stock.selected_size]
    .map((value) => String(value || "").trim())
    .filter(Boolean);
  const options = optionValues.length > 0 ? ` (${optionValues.join(" / ")})` : "";

  return formatTemplate(t.insufficientStockOrderStatus, {
    item: itemLabel,
    options,
    required: stock.required_quantity ?? 0,
    available: stock.available_stock ?? 0,
  });
};

function OrderHistory({ lang, mode = "customer" }) {

  const t = langData[lang] || langData.EN;
  const isAdminMode = mode === "admin";

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");
  const [search, setSearch] = useState("");
  const [adminStatusFilter, setAdminStatusFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [checkedFilter, setCheckedFilter] = useState("all");
  const [updatingId, setUpdatingId] = useState(null);
  const [checkingId, setCheckingId] = useState(null);
  const autoCheckHandledRef = useRef(false);

  const location = useLocation();
  const navigate = useNavigate();
  const queryParams = new URLSearchParams(location.search);
  const statusFilter = queryParams.get("status");
  const checkOrderId = queryParams.get("check");
  const [customerStatusFilter, setCustomerStatusFilter] = useState(statusFilter || "all");

  useEffect(() => {
    setCustomerStatusFilter(statusFilter || "all");
  }, [statusFilter]);

  const user = JSON.parse(localStorage.getItem("user"));

  const fetchOrders = async () => {
    try {
      setFetchError("");
      setLoading(true);
      const res = await axios.get("/orders");
      setOrders(Array.isArray(res.data) ? res.data : []);
    } catch (error) {
      console.error(t.failedToFetchOrdersLog, error);
      setFetchError(t.failedToFetchOrders || t.failedToFetchOrdersLog);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  const updateOrderStatus = async (orderId, newStatus) => {
    try {
      setUpdatingId(orderId);

      await axios.put(`/orders/${orderId}/status`, {
        status: newStatus,
      });

      setOrders((prevOrders) =>
        prevOrders.map((order) =>
          order.id === orderId ? { ...order, status: newStatus } : order
        )
      );
      playStatusSuccess();
    } catch (error) {
      console.error(t.failedToUpdateOrderStatusLog, error);
      notify.error(
        formatInsufficientStockMessage(error.response?.data, t) ||
          error.response?.data?.message ||
          t.failedToUpdateStatus
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const checkOrder = async (orderId) => {
    try {
      setCheckingId(orderId);
      const res = await axios.put(`/orders/${orderId}/checked`);
      const updatedOrder = res.data?.order;

      setOrders((prevOrders) =>
        prevOrders.map((order) =>
          order.id === orderId
            ? { ...order, ...(updatedOrder || {}), is_checked: true }
            : order
        )
      );

      notify.success(isAdminMode ? t.paymentCheckedMessage : t.orderChecked);
    } catch (error) {
      console.error(t.failedToCheckOrder, error);
      notify.error(error.response?.data?.message || t.failedToCheckOrder);
    } finally {
      setCheckingId(null);
    }
  };

  useEffect(() => {
    if (
      loading ||
      !checkOrderId ||
      autoCheckHandledRef.current ||
      !["admin", "staff"].includes(user?.role)
    ) {
      return;
    }

    const targetOrder = orders.find((order) => String(order.id) === String(checkOrderId));

    if (!targetOrder) return;

    autoCheckHandledRef.current = true;

    if (targetOrder.is_checked) {
      navigate(isAdminMode ? "/admin/orders" : "/orders", { replace: true });
      return;
    }

    checkOrder(targetOrder.id).then(() => {
      navigate(isAdminMode ? "/admin/orders" : "/orders", { replace: true });
    });
  }, [loading, checkOrderId, orders, user?.role, isAdminMode]);

  const filteredOrders = useMemo(() => {
    let result = [...orders];
    const query = search.trim().toLowerCase();

    if (query) {
      result = result.filter((order) => {
        const searchableText = isAdminMode
          ? [
              order.id,
              order.customer_name,
              order.customer_phone,
              order.customer_email,
              order.payment_method,
              `INV-${new Date(order.created_at || Date.now()).getFullYear()}-${String(
                order.id
              ).padStart(4, "0")}`,
            ]
              .filter(Boolean)
              .join(" ")
              .toLowerCase()
          : user?.role === "customer"
            ? [
                order.id,
                `#${order.id}`,
                ...(order.items || []).flatMap((item) => [
                  item.product_name,
                  item.product_code,
                  item.variant?.variant_sku,
                ]),
              ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase()
            : (order.customer_name || "").toLowerCase();

        return searchableText.includes(query);
      });
    }

    if (isAdminMode && adminStatusFilter !== "all") {
      result = result.filter(
        (order) => (order.status || "pending") === adminStatusFilter
      );
    } else if (user?.role === "customer" && customerStatusFilter !== "all") {
      result = result.filter(
        (order) => (order.status || "pending") === customerStatusFilter
      );
    } else if (!isAdminMode && user?.role !== "customer" && statusFilter) {
      result = result.filter(
        (order) => (order.status || "pending") === statusFilter
      );
    }

    if (isAdminMode && paymentFilter !== "all") {
      result = result.filter(
        (order) => (order.payment_method || "-") === paymentFilter
      );
    }

    if (isAdminMode && checkedFilter !== "all") {
      result = result.filter((order) =>
        checkedFilter === "checked" ? Boolean(order.is_checked) : !order.is_checked
      );
    }

    return result;
  }, [orders, search, statusFilter, customerStatusFilter, isAdminMode, user?.role, adminStatusFilter, paymentFilter, checkedFilter]);

  const orderStats = useMemo(() => {
    return orders.reduce(
      (stats, order) => {
        const status = normalizeOrderStatus(order.status);

        stats.totalOrders += 1;

        if (status === "pending") {
          stats.pendingCount += 1;
        } else if (status === "completed") {
          stats.completedCount += 1;
          stats.completedRevenue += Number(order.total_amount || 0);
        } else if (status === "cancelled") {
          stats.cancelledCount += 1;
        } else {
          stats.otherCount += 1;
        }

        return stats;
      },
      {
        totalOrders: 0,
        pendingCount: 0,
        completedCount: 0,
        cancelledCount: 0,
        otherCount: 0,
        completedRevenue: 0,
      }
    );
  }, [orders]);

  const {
    totalOrders,
    pendingCount,
    completedCount,
    cancelledCount,
    completedRevenue,
  } = orderStats;

  const getStatusBadge = (status) => {
    const normalized = normalizeOrderStatus(status);

    if (normalized === "completed")
      return <span className="badge bg-success px-3 py-2">{t.completed}</span>;

    if (normalized === "cancelled")
      return <span className="badge bg-danger px-3 py-2">{t.cancelled}</span>;

    return <span className="badge bg-warning text-dark px-3 py-2">{t.pending}</span>;
  };

  const getStatusSelectClass = (status) => {
    const normalized = normalizeOrderStatus(status);
    if (normalized === "completed") return "form-select border-success";
    if (normalized === "cancelled") return "form-select border-danger";
    return "form-select border-warning";
  };

  const getPaymentMethodLabel = (method) => {
    const normalized = normalizePaymentMethod(method);

    if (["direct_bank_transfer", "bank_transfer"].includes(normalized) || normalized.includes("bank_transfer")) {
      return t.directBankTransfer;
    }

    if (["cash_on_delivery", "cod", "cash"].includes(normalized) || normalized.includes("cash")) {
      return t.paymentCash || t.cashOnDelivery;
    }

    if (normalized === "aba") return t.paymentAba;
    if (normalized === "acleda") return t.paymentAcleda;
    if (normalized === "khqr") return t.paymentKhqr;

    return method || "-";
  };

  const getInvoiceNumber = (order) =>
    `INV-${new Date(order.created_at || Date.now()).getFullYear()}-${String(
      order.id
    ).padStart(4, "0")}`;

  const getItemCount = (order) =>
    (order.items || []).reduce(
      (sum, item) => sum + Number(item.quantity || 0),
      0
    );

  const DeliverySummary = ({ order, compact = false }) => {
    const rows = getDeliveryDisplayRows(order, t);
    if (rows.length === 0) return null;

    return (
      <div className={compact ? "order-delivery-summary compact" : "order-delivery-summary"}>
        {rows.map(([label, value]) => (
          <small key={label}>
            <strong>{label}:</strong> {value}
          </small>
        ))}
      </div>
    );
  };

  const paymentMethods = useMemo(() => {
    return Array.from(
      new Set(orders.map((order) => order.payment_method).filter(Boolean))
    ).sort();
  }, [orders]);

  const getPageTitle = () => {
    if (user?.role === "customer") return t.myOrderHistory;
    if (statusFilter === "pending") return t.pending;
    if (statusFilter === "completed") return t.completed;
    if (statusFilter === "cancelled") return t.cancelled;
    if (user?.role === "customer") return t.myOrderHistory;
    return t.orderHistory;
  };

  const pageSubtitle =
    user?.role === "customer" ? t.myOrderHistorySubtitle : t.trackOrders;
  const customerEmptyMessage = customerStatusFilter === "all"
    ? t.noMatchingOrders
    : formatTemplate(t.noOrdersForStatus, {
        status: ({ pending: t.pending, completed: t.completed, cancelled: t.cancelled }[customerStatusFilter] || customerStatusFilter).toLocaleLowerCase(),
      });

  if (loading) {
    if (isAdminMode) {
      return (
        <div className="admin-orders-page">
          <section className="admin-panel admin-orders-state">
            <i className="bi bi-arrow-repeat" aria-hidden="true"></i>
            <span>{t.loading}</span>
          </section>
        </div>
      );
    }

    if (user?.role === "customer") {
      return <div className="container customer-orders-compact customer-orders-loading"><i className="bi bi-arrow-repeat" aria-hidden="true" />{t.loading}</div>;
    }

    return <div className="container mt-4">{t.loading}</div>;
  }

  if (isAdminMode) {
    const summaryCards = [
      {
        label: t.totalOrders,
        value: totalOrders,
        icon: "bi-receipt",
        className: "primary",
        onClick: () => setAdminStatusFilter("all"),
      },
      {
        label: t.pending,
        value: pendingCount,
        icon: "bi-hourglass-split",
        className: "warning",
        onClick: () => setAdminStatusFilter("pending"),
      },
      {
        label: t.completed,
        value: completedCount,
        icon: "bi-check-circle",
        className: "success",
        onClick: () => setAdminStatusFilter("completed"),
      },
      {
        label: t.cancelled,
        value: cancelledCount,
        icon: "bi-x-circle",
        className: "danger",
        onClick: () => setAdminStatusFilter("cancelled"),
      },
    ];

    return (
      <div className="admin-orders-page orders-cleanup">
        <section className="admin-orders-header">
          <h1>{t.orders}</h1>
          <div className="admin-orders-header-actions">
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm admin-orders-refresh"
              onClick={fetchOrders}
              disabled={loading}
            >
              <i className="bi bi-arrow-clockwise me-1" aria-hidden="true"></i>
              {loading ? t.loading : t.refreshOrders}
            </button>
            <Link
              to="/admin/orders/walk-in"
              className="btn btn-primary btn-sm admin-orders-refresh"
            >
              <i className="bi bi-cash-coin me-1" aria-hidden="true"></i>
              {t.createWalkInSale}
            </Link>
          </div>
        </section>

        <div className="row g-3 admin-orders-summary-grid">
          {summaryCards.map((card) => (
            <div className="col-sm-6 col-xl-3" key={card.label}>
              <button
                type="button"
                className={`admin-order-summary-card ${card.className}`}
                onClick={card.onClick}
              >
                <i className={`bi ${card.icon}`} aria-hidden="true"></i>
                <span>{card.label}</span>
                <strong>{card.value}</strong>
              </button>
            </div>
          ))}
          <div>
            <div className="admin-order-summary-card primary admin-orders-revenue">
              <i className="bi bi-cash-coin" aria-hidden="true" />
              <span>{t.adminOrdersCompletedRevenue}</span>
              <strong>${completedRevenue.toFixed(2)}</strong>
            </div>
          </div>
        </div>

        <section className="admin-panel admin-orders-filter-panel">
          <div className="admin-panel-header"><h2>{t.adminOrdersSearchFilters}</h2></div>

          <div className="row g-3 align-items-end admin-orders-filter-grid">
            <div className="col-lg-4 admin-orders-filter-search">
              <label className="form-label" htmlFor="orders-search">{t.searchOrders}</label>
              <input
                id="orders-search"
                className="form-control"
                type="search"
                placeholder={t.searchOrdersPlaceholder}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>

            <div className="col-md-6 col-lg-2 admin-orders-filter-half">
              <label className="form-label" htmlFor="orders-status">{t.status}</label>
              <select
                id="orders-status"
                className="form-select"
                value={adminStatusFilter}
                onChange={(event) => setAdminStatusFilter(event.target.value)}
              >
                <option value="all">{t.all}</option>
                <option value="pending">{t.pending}</option>
                <option value="completed">{t.completed}</option>
                <option value="cancelled">{t.cancelled}</option>
              </select>
            </div>

            <div className="col-md-6 col-lg-2 admin-orders-filter-half">
              <label className="form-label" htmlFor="orders-payment">{t.payment}</label>
              <select
                id="orders-payment"
                className="form-select"
                value={paymentFilter}
                onChange={(event) => setPaymentFilter(event.target.value)}
              >
                <option value="all">{t.all}</option>
                {paymentMethods.map((method) => (
                  <option key={method} value={method}>
                    {getPaymentMethodLabel(method)}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-md-6 col-lg-2 admin-orders-filter-wide">
              <label className="form-label" htmlFor="orders-checked">{t.paymentVerification}</label>
              <select
                id="orders-checked"
                className="form-select"
                value={checkedFilter}
                onChange={(event) => setCheckedFilter(event.target.value)}
              >
                <option value="all">{t.allPaymentVerificationStatuses}</option>
                <option value="checked">{t.paymentCheckedOnly}</option>
                <option value="unchecked">{t.paymentNotCheckedOnly}</option>
              </select>
            </div>

            <div className="col-md-6 col-lg-2 admin-orders-filter-clear">
              <button
                type="button"
                className="btn btn-outline-secondary w-100"
                onClick={() => {
                  setSearch("");
                  setAdminStatusFilter("all");
                  setPaymentFilter("all");
                  setCheckedFilter("all");
                }}
                aria-label={t.clearOrderFilters}
              >
                <i className="bi bi-x-lg" aria-hidden="true"></i>
                <span className="ms-2">{t.clearFilters}</span>
              </button>
            </div>
          </div>
        </section>

        <section className="admin-panel admin-orders-table-panel">
          <div className="admin-orders-list-heading">
            <h2>{t.adminOrdersList}</h2>
            <span>{formatTemplate(filteredOrders.length === orders.length ? t.adminOrdersCount : t.adminOrdersFilteredCount, { count: filteredOrders.length, total: orders.length })}</span>
          </div>
          {fetchError ? (
            <div className="admin-orders-state">
              <i className="bi bi-exclamation-circle" aria-hidden="true"></i>
              <span>{fetchError}</span>
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="admin-orders-state">
              <i className="bi bi-inboxes" aria-hidden="true"></i>
              <span>{t.noMatchingOrders}</span>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table align-middle admin-orders-table mb-0">
                <thead>
                  <tr>
                    <th>{t.orderInvoiceNumber}</th>
                    <th>{t.customer}</th>
                    <th>{t.date}</th>
                    <th>{t.orderItems}</th>
                    <th>{t.total}</th>
                    <th>{t.paymentMethod}</th>
                    <th>{t.status}</th>
                    <th>{t.paymentVerification}</th>
                    <th>{t.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOrders.map((order) => {
                    const status = normalizeOrderStatus(order.status);

                    return (
                      <tr key={order.id}>
                        <td>
                          <div className="admin-order-number">
                            <strong>#{order.id}</strong>
                            <small>{getInvoiceNumber(order)}</small>
                            <span className={`admin-order-type-badge ${order.order_type === "walk_in" ? "walk-in" : "online"}`}>
                              {order.order_type === "walk_in" ? t.walkIn : t.online}
                            </span>
                          </div>
                        </td>
                        <td>
                          <div className="admin-order-customer">
                            <strong>{getOrderCustomerName(order, t)}</strong>
                            <small>{order.customer_phone || t.noPhone}</small>
                            {order.customer_email && <small className="admin-order-email" title={order.customer_email}>{order.customer_email}</small>}
                          </div>
                        </td>
                        <td>
                          <span className="admin-order-date">
                            {order.created_at ? <>
                              <span>{new Date(order.created_at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "2-digit" })}</span>
                              <small>{new Date(order.created_at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</small>
                            </> : t.noDate || "-"}
                          </span>
                        </td>
                        <td>
                          <span className="admin-order-items-count">
                            {formatTemplate(getItemCount(order) === 1 ? t.adminOrdersOneItem : t.adminOrdersItems, { count: getItemCount(order) })}
                          </span>
                        </td>
                        <td>
                          <strong className="admin-order-total">
                            ${Number(order.total_amount || 0).toFixed(2)}
                          </strong>
                          {Number(order.discount_amount || 0) > 0 && (
                            <small className="d-block text-muted admin-order-discount">
                              {t.discountAmount}: -$
                              {Number(order.discount_amount || 0).toFixed(2)}
                            </small>
                          )}
                        </td>
                        <td>
                          <span className="admin-order-payment">
                            <i className="bi bi-credit-card-2-front me-1" aria-hidden="true"></i>
                            {getPaymentMethodLabel(order.payment_method)}
                          </span>
                        </td>
                        <td>
                          <select
                            className={`${getStatusSelectClass(status)} form-select-sm admin-order-status-select`}
                            value={status}
                            disabled={updatingId === order.id}
                            onChange={(event) =>
                              updateOrderStatus(order.id, event.target.value)
                            }
                            aria-label={t.updateOrderStatusAria.replace("{id}", order.id)}
                          >
                            <option value="pending">{t.pending}</option>
                            <option value="completed">{t.completed}</option>
                            <option value="cancelled">{t.cancelled}</option>
                          </select>
                        </td>
                        <td>
                          {order.is_checked ? (
                            <span className="admin-order-check-badge is-checked">
                              <i className="bi bi-check2-circle" aria-hidden="true"></i>
                              {t.paymentChecked}
                            </span>
                          ) : (
                            <span className="admin-order-check-badge">
                              <i className="bi bi-clock" aria-hidden="true"></i>
                              {t.paymentNotChecked}
                            </span>
                          )}
                          <div className="admin-order-check-action">
                            {!order.is_checked && (
                              <button
                                type="button"
                                className="btn btn-outline-secondary btn-sm"
                                disabled={checkingId === order.id}
                                onClick={() => checkOrder(order.id)}
                              >
                                <i className="bi bi-check2 me-1" aria-hidden="true"></i>
                                {checkingId === order.id ? t.loading : t.adminOrdersMarkChecked}
                              </button>
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="admin-order-actions">
                            <Link
                              to={`/admin/orders/${order.id}/detail`}
                              className="btn btn-outline-primary btn-sm"
                            >
                              <i className="bi bi-eye me-1" aria-hidden="true"></i>
                              {t.adminOrdersViewOrder}
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    );
  }

  if (user?.role === "customer") {
    return (
      <main className="container customer-order-history customer-orders-compact">
        <header className="customer-orders-heading">
          <button type="button" className="customer-orders-back" aria-label={t.back} onClick={() => navigate(-1)}>
            <i className="bi bi-arrow-left" aria-hidden="true" />
          </button>
          <h1>{getPageTitle()}</h1>
        </header>

        <div className="customer-orders-stats">
          {[
            ["all", t.all, totalOrders],
            ["pending", t.pending, pendingCount],
            ["completed", t.completed, completedCount],
            ["cancelled", t.cancelled, cancelledCount],
          ].map(([status, label, count]) => {
            const selected = customerStatusFilter === status;
            return <button
              type="button"
              className={`customer-orders-stat is-${status}${selected ? " is-selected" : ""}`}
              key={status}
              aria-pressed={selected}
              onClick={() => setCustomerStatusFilter(status)}
            >
              <span>{label}</span>
              <strong>{count}</strong>
            </button>;
          })}
        </div>

        <input
          className="form-control customer-orders-search"
          type="search"
          aria-label={t.searchMyOrders}
          placeholder={t.searchMyOrders}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        {fetchError ? (
          <div className="customer-orders-state is-error" role="alert"><i className="bi bi-exclamation-circle" aria-hidden="true" />{fetchError}</div>
        ) : filteredOrders.length === 0 ? (
          <div className="customer-orders-state" role="status"><i className="bi bi-inboxes" aria-hidden="true" />{customerEmptyMessage}</div>
        ) : filteredOrders.map((order) => {
          const orderDate = order.created_at ? new Date(order.created_at) : null;
          const dateLabel = orderDate && !Number.isNaN(orderDate.getTime())
            ? orderDate.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
            : t.noDate || "-";
          const timeLabel = orderDate && !Number.isNaN(orderDate.getTime())
            ? orderDate.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
            : null;
          const status = normalizeOrderStatus(order.status);
          const statusLabel = status === "completed" ? t.completed : status === "cancelled" ? t.cancelled : t.pending;

          return <article key={order.id} className="customer-orders-card">
            <div className="customer-orders-card-heading">
              <h2>{t.orderNumber} #{order.id}</h2>
              <span className={`customer-orders-status is-${status}`}><i className={`bi ${status === "completed" ? "bi-check-circle-fill" : status === "cancelled" ? "bi-x-circle-fill" : "bi-hourglass-split"}`} aria-hidden="true" />{statusLabel}</span>
            </div>
            <p className="customer-orders-date"><time dateTime={order.created_at || undefined}>{dateLabel}{timeLabel && <> <span aria-hidden="true">·</span> {timeLabel}</>}</time></p>
            <dl className="customer-orders-meta">
              <div><dt>{t.orderItems}</dt><dd>{getItemCount(order)}</dd></div>
              <div><dt>{t.paymentMethod}</dt><dd>{getPaymentMethodLabel(order.payment_method)}</dd></div>
              <div className="customer-orders-total"><dt>{t.total}</dt><dd>${Number(order.total_amount || 0).toFixed(2)}</dd></div>
            </dl>
            <div className="customer-orders-actions">
              <Link to={`/orders/${order.id}/detail`} className="btn btn-primary">{t.viewOrderDetail}</Link>
            </div>
          </article>;
        })}
      </main>
    );
  }

  return (
    <div className="container mt-4 mb-5 customer-order-history">

      {/* TITLE */}
      <h2 className="text-center mb-2">{getPageTitle()}</h2>

      <p className="text-center text-muted">
        {pageSubtitle}
      </p>

      {/* SUMMARY */}
      <div className="row g-3 mb-4 text-center">

        <div className="col-md-3">
          <div className="card p-3 shadow-sm">
            <div className="text-muted small">{t.totalOrders}</div>
            <h3>{totalOrders}</h3>
          </div>
        </div>

        <div className="col-md-3">
          <div className="card p-3 shadow-sm">
            <div className="text-muted small">{t.pending}</div>
            <h3 className="text-warning">{pendingCount}</h3>
          </div>
        </div>

        <div className="col-md-3">
          <div className="card p-3 shadow-sm">
            <div className="text-muted small">{t.completed}</div>
            <h3 className="text-success">{completedCount}</h3>
          </div>
        </div>

        <div className="col-md-3">
          <div className="card p-3 shadow-sm">
            {user?.role === "customer" ? (
              <>
                <div className="text-muted small">{t.cancelled}</div>
                <h3 className="text-danger">{cancelledCount}</h3>
              </>
            ) : (
              <>
                <div className="text-muted small">{t.revenue}</div>
                <h3 className="text-primary">${completedRevenue.toFixed(2)}</h3>
              </>
            )}
          </div>
        </div>

      </div>

      {/* SEARCH */}
      <div className="mb-4">
        <input
          className="form-control"
          placeholder={t.searchCustomer}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* ORDERS */}
      {filteredOrders.map((order) => (
        <div key={order.id} className="card mb-4 shadow-sm">

          {/* HEADER */}
          <div className="card-header d-flex justify-content-between align-items-center">
            <div>
              <strong>{t.orderNumber} #{order.id}</strong>
              <div className="small text-muted">
                {new Date(order.created_at).toLocaleString()}
              </div>
            </div>

            <div className="d-flex gap-2 align-items-center">
              {["admin", "staff"].includes(user?.role) && (
                order.is_checked ? (
                  <span className="btn btn-outline-success btn-sm px-3 disabled">
                    <i className="bi bi-check2-circle me-1"></i>
                    {t.checkedOrder}
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm px-3"
                    disabled={checkingId === order.id}
                    onClick={() => checkOrder(order.id)}
                  >
                    <i className="bi bi-check2 me-1"></i>
                    {checkingId === order.id ? t.loading : t.checkOrder}
                  </button>
                )
              )}

              {getStatusBadge(order.status)}

              <Link
                to={`/orders/${order.id}/detail`}
                className="btn btn-primary btn-sm px-3"
              >
                {t.viewOrderDetail}
              </Link>
            </div>
          </div>

          {/* BODY */}
          <div className="card-body">

            <p><strong>{t.customer}</strong>: {getOrderCustomerName(order, t)}</p>
            <p><strong>{t.phone}</strong>: {order.customer_phone || t.noPhone}</p>
            <DeliverySummary order={order} />
            {Number(order.discount_amount || 0) > 0 && (
              <p>
                <strong>{t.discountAmount}</strong>: -$
                {Number(order.discount_amount || 0).toFixed(2)}
              </p>
            )}
            <p><strong>{t.total}</strong>: ${order.total_amount}</p>

            {/* STATUS UPDATE */}
            {["admin", "staff"].includes(user?.role) && (
              <div className="mb-3">
                <label className="fw-bold">{t.updateStatus}</label>

                <select
                  className={getStatusSelectClass(order.status)}
                  value={order.status}
                  disabled={updatingId === order.id}
                  onChange={(e) =>
                    updateOrderStatus(order.id, e.target.value)
                  }
                >
                  <option value="pending">{t.pending}</option>
                  <option value="completed">{t.completed}</option>
                  <option value="cancelled">{t.cancelled}</option>
                </select>
              </div>
            )}

            {/* TABLE */}
            <table className="table table-bordered">
              <thead>
                <tr>
                  <th>{t.product}</th>
                  <th>{t.price}</th>
                  <th>{t.qty}</th>
                  <th>{t.subtotal}</th>
                </tr>
              </thead>

              <tbody>
                {order.items?.map((item) => {
                  const optionText = getCartOptionText(item, {
                    variantSku: t.variantSku,
                    productCode: t.productCodeSku || "Product Code / SKU",
                    color: t.colors || "Color",
                    size: t.size || "Size",
                    sizeType: t.sizeType || "Size Type",
                    storage: t.storage || "Storage",
                    ram: t.ram || "RAM",
                    screenSize: t.screenSize || "Screen Size",
                  });

                  return (
                    <tr key={item.id}>
                      <td>
                        {item.product_name}
                        {optionText && <small className="d-block text-muted">{optionText}</small>}
                      </td>
                      <td>${item.price}</td>
                      <td>{item.quantity}</td>
                      <td>${item.price * item.quantity}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

          </div>
        </div>
      ))}

      {filteredOrders.length === 0 && (
        <div className="alert alert-secondary text-center">
          {t.noMatchingOrders}
        </div>
      )}
    </div>
  );
}

export default OrderHistory;
