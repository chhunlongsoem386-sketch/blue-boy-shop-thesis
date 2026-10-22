import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { Link, useParams } from "react-router-dom";
import langData from "../lang";
import { getCartOptionRows, resolveCartImageUrl } from "../utils/checkout";
import { getDeliveryDisplayRows, getOrderCustomerName } from "../utils/orderDisplay";
import { notify } from "../utils/notify";

const normalizePaymentMethod = (method) =>
  String(method || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

const normalizeOrderStatus = (status) => String(status || "pending").trim().toLowerCase();

function OrderItemImage({ src, alt, t }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="admin-order-detail-item-image placeholder">
        <i className="bi bi-image" aria-hidden="true"></i>
      </div>
    );
  }

  return (
    <div className="admin-order-detail-item-image">
      <img src={src} alt={alt || t.product} onError={() => setFailed(true)} />
    </div>
  );
}

function AdminOrderDetail({ lang }) {
  const { id } = useParams();
  const t = langData[lang] || langData.EN;
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [productImageMap, setProductImageMap] = useState({});

  const fetchOrder = async () => {
    try {
      setError("");
      setLoading(true);
      const [orderRes, productsRes] = await Promise.all([
        axios.get(`/orders/${id}`),
        axios.get("/products").catch(() => ({ data: [] })),
      ]);
      const products = Array.isArray(productsRes.data)
        ? productsRes.data
        : Array.isArray(productsRes.data?.data)
          ? productsRes.data.data
          : [];
      const imageMap = products.reduce((map, product) => {
        if (product?.id) {
          map[product.id] = product.image_url || product.image || "";
        }

        return map;
      }, {});

      setProductImageMap(imageMap);
      setOrder(orderRes.data);
    } catch (err) {
      console.error(t.failedToFetchOrdersLog || t.failedToFetchOrders, err);
      setError(err.response?.data?.message || t.failedToFetchOrders);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrder();
  }, [id]);

  const invoiceNumber = useMemo(() => {
    if (!order) return "";

    return `INV-${new Date(order.created_at || Date.now()).getFullYear()}-${String(
      order.id
    ).padStart(4, "0")}`;
  }, [order]);

  const currency = (value) => `$${Number(value || 0).toFixed(2)}`;

  const getStatusLabel = (status) => {
    const normalized = normalizeOrderStatus(status);
    return t[normalized] || status || t.pending;
  };

  const getStatusBadgeClass = (status) => {
    const normalized = normalizeOrderStatus(status);
    if (normalized === "completed") return "success";
    if (normalized === "cancelled") return "danger";
    return "warning";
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

  const updateOrderStatus = async (newStatus) => {
    if (!order) return;

    try {
      setUpdatingStatus(true);
      await axios.put(`/orders/${order.id}/status`, { status: newStatus });
      setOrder((current) => ({ ...current, status: newStatus }));
      notify.success(t.orderStatusUpdated || t.orderStatusUpdatedAudit);
    } catch (err) {
      console.error(t.failedToUpdateOrderStatusLog, err);
      notify.error(err.response?.data?.message || t.failedToUpdateStatus);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const markPaymentChecked = async () => {
    if (!order) return;

    try {
      setCheckingPayment(true);
      const res = await axios.put(`/orders/${order.id}/checked`);
      setOrder((current) => ({ ...current, ...(res.data?.order || {}), is_checked: true }));
      notify.success(t.paymentCheckedMessage);
    } catch (err) {
      console.error(t.failedToCheckOrder, err);
      notify.error(err.response?.data?.message || t.failedToCheckOrder);
    } finally {
      setCheckingPayment(false);
    }
  };

  const cleanValue = (value) => {
    if (value === undefined || value === null || String(value).trim() === "") {
      return t.notProvided || t.notAvailable || "-";
    }

    return value;
  };

  const itemVariantRows = (item) =>
    getCartOptionRows(item, {
      variantSku: t.variantSku,
      productCode: false,
      color: t.colors || t.color,
      size: t.size,
      sizeType: t.sizeType,
      storage: t.storage,
      ram: t.ram,
      screenSize: t.screenSize,
    });

  const getItemImageUrl = (item) => {
    const imageSource =
      item?.image_url ||
      item?.image ||
      item?.product?.image_url ||
      item?.product?.image ||
      productImageMap[item?.product_id];

    return resolveCartImageUrl({ image_url: imageSource });
  };

  if (loading) {
    return (
      <div className="admin-order-detail-page">
        <section className="admin-panel admin-orders-state">
          <i className="bi bi-arrow-repeat" aria-hidden="true"></i>
          <span>{t.loading}</span>
        </section>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="admin-order-detail-page">
        <section className="admin-panel admin-orders-state">
          <i className="bi bi-exclamation-circle" aria-hidden="true"></i>
          <span>{error || t.invoiceNotFound}</span>
          <Link to="/admin/orders" className="btn btn-outline-primary btn-sm">
            {t.backToOrders}
          </Link>
        </section>
      </div>
    );
  }

  const status = normalizeOrderStatus(order.status);
  const items = order.items || [];
  const itemsSubtotal = items.reduce(
    (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0),
    0
  );
  const subtotalAmount = Number(order.subtotal_amount || itemsSubtotal);
  const discountAmount = Number(order.discount_amount || 0);
  const shippingFee = Number(order.shipping_fee || 0);
  const totalAmount = Number(order.total_amount || subtotalAmount + shippingFee);
  const deliveryRows = getDeliveryDisplayRows(order, t);
  const orderTypeLabel = order.order_type === "walk_in" ? t.walkIn : t.online;
  const timelineRows = [
    [t.orderPlaced, order.created_at ? new Date(order.created_at).toLocaleString() : null],
    [t.lastUpdated, order.updated_at ? new Date(order.updated_at).toLocaleString() : null],
    [t.checkedAt, order.checked_at ? new Date(order.checked_at).toLocaleString() : null],
  ].filter(([, value]) => value);

  if (order.checked_by) {
    timelineRows.push([t.checkedBy, `#${order.checked_by}`]);
  }

  return (
    <div className="admin-order-detail-page">
      <section className="admin-order-detail-header">
        <div className="admin-order-detail-hero-icon" aria-hidden="true">
          <i className="bi bi-box-seam"></i>
        </div>
        <div>
          <span className="admin-panel-kicker">{t.orderDetail}</span>
          <div className="admin-order-detail-title-row">
            <h1>{t.orderNumber} #{order.id}</h1>
            <span className={`admin-order-detail-status ${getStatusBadgeClass(status)}`}>
              {getStatusLabel(status)}
            </span>
          </div>
          <p>{t.invoice}: <strong>{invoiceNumber}</strong></p>
          <small>{order.created_at ? new Date(order.created_at).toLocaleString() : t.noDate || "-"}</small>
        </div>

        <div className="admin-order-detail-actions">
          <Link to="/admin/orders" className="btn btn-outline-secondary">
            <i className="bi bi-arrow-left me-1" aria-hidden="true"></i>
            {t.backToOrders}
          </Link>
          <Link to={`/admin/orders/${order.id}`} className="btn btn-outline-primary">
            <i className="bi bi-printer me-1" aria-hidden="true"></i>
            {t.printInvoice}
          </Link>
          <Link to={`/admin/orders/${order.id}`} className="btn btn-outline-success">
            <i className="bi bi-file-earmark-arrow-down me-1" aria-hidden="true"></i>
            {t.downloadPdf}
          </Link>
        </div>
      </section>

      <section className="admin-order-detail-info-grid">
        <article className="admin-order-detail-card">
          <header>
            <h2><i className="bi bi-person" aria-hidden="true"></i>{t.customerInformation}</h2>
          </header>
          <div className="admin-order-detail-compact-list">
            <p><span>{t.customerName}</span><strong>{getOrderCustomerName(order, t)}</strong></p>
            <p><span>{t.phone}</span><strong>{cleanValue(order.customer_phone)}</strong></p>
            <p><span>{t.email}</span><strong>{cleanValue(order.customer_email)}</strong></p>
            <p><span>{t.telegram}</span><strong>{cleanValue(order.telegram_number)}</strong></p>
          </div>
        </article>

        <article className="admin-order-detail-card">
          <header>
            <h2><i className="bi bi-geo-alt" aria-hidden="true"></i>{t.deliveryInformation}</h2>
          </header>
          <div className="admin-order-detail-compact-list">
            {deliveryRows.map(([label, value]) => (
              <p key={label}>
                <span>{label}</span>
                <strong>{cleanValue(value)}</strong>
              </p>
            ))}
          </div>
        </article>

        <article className="admin-order-detail-card">
          <header>
            <h2><i className="bi bi-credit-card-2-front" aria-hidden="true"></i>{t.paymentInformation}</h2>
          </header>
          <div className="admin-order-detail-compact-list">
            <p><span>{t.orderType}</span><strong>{orderTypeLabel}</strong></p>
            <p><span>{t.paymentMethod}</span><strong>{getPaymentMethodLabel(order.payment_method)}</strong></p>
            <p>
              <span>{t.paymentVerification}</span>
              <strong>
                <span className={`admin-order-check-badge ${order.is_checked ? "is-checked" : ""}`}>
                  <i className={`bi ${order.is_checked ? "bi-check2-circle" : "bi-clock"}`} aria-hidden="true"></i>
                  {order.is_checked ? t.paymentChecked : t.paymentNotChecked}
                </span>
              </strong>
            </p>
            {order.checked_at && (
              <p><span>{t.checkedAt}</span><strong>{new Date(order.checked_at).toLocaleString()}</strong></p>
            )}
            {order.checked_by && (
              <p><span>{t.checkedBy}</span><strong>#{order.checked_by}</strong></p>
            )}
            {!order.is_checked && (
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm"
                disabled={checkingPayment}
                onClick={markPaymentChecked}
              >
                <i className="bi bi-check2 me-1" aria-hidden="true"></i>
                {checkingPayment ? t.loading : t.markPaymentChecked}
              </button>
            )}
          </div>
        </article>

        <article className="admin-order-detail-card">
          <header>
            <h2><i className="bi bi-shield-check" aria-hidden="true"></i>{t.orderStatus}</h2>
          </header>
          <div className="admin-order-detail-status-card">
            <span className={`admin-order-detail-status ${getStatusBadgeClass(status)}`}>
              {getStatusLabel(status)}
            </span>
            <select
              className={getStatusSelectClass(status)}
              value={status}
              disabled={updatingStatus}
              onChange={(event) => updateOrderStatus(event.target.value)}
              aria-label={t.updateOrderStatusAria.replace("{id}", order.id)}
            >
              <option value="pending">{t.pending}</option>
              <option value="completed">{t.completed}</option>
              <option value="cancelled">{t.cancelled}</option>
            </select>
          </div>
        </article>
      </section>

      <div className="admin-order-detail-layout">
        <main className="admin-order-detail-main">
          <section className="admin-order-detail-card">
            <header>
              <h2><i className="bi bi-box-seam" aria-hidden="true"></i>{t.orderItems}</h2>
            </header>
            <div className="admin-order-detail-items-table">
              <div className="admin-order-detail-items-head">
                <span>#</span>
                <span>{t.product}</span>
                <span>{t.sku}</span>
                <span>{t.variant}</span>
                <span>{t.unitPrice}</span>
                <span>{t.qty}</span>
                <span>{t.total}</span>
              </div>
              {items.map((item, index) => {
                const imageUrl = getItemImageUrl(item);
                const lineTotal = Number(item.price || 0) * Number(item.quantity || 0);
                const variantText = itemVariantRows(item)
                  .filter(([label]) => label !== t.variantSku)
                  .map(([, value]) => value)
                  .join(" / ");
                const sku = item?.variant_sku || item?.variant?.variant_sku || item?.product_code || "-";

                return (
                  <article className="admin-order-detail-item-row" key={item.id}>
                    <div className="admin-order-detail-item-index">{index + 1}</div>
                    <div className="admin-order-detail-product-cell">
                      <OrderItemImage src={imageUrl} alt={item.product_name} t={t} />
                      <div>
                        <strong>{cleanValue(item.product_name)}</strong>
                        <small>{t.productCodeSku}: {cleanValue(item.product_code)}</small>
                      </div>
                    </div>
                    <div className="admin-order-detail-sku-cell" data-label={t.sku}>{sku}</div>
                    <div className="admin-order-detail-variant-cell" data-label={t.variant}>{variantText || "-"}</div>
                    <div data-label={t.unitPrice}>{currency(item.price)}</div>
                    <div data-label={t.qty}>{item.quantity}</div>
                    <div className="admin-order-detail-line-total" data-label={t.total}>{currency(lineTotal)}</div>
                  </article>
                );
              })}
            </div>
          </section>
        </main>

        <aside className="admin-order-detail-side">
          <section className="admin-order-detail-card">
            <header>
              <h2><i className="bi bi-receipt" aria-hidden="true"></i>{t.orderSummary}</h2>
            </header>
            <div className="admin-order-detail-totals">
              <div>
                <span>{t.subtotal}</span>
                <strong>{currency(subtotalAmount)}</strong>
              </div>
              <div>
                <span>{t.repeatCustomerOffer || t.discountAmount}</span>
                <strong>-{currency(discountAmount)}</strong>
              </div>
              <div>
                <span>{t.shippingFee || t.shipping}</span>
                <strong>{currency(shippingFee)}</strong>
              </div>
              <div className="grand">
                <span>{t.total}</span>
                <strong>{currency(totalAmount)}</strong>
              </div>
            </div>
          </section>

          <section className="admin-order-detail-card">
            <header>
              <h2><i className="bi bi-clock-history" aria-hidden="true"></i>{t.orderTimeline}</h2>
            </header>
            <div className="admin-order-detail-stack">
              {timelineRows.map(([label, value]) => (
                <div key={label}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
          </section>

          <section className="admin-order-detail-card">
            <header>
              <h2><i className="bi bi-lightning-charge" aria-hidden="true"></i>{t.orderActions}</h2>
            </header>
            <div className="admin-order-detail-action-list">
              <Link to={`/admin/orders/${order.id}`} className="btn btn-primary btn-sm">
                {t.viewInvoice}
              </Link>
              <Link to={`/admin/orders/${order.id}`} className="btn btn-outline-primary btn-sm">
                {t.printInvoice}
              </Link>
              <Link to={`/admin/orders/${order.id}`} className="btn btn-outline-success btn-sm">
                {t.downloadPdf}
              </Link>
              <Link to="/admin/orders" className="btn btn-outline-secondary btn-sm">
                {t.backToOrders}
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

export default AdminOrderDetail;
