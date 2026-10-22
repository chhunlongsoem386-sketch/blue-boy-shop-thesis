import { subscribeTelegramEvent, readyTelegram } from "../utils/telegramBridge";
import { useTelegramTheme } from "../context/telegramTheme";
import { safeLocalStorageGet } from "../utils/safeStorage.js";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import axios from "axios";
import { invalidateTelegramSessionIfCurrent, verifyTelegramSession } from "../utils/telegramSession";
import { getDeliveryDisplayRows, getOrderCustomerName } from "../utils/orderDisplay";
import { useTelegramLanguage } from "../context/useTelegramLanguage";
import { formatOrderShipping, formatPersistedOrderAmount, persistedOrderAmount } from "../utils/orderAmounts";
import { getOrderShippingMethod } from "../utils/orderDisplay";
import "./telegram-mini-app.css";
import "./telegram-orders.css";
import "./telegram-order-detail.css";

// Match CustomerOrderDetail's USD and snapshot line-total conventions.
const currency = (value) => `$${Number(value || 0).toFixed(2)}`;
const orderStatuses = ["pending", "completed", "cancelled"];
const validOrderId = (id) => typeof id === "string" && /^[1-9][0-9]{0,15}$/.test(id)
  && Number.isSafeInteger(Number(id)) && String(Number(id)) === id;

