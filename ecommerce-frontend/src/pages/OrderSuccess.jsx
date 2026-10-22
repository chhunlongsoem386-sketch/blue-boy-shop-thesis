import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import langData from "../lang";
import { getCartOptionRows } from "../utils/checkout";
import { getDeliveryDisplayRows, getOrderCustomerName } from "../utils/orderDisplay";

const successText = {
  EN: {
    directBankTransfer: "Direct bank transfer",
    customer: "Customer",
    delivery: "Delivery",
    billingAddress: "Billing address",
    deliveryNote: "Delivery note",
    orderNotes: "Order notes",
    payment: "Payment",
    shipping: "Shipping",
    totalToPay: "Total to pay",
    transferNote: "Please transfer the total amount and use Order ID #{id} as your payment reference.",
    accountNumber: "Account Number",
    accountName: "Account Name",
    contactConfirm: "Contact us to confirm your order.",
    viewQr: "View {bank} QR Code",
    closeQr: "Close QR preview",
    scanQr: "Scan this QR code to complete your payment.",
  },
  KH: {
    directBankTransfer: "ផ្ទេរប្រាក់តាមធនាគារ",
    customer: "អតិថិជន",
    delivery: "ការដឹកជញ្ជូន",
    billingAddress: "អាសយដ្ឋានវិក្កយបត្រ",
    deliveryNote: "កំណត់ចំណាំដឹកជញ្ជូន",
    orderNotes: "កំណត់ចំណាំការបញ្ជាទិញ",
    payment: "ការទូទាត់",
    shipping: "ថ្លៃដឹកជញ្ជូន",
    totalToPay: "ចំនួនត្រូវបង់",
    transferNote: "សូមផ្ទេរចំនួនសរុប ហើយប្រើលេខសម្គាល់ការបញ្ជាទិញ #{id} ជាសម្គាល់ការទូទាត់។",
    accountNumber: "លេខគណនី",
    accountName: "ឈ្មោះគណនី",
    contactConfirm: "សូមទាក់ទងមកយើងដើម្បីបញ្ជាក់ការបញ្ជាទិញរបស់អ្នក។",
    viewQr: "មើល QR របស់ {bank}",
    closeQr: "បិទការមើល QR",
    scanQr: "ស្កេន QR នេះដើម្បីបញ្ចប់ការទូទាត់។",
  },
  CN: {
    directBankTransfer: "银行转账",
    customer: "客户",
    delivery: "配送",
    billingAddress: "账单地址",
    deliveryNote: "配送备注",
    orderNotes: "订单备注",
    payment: "付款",
    shipping: "运费",
    totalToPay: "应付总额",
    transferNote: "请转账总金额，并使用订单 ID #{id} 作为付款备注。",
    accountNumber: "账号",
    accountName: "账户名称",
    contactConfirm: "请联系我们确认您的订单。",
    viewQr: "查看 {bank} 二维码",
    closeQr: "关闭二维码预览",
    scanQr: "扫描此二维码完成付款。",
  },
};

const bankAccounts = [
  {
    name: "ABA Bank",
    accountNumber: "006 362 123",
    accountName: "CHHUNLONG SOEM",
    qr: "/images/QR/ABA.jpg",
  },
  {
    name: "ACLEDA Bank",
    accountNumber: "087 927 386",
    accountName: "SOEM CHHUNLONG",
    qr: "/images/QR/ACLEDA.jpg",
  },
];

function DetailItem({ label, value, highlight }) {
  if (!value && value !== 0) return null;

  return (
    <div className="success-detail-item">
      <span>{label}</span>
      <strong className={highlight ? "success-money" : ""}>{value}</strong>
    </div>
  );
}

