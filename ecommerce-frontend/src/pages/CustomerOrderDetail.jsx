import { formatOrderShipping, formatPersistedOrderAmount, persistedOrderAmount } from "../utils/orderAmounts";
import { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { Link, useNavigate, useParams } from "react-router-dom";
import langData from "../lang";
import { canResumeOrderPayment, isOrderEligibleForPaymentResume } from "../utils/paymentRecovery";
import "./customer-order-detail.css";
import { getCartItemOptions, resolveCartImageUrl } from "../utils/checkout";
import { getDeliveryDisplayRows, getOrderCustomerName, getOrderShippingMethod } from "../utils/orderDisplay";

const normalizePaymentMethod = (method) =>
  String(method || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

const normalizeOrderStatus = (status) => String(status || "pending").trim().toLowerCase();

function CustomerOrderDetail({ lang }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const t = langData[lang] || langData.EN;
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [productImageMap, setProductImageMap] = useState({});
  const [recoverablePayment, setRecoverablePayment] = useState(null);
  const [resumePaymentLoading, setResumePaymentLoading] = useState(false);
  const [resumePaymentError, setResumePaymentError] = useState("");
  const resumePaymentInFlight = useRef(false);

  useEffect(() => {
    let ignore = false;

    const fetchOrder = async () => {
      try {
        setError("");
        setLoading(true);
        setRecoverablePayment(null);
        setResumePaymentError("");
        const [orderRes, productsRes] = await Promise.all([
          axios.get(`/orders/${id}`),
          axios.get("/products").catch(() => ({ data: [] })),
        ]);

        if (ignore) return;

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

        if (isOrderEligibleForPaymentResume(orderRes.data)) {
          try {
            const recoveryRes = await axios.get("/me/recoverable-payment");
            if (!ignore && canResumeOrderPayment(orderRes.data, recoveryRes.data?.recoverable_payment)) {
              setRecoverablePayment(recoveryRes.data.recoverable_payment);
            }
          } catch {
            // Payment recovery is optional; keep the order detail available.
          }
        }
      } catch (err) {
        if (!ignore) {
          console.error(t.failedToFetchOrdersLog || t.failedToFetchOrders, err);
          setError(err.response?.data?.message || t.failedToFetchOrders);
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    };

    fetchOrder();

    return () => {
      ignore = true;
    };
  }, [id, t.failedToFetchOrders, t.failedToFetchOrdersLog]);

  const resumePayment = async () => {
    if (resumePaymentInFlight.current || !order) return;
    resumePaymentInFlight.current = true;
    let navigated = false;
    setResumePaymentLoading(true);
    setResumePaymentError("");

    try {
      // Recheck the customer-owned recovery record immediately before leaving
      // the order page so a payment approved since the initial load is not resumed.
      const { data } = await axios.get("/me/recoverable-payment");
      const latestPayment = data?.recoverable_payment;
      if (!canResumeOrderPayment(order, latestPayment)) {
        setRecoverablePayment(null);
        const latestOrder = await axios.get(`/orders/${id}`);
        if (String(latestOrder.data?.id) === String(id)) setOrder(latestOrder.data);
        return;
      }

      setRecoverablePayment(latestPayment);
      navigated = true;
      navigate(`/aba-payment/${encodeURIComponent(latestPayment.merchant_tran_id)}`);
    } catch {
      setResumePaymentError(t.resumePaymentCheckFailed);
      toast.error(t.resumePaymentCheckFailed);
    } finally {
      resumePaymentInFlight.current = false;
      if (!navigated) setResumePaymentLoading(false);
    }
  };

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

  const getPaymentMethodLabel = (method) => {
    const normalized = normalizePaymentMethod(method);

    if (["cash_on_delivery", "cod", "cash"].includes(normalized) || normalized.includes("cash")) {
      return t.paymentCash || t.cashOnDelivery;
    }

    if (normalized === "aba") return t.paymentAba;
    if (normalized === "acleda") return t.paymentAcleda;
    if (normalized === "khqr") return t.paymentKhqr;
    if (["direct_bank_transfer", "bank_transfer"].includes(normalized) || normalized.includes("bank_transfer")) {
      return t.directBankTransfer;
    }

    return method || "-";
  };

  const cleanValue = (value) => {
    if (value === undefined || value === null || String(value).trim() === "") {
      return t.notProvided || t.notAvailable || "-";
    }

    return value;
  };

  const getCustomerVariantText = (item) => {
    const { color, size } = getCartItemOptions(item);
    const selectedColor = String(color || "").trim();
    const selectedSize = String(size || "").trim();

    if (selectedColor && selectedSize) return `${selectedColor} · ${t.size} ${selectedSize}`;
    if (selectedSize) return `${t.size} ${selectedSize}`;
    return selectedColor;
  };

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
      <div className="admin-order-detail-page customer-order-detail">
        <section className="admin-panel admin-orders-state">
          <i className="bi bi-arrow-repeat" aria-hidden="true"></i>
          <span>{t.loading}</span>
        </section>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="admin-order-detail-page customer-order-detail">
        <section className="admin-panel admin-orders-state">
          <i className="bi bi-exclamation-circle" aria-hidden="true"></i>
          <span>{error || t.orderNotFound || t.invoiceNotFound}</span>
          <Link to="/orders" className="btn btn-outline-primary btn-sm">
            {t.backToOrders}
          </Link>
        </section>
      </div>
    );
  }

  const status = normalizeOrderStatus(order.status);
  const items = order.items || [];
  const subtotalAmount = formatPersistedOrderAmount(order.subtotal_amount, t);
  const discountAmount = persistedOrderAmount(order.discount_amount);
  const shippingDisplay = formatOrderShipping(order, t);
  const isFreeShipping = order.order_type !== "walk_in" && persistedOrderAmount(order.shipping_fee) === 0;
  const savedShippingDestination = order.delivery_location
    ? `${t.deliveryLocation}: ${order.delivery_location}${order.province ? ` · ${order.province}` : ""}`
    : order.province
      ? `${t.province}: ${order.province}`
      : "";
  const totalAmount = formatPersistedOrderAmount(order.total_amount, t);
  const deliveryRows = getDeliveryDisplayRows(order, t);
  const orderTypeLabel = order.order_type === "walk_in" ? t.walkIn : t.online;
  const timelineRows = [
    [t.orderPlaced, order.created_at ? new Date(order.created_at).toLocaleString() : null],
    [t.lastUpdated, order.updated_at ? new Date(order.updated_at).toLocaleString() : null],
  ].filter(([, value]) => value);

  return (
    <div className="admin-order-detail-page customer-order-detail">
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
        <div className="admin-order-detail-actions customer-order-detail-actions">
          <Link to="/orders" className="btn btn-outline-secondary">
            <i className="bi bi-arrow-left me-1" aria-hidden="true"></i>
            {t.backToOrders}
          </Link>
          <Link to={`/orders/${order.id}`} className="btn btn-outline-primary">
            <i className="bi bi-printer me-1" aria-hidden="true"></i>
            {t.printInvoice}
          </Link>
          <Link to={`/orders/${order.id}`} className="btn btn-outline-success">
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
            {deliveryRows.length > 0 ? (
              deliveryRows.map(([label, value]) => (
                <p key={label}>
                  <span>{label}</span>
                  <strong>{cleanValue(value)}</strong>
                </p>
              ))
            ) : (
              <p><span>{t.deliveryInformation}</span><strong>{t.noDelivery}</strong></p>
            )}
          </div>
        </article>

        <article className="admin-order-detail-card">
          <header>
            <h2><i className="bi bi-credit-card-2-front" aria-hidden="true"></i>{t.paymentInformation}</h2>
          </header>
          <div className="admin-order-detail-compact-list">
            <p><span>{t.orderType}</span><strong>{orderTypeLabel}</strong></p>
            <p><span>{t.paymentMethod}</span><strong>{getPaymentMethodLabel(order.payment_method)}</strong></p>
          </div>
          {recoverablePayment && (
            <div className="customer-order-resume-payment">
              <p><span>{t.paymentStatus}</span><strong>{t[`paymentSimulatorStatus_${recoverablePayment.status}`] || recoverablePayment.status}</strong></p>
              <button type="button" className="btn btn-primary" onClick={resumePayment} disabled={resumePaymentLoading}>
                {resumePaymentLoading ? t.loading : t.resumePayment}
              </button>
              {resumePaymentError && <p className="customer-order-resume-payment__error" role="alert">{resumePaymentError}</p>}
            </div>
          )}
        </article>

        <article className="admin-order-detail-card customer-order-status-card" aria-label={t.orderStatus}>
          <header>
            <h2><i className="bi bi-shield-check" aria-hidden="true"></i>{t.orderStatus}</h2>
          </header>
          <div className="admin-order-detail-status-card">
            <span className={`admin-order-detail-status ${getStatusBadgeClass(status)}`}>
              {getStatusLabel(status)}
            </span>
          </div>
        </article>
      </section>

      <div className="admin-order-detail-layout">
        <main className="admin-order-detail-main">
          <section className="admin-order-detail-card">
            <header>
              <h2><i className="bi bi-box-seam" aria-hidden="true"></i>{t.orderItems}</h2>
            </header>
            <div className="admin-order-detail-items-table" role="table" aria-label={t.orderItems}>
              <div className="admin-order-detail-items-head" role="row">
                <span role="columnheader">#</span>
                <span role="columnheader">{t.product}</span>
                <span role="columnheader">{t.sku}</span>
                <span role="columnheader">{t.variant}</span>
                <span role="columnheader">{t.unitPrice}</span>
                <span role="columnheader">{t.qty}</span>
                <span role="columnheader">{t.total}</span>
              </div>
              {items.map((item, index) => {
                const imageUrl = getItemImageUrl(item);
                const lineTotal = Number(item.price || 0) * Number(item.quantity || 0);
                const variantText = getCustomerVariantText(item);
                const sku = item?.variant_sku || item?.variant?.variant_sku || "";

                return (
                  <article className="admin-order-detail-item-row" key={item.id} role="row">
                    <div className="admin-order-detail-item-index" role="cell">{index + 1}</div>
                    <div className="admin-order-detail-product-cell" role="cell">
                      <div className={imageUrl ? "admin-order-detail-item-image" : "admin-order-detail-item-image placeholder"}>
                        {imageUrl ? (
                          <img src={imageUrl} alt={item.product_name || t.product} />
                        ) : (
                          <i className="bi bi-image" aria-hidden="true"></i>
                        )}
                      </div>
                      <div>
                        <strong>{cleanValue(item.product_name)}</strong>
                        <small>{t.productCodeSku}: {cleanValue(item.product_code)}</small>
                      </div>
                    </div>
                    <div className="admin-order-detail-sku-cell" data-label={t.sku} role="cell">{sku || "—"}</div>
                    <div className="admin-order-detail-variant-cell" data-label={t.variant} role="cell">{variantText}</div>
                    <div data-label={t.unitPrice} role="cell">{currency(item.price)}</div>
                    <div data-label={t.qty} role="cell">{item.quantity}</div>
                    <div className="admin-order-detail-line-total" data-label={t.total} role="cell">{currency(lineTotal)}</div>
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
                <strong>{subtotalAmount}</strong>
              </div>
              <div>
                <span><i className="bi bi-tag" aria-hidden="true" /> {t.discountAmount}</span>
                <strong>{discountAmount === null ? t.notAvailable : `-${currency(discountAmount)}`}</strong>
              </div>
              <div className="customer-order-detail-shipping-row">
                <span><i className="bi bi-truck" aria-hidden="true" /> {t.shippingFee || t.shipping}</span>
                {getOrderShippingMethod(order) && <small className="customer-order-detail__reason">{getOrderShippingMethod(order)}</small>}
                {savedShippingDestination && <small className="customer-order-detail__reason">{savedShippingDestination}</small>}
                <strong className={isFreeShipping ? "customer-order-detail__free" : undefined}>{shippingDisplay}</strong>
              </div>
              <div className="grand">
                <span>{t.total}</span>
                <strong>{totalAmount}</strong>
              </div>
            </div>
          </section>

          <section className="admin-order-detail-card">
            <header>
              <h2><i className="bi bi-clock-history" aria-hidden="true"></i>{t.orderTimeline}</h2>
            </header>
            <div className="admin-order-detail-stack customer-order-detail-timeline">
              {timelineRows.map(([label, value]) => (
                <div key={label}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

export default CustomerOrderDetail;