function OrderContents({ order, recovery, session }) {
  const { lang, t } = useTelegramLanguage();
  const status = String(order.status || "").trim().toLowerCase();
  const knownStatus = orderStatuses.includes(status);
  const dateLocale = lang === "KH" ? "km" : lang === "CN" ? "zh-CN" : "en";
  const date = order.created_at ? new Date(order.created_at) : null;
  const deliveryRows = getDeliveryDisplayRows(order, t);
  return <div className="telegram-orders__list">
    <section className="telegram-orders__card" aria-label={t.orderSummary}>
      <div className="telegram-orders__card-heading">
        <h1>{t.orderNumber} #{order.id}</h1>
        <span className={`telegram-orders__status telegram-orders__status--${knownStatus ? status : "unknown"}`}>
          {t.orderStatus}: {knownStatus ? t[status] : t.notAvailable}
        </span>
      </div>
      <p className="telegram-orders__date">{date && Number.isFinite(date.getTime())
        ? <time dateTime={order.created_at}>{date.toLocaleString(dateLocale)}</time> : t.orderDateUnavailable}</p>
      <dl><div><dt>{t.paymentMethod}</dt><dd>{order.payment_method || "—"}</dd></div></dl>
      {recovery && <p>
        {t.status}: {t[`paymentSimulatorStatus_${recovery.status}`]}{" · "}
        <Link to={`/telegram-app/payment/${encodeURIComponent(recovery.merchant_tran_id)}`} onClick={event => {
          if (safeLocalStorageGet("token") !== session.token || window.Telegram?.WebApp?.initData !== session.launch) event.preventDefault();
        }}>{t.resumePayment}</Link>
      </p>}
    </section>
    <section className="telegram-orders__card" aria-labelledby="telegram-order-delivery">
      <h2 id="telegram-order-delivery">{t.deliveryInformation}</h2>
      <dl>
        <div><dt>{t.customer}</dt><dd>{getOrderCustomerName(order, t)}</dd></div>
        <div><dt>{t.phone}</dt><dd>{order.customer_phone || "—"}</dd></div>
        {deliveryRows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
    </section>
    <section className="telegram-orders__card" aria-labelledby="telegram-order-items">
      <h2 id="telegram-order-items">{t.orderItems}</h2>
      {order.items.length === 0 ? <p>{t.orderItemsUnavailable}</p> : <div className="telegram-order-detail__items">
        {order.items.map(item => <article key={item.id} className="telegram-order-detail__item">
          <h3>{item.product_name || t.unknownProduct}</h3>
          <dl>
            {item.product_code && <div><dt>{t.productCodeSku}</dt><dd>{item.product_code}</dd></div>}
            {item.selected_color && <div><dt>{t.color}</dt><dd>{item.selected_color}</dd></div>}
            {item.selected_size && <div><dt>{t.size}</dt><dd>{item.selected_size}</dd></div>}
            <div><dt>{t.quantity}</dt><dd>{item.quantity}</dd></div>
            <div><dt>{t.unitPrice}</dt><dd>{currency(item.price)}</dd></div>
            <div><dt>{t.lineTotal}</dt><dd>{currency(Number(item.price || 0) * Number(item.quantity || 0))}</dd></div>
          </dl>
        </article>)}
      </div>}
    </section>
    <section className="telegram-orders__card" aria-labelledby="telegram-order-totals">
      <h2 id="telegram-order-totals">{t.orderTotals}</h2>
      <dl>
        <div><dt>{t.subtotal}</dt><dd>{formatPersistedOrderAmount(order.subtotal_amount, t)}</dd></div>
        <div><dt><i className="bi bi-tag" aria-hidden="true" /> {t.discountAmount}</dt><dd>{persistedOrderAmount(order.discount_amount) === null ? t.notAvailable : `-${formatPersistedOrderAmount(order.discount_amount, t)}`}</dd></div>
        <div><dt><i className="bi bi-truck" aria-hidden="true" /> {t.shipping}{getOrderShippingMethod(order) && <small className="telegram-order-detail__carrier">{getOrderShippingMethod(order)}</small>}</dt><dd>{formatOrderShipping(order, t)}</dd></div>
        <div className="telegram-order-detail__total"><dt>{t.total}</dt><dd>{formatPersistedOrderAmount(order.total_amount, t)}</dd></div>
      </dl>
    </section>
  </div>;
}

function OrderPage({ id }) {
  const { t } = useTelegramLanguage();
  const [webApp] = useState(() => window.Telegram?.WebApp);
  const { theme } = useTelegramTheme();
  const [result, setResult] = useState({ status: validOrderId(id) ? "loading" : "unavailable", order: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => { if (webApp) readyTelegram(webApp); }, [webApp]);

  useEffect(() => {
    if (!validOrderId(id)) return;
    let active = true;
    const controller = new AbortController();
    const session = { token: safeLocalStorageGet("token"), launch: window.Telegram?.WebApp?.initData };
    const isCurrent = () => safeLocalStorageGet("token") === session.token
      && window.Telegram?.WebApp?.initData === session.launch;
    const checkSession = () => {
      if (!active || isCurrent()) return;
      active = false;
      controller.abort();
      setResult({ status: "signin", order: null });
    };
    window.addEventListener("userChanged", checkSession);
    window.addEventListener("storage", checkSession);
    window.addEventListener("focus", checkSession);
    document.addEventListener("visibilitychange", checkSession);
    const stopActivation = subscribeTelegramEvent(webApp, "activated", checkSession);

    const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
    const load = async () => {
      let verifying = true;
      let requestToken;
      try {
        const token = await verifyTelegramSession(api);
        if (!active) return;
        if (!isCurrent() || token !== session.token) {
          setResult({ status: "signin", order: null });
          return;
        }
        verifying = false;
        requestToken = token;
        const { data } = await api.get(`/orders/${id}`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
        if (!active) return;
        if (!isCurrent()) { checkSession(); return; }
        if (!data || String(data.id) !== id) {
          setResult({ status: "unavailable", order: null });
          return;
        }
        if (!Array.isArray(data.items)) throw new Error("Invalid order response");
        setResult({ status: "ready", order: data, session });
        if (data.status === "pending" && data.order_type === "online" && data.payment_method === "ABA") {
          // Keep the existing customer-owned recovery selection authoritative.
          // It returns one latest payment, which must belong to THIS order.
          try {
            const response = await api.get("/me/recoverable-payment", { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
            if (!active) return;
            if (!isCurrent()) { checkSession(); return; }
            const payment = response.data?.recoverable_payment;
            const legacy = payment && ["pending", "processing"].includes(payment.status) && payment.expires_at == null;
            if (payment && String(payment.order_id) === id && typeof payment.merchant_tran_id === "string" && payment.merchant_tran_id
              && ["pending", "processing", "expired", "declined", "cancelled", "failed"].includes(payment.status) && !legacy) {
              setResult({ status: "ready", order: data, session, recovery: payment });
            }
          } catch (failure) {
            if (failure.response?.status === 401) invalidateTelegramSessionIfCurrent(token);
            // Optional recovery availability must not hide the order itself.
          }
        }
      } catch (error) {
        if (requestToken && error.response?.status === 401) invalidateTelegramSessionIfCurrent(requestToken);
        if (!active) return;
        const code = error.response?.status;
        const invalid = !isCurrent() || !session.token || !session.launch
          || !webApp?.platform || webApp.platform === "unknown" || code === 401
          || (verifying && [403, 422].includes(code));
        setResult({ status: invalid ? "signin" : !verifying && [403, 404].includes(code) ? "unavailable" : "error", order: null });
      }
    };
    load();
    return () => {
      active = false;
      controller.abort();
      window.removeEventListener("userChanged", checkSession);
      window.removeEventListener("storage", checkSession);
      window.removeEventListener("focus", checkSession);
      document.removeEventListener("visibilitychange", checkSession);
      stopActivation();
    };
  }, [id, attempt, webApp]);

  const stale = result.session && (result.session.token !== safeLocalStorageGet("token")
    || result.session.launch !== window.Telegram?.WebApp?.initData);
  const status = stale ? "signin" : result.status;
  return <main className="telegram-mini-app telegram-orders telegram-order-detail" data-telegram-theme={webApp?.platform && webApp.platform !== "unknown" ? theme : undefined}>
    <div className="telegram-orders__content">
      <Link className="telegram-order-detail__back" to="/telegram-app/orders">← {t.backToOrders}</Link>
      {status !== "ready" && <h1>{t.orderDetail}</h1>}
      {status === "loading" ? <p role="status">{t.loadingOrder}</p>
        : status === "signin" ? <><p role="status">{t.bbsSignInAgain}</p><Link to="/telegram-app">{t.returnToMiniApp}</Link></>
          : status === "unavailable" ? <p role="status">{t.orderUnavailable}</p>
            : status === "error" ? <div role="alert"><p>{t.orderLoadFailed}</p><button type="button" onClick={() => {
              setResult({ status: "loading", order: null }); setAttempt(value => value + 1);
            }}>{t.retry}</button></div>
              : <OrderContents order={result.order} recovery={result.recovery} session={result.session} />}
    </div>
  </main>;
}

export default function TelegramOrderDetail() {
  const { id } = useParams();
  // A different order always starts with empty data, even before its effects run.
  return <OrderPage key={id} id={id} />;
}