function OrderSuccess({ lang }) {
  const location = useLocation();
  const order = location.state;
  const t = langData[lang] || langData.EN;
  const tx = successText[lang] || successText.EN;
  const paymentTx = {
    directBankTransfer: t.directBankTransfer || tx.directBankTransfer,
    delivery: t.delivery || tx.delivery,
    payment: t.payment || tx.payment,
    shipping: t.shipping || tx.shipping,
    totalToPay: t.totalToPay || tx.totalToPay,
    transferNote: t.transferNote || tx.transferNote,
    accountNumber: t.accountNumber || tx.accountNumber,
    accountName: t.accountName || tx.accountName,
    contactConfirm: t.contactConfirm || tx.contactConfirm,
    viewQr: t.viewQr || tx.viewQr,
    closeQr: t.closeQr || tx.closeQr,
    scanQr: t.scanQr || tx.scanQr,
  };
  const [selectedQr, setSelectedQr] = useState(null);

  if (!order) {
    return <Navigate to="/home" replace />;
  }

  const status = order.status || "pending";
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
      return paymentTx.directBankTransfer;
    }

    return method || paymentTx.directBankTransfer;
  };
  const paymentMethod = order.payment_method || "KHQR";
  const paymentMethodLabel = getPaymentMethodLabel(paymentMethod);
  const normalizedPaymentMethod = paymentMethod.toLowerCase();
  const isBankTransfer =
    !normalizedPaymentMethod.includes("cash") &&
    !normalizedPaymentMethod.includes("cod") &&
    !paymentMethod.includes("បង់ប្រាក់ពេលទទួលទំនិញ") &&
    !paymentMethod.includes("货到付款");
  const deliveryRows = getDeliveryDisplayRows(order, t);

  return (
    <main className="order-success-page">
      <section className="order-success-card">
        <div className="success-hero">
          <div className="success-check" aria-hidden="true">
            <i className="bi bi-check2" />
          </div>
          <h1>{t.orderPlacedSuccessfully}</h1>
          <p>{t.orderSuccessMessage}</p>
        </div>

        <div className="success-overview-grid">
          <section className="success-section success-summary-section">
            <div className="success-section-header">
              <h2>{t.orderSummary || t.orderDetails}</h2>
            </div>
            <div className="success-summary-bar">
              <DetailItem label={t.orderId} value={`#${order.id}`} />
              <DetailItem
                label={t.status}
                value={<span className={`success-status success-status-${status}`}>{t[status] || status}</span>}
              />
              <DetailItem
                label={t.date}
                value={
                  order.created_at
                    ? new Date(order.created_at).toLocaleString()
                    : t.notAvailable
                }
              />
              <DetailItem
                label={t.totalAmount}
                value={`$${Number(order.total_amount || 0).toFixed(2)}`}
                highlight
              />
            </div>
          </section>

          <section className="success-section success-payment-card">
            <div className="success-section-header">
              <h2>{paymentTx.payment}</h2>
              <span>{paymentMethodLabel}</span>
            </div>

            <div className="success-payment-summary">
              <DetailItem
                label={t.subtotal}
                value={`$${Number(order.subtotal_amount || 0).toFixed(2)}`}
              />
              <DetailItem
                label={t.discountAmount}
                value={
                  Number(order.discount_amount || 0) > 0
                    ? `-$${Number(order.discount_amount || 0).toFixed(2)}`
                    : null
                }
              />
              <DetailItem
                label={paymentTx.shipping}
                value={`$${Number(order.shipping_fee || 0).toFixed(2)}`}
              />
              <DetailItem
                label={paymentTx.totalToPay}
                value={`$${Number(order.total_amount || 0).toFixed(2)}`}
                highlight
              />
            </div>
          </section>
        </div>

        <div className="success-content-grid">
          <section className="success-section">
            <h2>{tx.customer}</h2>
            <div className="success-info-grid">
              <DetailItem label={t.customerName} value={getOrderCustomerName(order, t)} />
              <DetailItem label={t.phoneNumber} value={order.customer_phone} />
              <DetailItem label={t.email} value={order.customer_email} />
              <DetailItem label={t.telegram} value={order.telegram_number} />
            </div>
          </section>

          <section className="success-section">
            <h2>{paymentTx.delivery}</h2>
            <div className="success-info-grid">
              {deliveryRows.map(([label, value]) => (
                <DetailItem key={label} label={label} value={value} />
              ))}
            </div>
          </section>
        </div>

        {order.items?.length > 0 && (
          <section className="success-section">
            <h2>{t.orderItems}</h2>
            <div className="success-order-items">
              {order.items.map((item) => {
                const optionRows = getCartOptionRows(item, {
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
                  <div className="success-order-item" key={item.id}>
                    <strong>{item.product_name}</strong>
                    {optionRows.length > 0 && (
                      <span>{optionRows.map(([label, value]) => `${label}: ${value}`).join(" | ")}</span>
                    )}
                    <small>
                      ${Number(item.price || 0).toFixed(2)} x {item.quantity}
                    </small>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {isBankTransfer && (
          <section className="success-section success-bank-section">
            <div className="success-section-header">
              <h2>{paymentTx.directBankTransfer}</h2>
              <span>{paymentMethodLabel}</span>
            </div>
            <p className="success-payment-note">
              {paymentTx.transferNote.replace("{id}", order.id)}
            </p>

            <div className="success-bank-grid">
              {bankAccounts.map((bank) => (
                <article className="success-bank-card" key={bank.name}>
                  <div>
                    <h3>{bank.name}</h3>
                    <p>
                      <span>{paymentTx.accountNumber}</span>
                      <strong>{bank.accountNumber}</strong>
                    </p>
                    <p>
                      <span>{paymentTx.accountName}</span>
                      <strong>{bank.accountName}</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    className="success-qr-button"
                    onClick={() => setSelectedQr(bank)}
                    aria-label={paymentTx.viewQr.replace("{bank}", bank.name)}
                  >
                    <img src={bank.qr} alt={`${bank.name} QR Code`} />
                  </button>
                </article>
              ))}
            </div>
          </section>
        )}

        <div className="success-actions">
          <Link to="/home" className="success-btn success-btn-primary">
            {t.backToShop}
          </Link>
          <Link to="/orders" className="success-btn success-btn-outline">
            {t.viewOrderHistory}
          </Link>
          <Link to={`/orders/${order.id}`} className="success-btn success-btn-success">
            {t.viewInvoice}
          </Link>
          <a
            href="https://t.me/chhunlongsoem"
            target="_blank"
            rel="noopener noreferrer"
            className="success-btn success-btn-telegram"
          >
            <i className="bi bi-telegram" aria-hidden="true" />
            {t.telegram}
          </a>
        </div>

        <p className="success-contact-caption">
          {paymentTx.contactConfirm}
        </p>
      </section>

      {selectedQr && (
        <div
          className="success-qr-modal"
          role="dialog"
          aria-modal="true"
          aria-label={paymentTx.viewQr.replace("{bank}", selectedQr.name)}
          onClick={() => setSelectedQr(null)}
        >
          <div className="success-qr-modal-card" onClick={(event) => event.stopPropagation()}>
            <button
              type="button"
              className="success-qr-close"
              onClick={() => setSelectedQr(null)}
              aria-label={paymentTx.closeQr}
            >
              <i className="bi bi-x-lg" aria-hidden="true" />
            </button>
            <h2>{selectedQr.name}</h2>
            <img src={selectedQr.qr} alt={`${selectedQr.name} QR Code`} />
            <p>{paymentTx.scanQr}</p>
          </div>
        </div>
      )}
    </main>
  );
}

export default OrderSuccess;
