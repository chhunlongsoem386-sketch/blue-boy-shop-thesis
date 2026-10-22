import { formatOrderShipping, formatPersistedOrderAmount, persistedOrderAmount } from "../utils/orderAmounts";
import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Link, useParams } from "react-router-dom";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import langData from "../lang";
import { getCartOptionRows } from "../utils/checkout";
import { notify } from "../utils/notify";
import { getDeliveryDisplayRows, getOrderCustomerName, getOrderShippingMethod } from "../utils/orderDisplay";

function Invoice({ lang, mode = "customer" }) {
  const { id } = useParams();
  const t = langData[lang] || langData.EN;
  const brandName = t.invoiceBrandName || "Blue Boy";
  const backToOrdersPath = mode === "admin" ? "/admin/orders" : "/orders";
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const invoiceRef = useRef(null);

  const invoiceNumber = order
    ? `INV-${new Date(order.created_at || Date.now()).getFullYear()}-${String(
        order.id
      ).padStart(4, "0")}`
    : "";

  useEffect(() => {
    const fetchOrder = async () => {
      try {
        const res = await axios.get(`/orders/${id}`);
        setOrder(res.data);
      } catch (error) {
        console.error(t.failedToLoadInvoiceLog, error);
      } finally {
        setLoading(false);
      }
    };

    fetchOrder();
  }, [id]);

  const downloadPdf = async () => {
    if (!invoiceRef.current || !order) return;

    try {
      setDownloadingPdf(true);

      const canvas = await html2canvas(invoiceRef.current, {
        scale: 3,
        useCORS: true,
        backgroundColor: "#ffffff",
      });

      const imgData = canvas.toDataURL("image/png");
      const pdf = new jsPDF("p", "mm", "a4");
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();
      const margin = 8;
      const maxWidth = pdfWidth - margin * 2;
      const maxHeight = pdfHeight - margin * 2;

      let imgWidth = maxWidth;
      let imgHeight = (canvas.height * imgWidth) / canvas.width;

      if (imgHeight > maxHeight) {
        imgHeight = maxHeight;
        imgWidth = (canvas.width * imgHeight) / canvas.height;
      }

      pdf.addImage(
        imgData,
        "PNG",
        (pdfWidth - imgWidth) / 2,
        (pdfHeight - imgHeight) / 2,
        imgWidth,
        imgHeight
      );
      pdf.save(`${invoiceNumber}.pdf`);
    } catch (error) {
      console.error(t.failedToDownloadPdfLog, error);
      notify.error(t.failedToDownloadPdf);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const getStatusLabel = (status) => {
    const normalizedStatus = status || "pending";
    return t[normalizedStatus] || normalizedStatus;
  };

  const getPaymentMethodLabel = (method) => {
    const normalized = String(method || "")
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "_");

    if (["cash", "cod", "cash_on_delivery"].includes(normalized) || normalized.includes("cash")) {
      return t.paymentCash || t.cashOnDelivery || method || "-";
    }

    if (normalized === "aba") return t.paymentAba || "ABA";
    if (normalized === "acleda") return t.paymentAcleda || "ACLEDA";
    if (normalized === "khqr") return t.paymentKhqr || "KHQR";
    if (["direct_bank_transfer", "bank_transfer"].includes(normalized) || normalized.includes("bank_transfer")) {
      return t.directBankTransfer || method || "-";
    }

    return method || "-";
  };

  const getWatermarkText = (status) => {
    const normalizedStatus = status || "pending";

    if (normalizedStatus === "completed") return t.paidWatermark;
    if (normalizedStatus === "cancelled") return t.cancelledWatermark;
    return t.pendingWatermark;
  };

  const getWatermarkColor = (status) => {
    const normalizedStatus = status || "pending";

    if (normalizedStatus === "completed") return "rgba(25,135,84,0.12)";
    if (normalizedStatus === "cancelled") return "rgba(220,53,69,0.12)";
    return "rgba(255,193,7,0.14)";
  };

  const getItemVariantParts = (item) => {
    const optionRows = getCartOptionRows(item, {
      variantSku: false,
      productCode: false,
      color: t.colors || "Color",
      size: t.size || "Size",
      sizeType: t.sizeType || "Size Type",
      storage: t.storage || "Storage",
      ram: t.ram || "RAM",
      screenSize: t.screenSize || "Screen Size",
    });
    const sku = item?.variant_sku || item?.variant?.variant_sku || item?.product_code || item?.productCode;
    const values = optionRows.map(([, value]) => value);

    return [sku, ...values].filter((value) => value !== undefined && value !== null && String(value).trim());
  };

  if (loading) {
    return <div className="container mt-4">{t.loadingInvoice}</div>;
  }

  if (!order) {
    return (
      <div className="container mt-4">
        <div className="alert alert-danger">{t.invoiceNotFound}</div>
      </div>
    );
  }

  const subtotalAmount = formatPersistedOrderAmount(order.subtotal_amount, t);
  const discountAmount = persistedOrderAmount(order.discount_amount);
  const shippingDisplay = formatOrderShipping(order, t);
  const totalAmount = formatPersistedOrderAmount(order.total_amount, t);
  const status = order.status || "pending";
  const deliveryRows = getDeliveryDisplayRows(order, t);
  const isWalkInOrder = order.order_type === "walk_in";
  const orderTypeLabel = isWalkInOrder ? t.walkIn : t.online;

  return (
    <div className="invoice-screen">
      <style>{`
        .invoice-shipping-carrier { display: block; font-size: .8em; font-weight: 400; }
        @page {
          size: A4 portrait;
          margin: 6mm;
        }

        @media print {
          html,
          body {
            background: #fff !important;
            width: 210mm !important;
            min-height: 297mm !important;
            margin: 0 !important;
            padding: 0 !important;
          }

          .no-print,
          .navbar,
          .topbar,
          .admin-sidebar,
          .admin-topbar,
          .admin-sidebar-frame,
          footer {
            display: none !important;
          }

          .admin-shell,
          .admin-main,
          .admin-content {
            display: block !important;
            min-height: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #fff !important;
          }

          .invoice-screen {
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #fff !important;
          }

          .invoice-page {
            margin: 0 auto !important;
            padding: 4mm !important;
            width: 198mm !important;
            max-width: 198mm !important;
            min-height: auto !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            border: none !important;
            overflow: visible !important;
            font-size: 9px !important;
            line-height: 1.18 !important;
          }

          .invoice-pro-header,
          .invoice-details-card,
          .invoice-bottom-grid,
          .invoice-footer {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }

          .invoice-items-table tr {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }

          .invoice-logo,
          .invoice-logo-word {
            width: 42px !important;
            height: 42px !important;
            border-radius: 8px !important;
            padding: 3px !important;
          }

          .invoice-brand-block {
            gap: 8px !important;
          }

          .invoice-brand-block h3 {
            font-size: 18px !important;
            margin-bottom: 2px !important;
          }

          .invoice-brand-block p,
          .invoice-detail-row,
          .invoice-items-table td,
          .invoice-item-meta,
          .invoice-note-box span,
          .invoice-footer,
          .invoice-totals-box strong {
            font-size: 8px !important;
          }

          .invoice-meta-block h4 {
            font-size: 18px !important;
            margin: 2px 0 5px !important;
          }

          .invoice-status {
            padding: 4px 8px !important;
            font-size: 8px !important;
          }

          .invoice-pro-divider {
            margin: 8px 0 !important;
          }

          .invoice-details-card,
          .invoice-items-panel,
          .invoice-note-box,
          .invoice-totals-box {
            border-radius: 8px !important;
            padding: 5px !important;
          }

          .invoice-details-grid {
            grid-template-columns: repeat(3, 1fr) !important;
            gap: 4px !important;
          }

          .invoice-detail-list {
            gap: 2px !important;
          }

          .invoice-items-panel {
            margin-top: 5px !important;
          }

          .invoice-details-card h5,
          .invoice-items-panel h5,
          .invoice-totals-box span {
            font-size: 8px !important;
            margin-bottom: 2px !important;
          }

          .invoice-items-table th,
          .invoice-items-table td {
            padding: 2.5px 4px !important;
            font-size: 8px !important;
          }

          .invoice-item-name {
            font-size: 8.5px !important;
          }

          .invoice-bottom-grid {
            grid-template-columns: 1fr 50mm !important;
            gap: 5px !important;
            margin-top: 5px !important;
          }

          .invoice-footer {
            margin-top: 5px !important;
            padding-top: 4px !important;
          }

          .invoice-footer p,
          .invoice-footer span {
            font-size: 8px !important;
          }

          .invoice-totals-box div {
            padding: 2px 0 !important;
          }

          .invoice-grand-total span,
          .invoice-grand-total strong {
            font-size: 12px !important;
          }

          .invoice-watermark {
            font-size: 34px !important;
          }

          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>

      <div className="invoice-toolbar no-print">
        <button className="invoice-action invoice-action-outline" onClick={() => window.print()}>
          <i className="bi bi-printer" aria-hidden="true"></i>
          <span>{t.printInvoice}</span>
        </button>
        <button
          className="invoice-action invoice-action-success"
          onClick={downloadPdf}
          disabled={downloadingPdf}
        >
          <i className="bi bi-file-earmark-arrow-down" aria-hidden="true"></i>
          <span>{downloadingPdf ? t.downloadingPdf : t.downloadPdf}</span>
        </button>
        <Link to={backToOrdersPath} className="invoice-action invoice-action-primary">
          <i className="bi bi-arrow-left" aria-hidden="true"></i>
          <span>{t.backToOrders}</span>
        </Link>
      </div>

      <article ref={invoiceRef} className="invoice-page invoice-pro-page">
        <div
          className="invoice-watermark"
          style={{ color: getWatermarkColor(order.status) }}
        >
          {getWatermarkText(order.status)}
        </div>

        <div className="invoice-content">
          <header className="invoice-pro-header">
            <div className="invoice-brand-block">
              <img className="invoice-logo" src="/images/profile.jpg" alt={brandName} />
              <div>
                <h3>{brandName}</h3>
                <p>{t.shopLocation}</p>
                <p>{t.phone}: 087-927-386</p>
              </div>
            </div>

            <div className="invoice-meta-block">
              <span>{t.invoice}</span>
              <h4>{invoiceNumber}</h4>
              <strong className={`invoice-status invoice-status-${status}`}>
                {getStatusLabel(status)}
              </strong>
            </div>
          </header>

          <div className="invoice-pro-divider" />

          <section className="invoice-details-grid">
            <div className="invoice-details-card">
              <h5>{t.customer}</h5>
              <div className="invoice-detail-list">
                <p className="invoice-detail-row">
                  <span>{t.customerName}</span>
                  <strong>{getOrderCustomerName(order, t)}</strong>
                </p>
                <p className="invoice-detail-row">
                  <span>{t.phone}</span>
                  <strong>{order.customer_phone}</strong>
                </p>
                <p className="invoice-detail-row">
                  <span>{t.email}</span>
                  <strong>{order.customer_email || "-"}</strong>
                </p>
                <p className="invoice-detail-row">
                  <span>{t.date}</span>
                  <strong>
                    {order.created_at
                      ? new Date(order.created_at).toLocaleString()
                      : t.noDate}
                  </strong>
                </p>
              </div>
            </div>

            <div className="invoice-details-card">
              <h5>{t.delivery}</h5>
              <div className="invoice-detail-list">
                {deliveryRows.map(([label, value]) => (
                  <p className="invoice-detail-row" key={label}>
                    <span>{label}</span>
                    <strong>{value}</strong>
                  </p>
                ))}
              </div>
            </div>

            <div className="invoice-details-card">
              <h5>{t.payment}</h5>
              <div className="invoice-detail-list">
                <p className="invoice-detail-row">
                  <span>{t.orderId}</span>
                  <strong>#{order.id}</strong>
                </p>
                <p className="invoice-detail-row">
                  <span>{t.orderType}</span>
                  <strong>{orderTypeLabel}</strong>
                </p>
                <p className="invoice-detail-row">
                  <span>{t.shipping}</span>
                  <strong>
                    {isWalkInOrder
                      ? t.noDelivery
                      : `${getOrderShippingMethod(order) || "-"} - ${shippingDisplay}`}
                  </strong>
                </p>
                <p className="invoice-detail-row">
                  <span>{t.payment}</span>
                  <strong>{getPaymentMethodLabel(order.payment_method)}</strong>
                </p>
                <p className="invoice-detail-row">
                  <span>{t.telegram}</span>
                  <strong>{order.telegram_number || "-"}</strong>
                </p>
                {mode === "admin" && (
                  <p className="invoice-detail-row">
                    <span>{t.status}</span>
                    <strong>
                      <span className={`admin-order-check-badge ${order.is_checked ? "is-checked" : ""}`}>
                        <i
                          className={`bi ${order.is_checked ? "bi-check2-circle" : "bi-clock"}`}
                          aria-hidden="true"
                        ></i>
                        {order.is_checked ? t.paymentChecked : t.paymentNotChecked}
                      </span>
                    </strong>
                  </p>
                )}
              </div>
            </div>
          </section>

          <section className="invoice-items-panel">
            <h5>{t.orderItems}</h5>

            <div className="invoice-table-wrap">
              <table className="invoice-items-table">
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
                    const optionText = getItemVariantParts(item).join(" • ");

                    return (
                      <tr key={item.id}>
                        <td data-label={t.product}>
                          <strong className="invoice-item-name">{item.product_name}</strong>
                          {optionText && <small className="invoice-item-meta">{optionText}</small>}
                        </td>
                        <td data-label={t.price}>${Number(item.price).toFixed(2)}</td>
                        <td data-label={t.qty}>{item.quantity}</td>
                        <td data-label={t.subtotal}>
                          $
                          {(Number(item.price) * Number(item.quantity)).toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="invoice-bottom-grid">
              <div className="invoice-note-box">
                <strong>{t.thankYou}</strong>
                <span>{t.keepInvoice}</span>
              </div>

              <div className="invoice-totals-box">
                <div>
                  <span>{t.subtotal}</span>
                  <strong>{subtotalAmount}</strong>
                </div>
                {discountAmount > 0 && (
                  <div>
                    <span><i className="bi bi-tag" aria-hidden="true" /> {t.discountAmount}</span>
                    <strong>-${discountAmount.toFixed(2)}</strong>
                  </div>
                )}
                <div>
                  <span><i className="bi bi-truck" aria-hidden="true" /> {t.shipping}{getOrderShippingMethod(order) && <small className="invoice-shipping-carrier">{getOrderShippingMethod(order)}</small>}</span>
                  <strong>{shippingDisplay}</strong>
                </div>
                <div className="invoice-grand-total">
                  <span>{t.total}</span>
                  <strong>{totalAmount}</strong>
                </div>
              </div>
            </div>
          </section>

          <footer className="invoice-footer">
            <div>
              <strong>{brandName}</strong>
              <span>{t.keepInvoice}</span>
            </div>
            <p>{t.invoiceFooterThanks || t.thankYou}</p>
          </footer>
        </div>
      </article>
    </div>
  );
}

export default Invoice;
