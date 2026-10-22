import { subscribeTelegramEvent, readyTelegram } from "../utils/telegramBridge";
import { useTelegramTheme } from "../context/telegramTheme";
import { safeLocalStorageGet } from "../utils/safeStorage.js";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { invalidateTelegramSessionIfCurrent, verifyTelegramSession } from "../utils/telegramSession";
import { useTelegramLanguage } from "../context/useTelegramLanguage";
import "./telegram-mini-app.css";
import "./telegram-orders.css";

const orderStatuses = ["pending", "completed", "cancelled"];

function OrderSummary({ order }) {
  const { lang, t } = useTelegramLanguage();
  const status = String(order.status || "").trim().toLowerCase();
  const knownStatus = orderStatuses.includes(status);
  const dateLocale = lang === "KH" ? "km" : lang === "CN" ? "zh-CN" : "en";
  const date = order.created_at ? new Date(order.created_at) : null;
  const total = order.total_amount == null || order.total_amount === "" ? NaN : Number(order.total_amount);
  return <article className="telegram-orders__card" aria-labelledby={`telegram-order-${order.id}`}>
    <div className="telegram-orders__card-heading">
      <h2 id={`telegram-order-${order.id}`}>{t.orderNumber} #{order.id}</h2>
      <span className={`telegram-orders__status telegram-orders__status--${knownStatus ? status : "unknown"}`}>
        {t.orderStatus}: {knownStatus ? t[status] : t.notAvailable}
      </span>
    </div>
    <p className="telegram-orders__date">{date && Number.isFinite(date.getTime())
      ? <time dateTime={order.created_at}>{date.toLocaleString(dateLocale)}</time> : t.orderDateUnavailable}</p>
    <dl>
      <div><dt>{t.paymentMethod}</dt><dd>{order.payment_method || "—"}</dd></div>
      <div><dt>{t.total}</dt><dd>{Number.isFinite(total) ? `$${total.toFixed(2)}` : "—"}</dd></div>
    </dl>
    <Link to={`/telegram-app/orders/${order.id}`} aria-label={`${t.viewDetails} — ${t.orderNumber} #${order.id}`}>{t.viewDetails}</Link>
  </article>;
}

export default function TelegramOrders() {
  const { t } = useTelegramLanguage();
  const [webApp] = useState(() => window.Telegram?.WebApp);
  const { theme } = useTelegramTheme();
  const [result, setResult] = useState({ status: "loading", orders: [] });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => { if (webApp) readyTelegram(webApp); }, [webApp]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const session = { token: safeLocalStorageGet("token"), launch: window.Telegram?.WebApp?.initData };
    const isCurrent = () => safeLocalStorageGet("token") === session.token
      && window.Telegram?.WebApp?.initData === session.launch;
    const checkSession = () => {
      if (!active || isCurrent()) return;
      active = false;
      controller.abort();
      setResult({ status: "signin", orders: [] });
    };
    // Clear already-rendered data as well as ignoring stale requests.
    window.addEventListener("userChanged", checkSession);
    window.addEventListener("storage", checkSession);
    window.addEventListener("focus", checkSession);
    document.addEventListener("visibilitychange", checkSession);
    const stopActivation = subscribeTelegramEvent(webApp, "activated", checkSession);

    const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
    const load = async () => {
      let requestToken;
      try {
        const token = await verifyTelegramSession(api);
        if (!active) return;
        if (!isCurrent() || token !== session.token) {
          setResult({ status: "signin", orders: [] });
          return;
        }
        requestToken = token;
        const { data } = await api.get("/orders", { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
        if (!active) return;
        if (!isCurrent()) { checkSession(); return; }
        if (!Array.isArray(data)) throw new Error("Invalid orders response");
        setResult({ status: "ready", orders: data, session });
      } catch (error) {
        if (requestToken && error.response?.status === 401) invalidateTelegramSessionIfCurrent(requestToken);
        if (!active) return;
        const invalid = !isCurrent() || !session.token || !session.launch
          || !webApp?.platform || webApp.platform === "unknown"
          || [401, 403, 422].includes(error.response?.status);
        setResult({ status: invalid ? "signin" : "error", orders: [] });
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
  }, [attempt, webApp]);

  const stale = result.session && (result.session.token !== safeLocalStorageGet("token")
    || result.session.launch !== window.Telegram?.WebApp?.initData);
  const status = stale ? "signin" : result.status;
  return <main className="telegram-mini-app telegram-orders" data-telegram-theme={webApp?.platform && webApp.platform !== "unknown" ? theme : undefined}>
    <div className="telegram-orders__content">
      <header className="telegram-orders__header">
        <Link to="/telegram-app/shop" aria-label={t.backToShop}>←</Link><h1>{t.myOrders}</h1>
      </header>
      {status === "loading" ? <p role="status">{t.loadingOrders}</p>
        : status === "signin" ? <><p role="status">{t.bbsSignInAgain}</p><Link to="/telegram-app">{t.returnToMiniApp}</Link></>
          : status === "error" ? <div role="alert"><p>{t.failedToFetchOrders}</p><button type="button" onClick={() => {
            setResult({ status: "loading", orders: [] }); setAttempt(value => value + 1);
          }}>{t.retry}</button></div>
            : result.orders.length === 0 ? <><p>{t.noOrdersYet}</p><Link to="/telegram-app/shop">{t.browseProductsAction}</Link></>
              : <div className="telegram-orders__list">{result.orders.map(order => <OrderSummary key={order.id} order={order} />)}</div>}
    </div>
  </main>;
}
