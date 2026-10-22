import { trackTelegramMutation } from "../utils/telegramSession";
import { useTelegramTheme } from "../context/telegramTheme";
import { subscribeTelegramEvent, readyTelegram } from "../utils/telegramBridge";
import { safeLocalStorageGet } from "../utils/safeStorage.js";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import { invalidateTelegramSessionIfCurrent, verifyTelegramSession } from "../utils/telegramSession";
import { useTelegramLanguage } from "../context/useTelegramLanguage";
import TelegramLanguageSelector from "../components/TelegramLanguageSelector";
import { copyPaymentText, paymentAmount, paymentInfoText, paymentOrderId, saveShareQr } from "../utils/paymentQrActions";
import "./telegram-mini-app.css";
import "./telegram-shop.css";
import "./telegram-aba-payment.css";

const activeStatus = status => ["pending", "processing"].includes(status);
const paymentStatuses = ["pending", "processing", "approved", "expired", "declined", "cancelled", "failed"];
const paymentStatusLabel = (status, t) => paymentStatuses.includes(status) ? t[`paymentSimulatorStatus_${status}`] : "—";
// The legacy API shares one error code for these reasons. Normalize its safe
// messages to stable identifiers before rendering in the selected language.
const retryBlockMessages = new Map([
  ["Payment retry is not allowed for this transaction.", "abaPaymentRetryNotAllowed"],
  ["Expired payment has not been closed by PayWay.", "abaPaymentRetryNotClosed"],
  ["Payment retry is no longer available.", "abaPaymentRetryUnavailable"],
  ["Order already has an approved payment transaction.", "abaPaymentRetryApprovedExists"],
  ["Order already has an active payment transaction.", "abaPaymentRetryActiveExists"],
  ["PayWay did not confirm the closed payment state.", "abaPaymentRetryCloseUnconfirmed"],
]);
const orderPath = (id) => {
  if (typeof id !== "number" && typeof id !== "string") return null;
  const value = String(id);
  return /^[1-9][0-9]{0,15}$/.test(value) && Number.isSafeInteger(Number(value)) && String(Number(value)) === value
    ? `/telegram-app/orders/${value}` : null;
};

function PaymentUtilities({ transaction, source, canSave, token, launch }) {
  const { t } = useTelegramLanguage();
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const alive = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (feedback?.kind !== "copied") return;
    const timer = setTimeout(() => setFeedback(null), 2500);
    return () => clearTimeout(timer);
  }, [feedback]);
  const current = () => alive.current && token === safeLocalStorageGet("token") && launch === window.Telegram?.WebApp?.initData;
  const orderId = paymentOrderId(transaction.order_id);
  const statusLabel = paymentStatusLabel(transaction.status, t);
  const info = paymentInfoText(transaction, t, statusLabel);
  const copy = async text => {
    if (pending.current || !current()) return;
    pending.current = true; setBusy(true);
    const copied = await copyPaymentText(text);
    if (current()) { setFeedback({ kind: copied ? "copied" : "copyFailed", text }); setBusy(false); }
    pending.current = false;
  };
  const save = async () => {
    const usable = () => current() && canSave && Date.parse(transaction.expires_at) > Date.now();
    if (pending.current || !usable()) return;
    pending.current = true; setBusy(true); setFeedback(null);
    const outcome = await saveShareQr(source, orderId, transaction.merchant_tran_id, usable);
    if (current()) {
      setBusy(false);
      if (["download", "manual"].includes(outcome)) setFeedback({ kind: "saveGuidance" });
    }
    pending.current = false;
  };
  return <>
    <div className="telegram-aba-payment__utilities">
      {canSave && <button type="button" className="telegram-aba-payment__save" onClick={save} disabled={busy}><i className="bi bi-download" aria-hidden="true" />{t.saveShareQr}</button>}
      <button type="button" onClick={() => copy(info)} disabled={busy}><i className="bi bi-copy" aria-hidden="true" />{t.telegramQr.copyInfo}</button>
    </div>
    {feedback && <div className="telegram-aba-payment__feedback" role="status" aria-live="polite">
      {feedback.kind === "copied" && <i className="bi bi-check-circle" aria-hidden="true" />}
      <span>{t.telegramQr[feedback.kind]}</span>
      {feedback.kind === "copyFailed" && <textarea readOnly rows={feedback.text.split("\n").length + 1} aria-label={t.telegramQr.copyInfo} value={feedback.text} onFocus={event => event.target.select()} />}
    </div>}
    <div className="telegram-aba-payment__details">
      <h2>{t.telegramQr.details}</h2>
      <dl>
        {orderId && <div><dt>{t.orderId}</dt><dd><span>#{orderId}</span><button type="button" aria-label={t.telegramQr.copyOrder} title={t.telegramQr.copyOrder} disabled={busy} onClick={() => copy(`#${orderId}`)}><i className="bi bi-copy" aria-hidden="true" /></button></dd></div>}
        <div><dt>{t.telegramQr.reference}</dt><dd><span className="telegram-aba-payment__reference" title={transaction.merchant_tran_id}>{transaction.merchant_tran_id}</span><button type="button" aria-label={t.telegramQr.copyReference} title={t.telegramQr.copyReference} disabled={busy} onClick={() => copy(transaction.merchant_tran_id)}><i className="bi bi-copy" aria-hidden="true" /></button></dd></div>
        <div><dt>{t.paymentStatus}</dt><dd>{statusLabel}</dd></div>
        <div><dt>{t.currency}</dt><dd>{transaction.currency}</dd></div>
      </dl>
    </div>
  </>;
}

export default function TelegramAbaPayment() {
  const { merchantTranId } = useParams();
  return <TelegramPaymentAttempt key={merchantTranId} merchantTranId={merchantTranId} />;
}

function TelegramPaymentAttempt({ merchantTranId }) {
  const { t } = useTelegramLanguage();
  const navigate = useNavigate();
  const [retryState, setRetryState] = useState(null);
  const retryGuard = useRef(false);
  const alive = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const [webApp] = useState(() => window.Telegram?.WebApp);
  const { theme } = useTelegramTheme();
  const [result, setResult] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [expiryPhase, setExpiryPhase] = useState("");
  const expireAction = useRef(null);
  const attemptedExpiry = useRef(new Set());
  const [now, setNow] = useState(Date.now);
  const [failedImage, setFailedImage] = useState(null);
  useEffect(() => { if (webApp) readyTelegram(webApp); }, [webApp]);
  useEffect(() => {
    let disposed = false, stopped = false, inFlight = false;
    let timer, transaction, expiryTimer, phaseTimer;
    let token = safeLocalStorageGet("token"), launch = window.Telegram?.WebApp?.initData;
    const sessionWebApp = window.Telegram?.WebApp;
    const controller = new AbortController();
    const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
    const sameSession = () => token === safeLocalStorageGet("token") && launch === window.Telegram?.WebApp?.initData;
    const expiredSession = () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(phaseTimer);
      setExpiryPhase("");
      setRetryState(null);
      setResult({ status: "signin" });
    };
    const sessionChanged = () => { if (!disposed && !sameSession()) expiredSession(); };
    const schedule = () => {
      clearTimeout(timer);
      if (!disposed && !stopped && document.visibilityState !== "hidden") timer = setTimeout(fetchStatus, 4000);
    };
    const applyResponse = data => {
      const next = data?.payment_transaction;
      if (!next || next.merchant_tran_id !== merchantTranId) throw new Error("Invalid payment response");
      transaction = next;
      setResult({ status: "ready", transaction: next, gateway: data.payment_gateway, token, launch });
      stopped = !activeStatus(next.status);
      if (stopped) setExpiryPhase("");
    };
    const expire = async (manual = false) => {
      if (disposed || stopped || inFlight || !activeStatus(transaction?.status)) return;
      if (!manual && attemptedExpiry.current.has(merchantTranId)) return;
      if (!sameSession()) { expiredSession(); return; }
      attemptedExpiry.current.add(merchantTranId);
      inFlight = true;
      clearTimeout(timer);
      setExpiryPhase("checking");
      phaseTimer = setTimeout(() => { if (!disposed) setExpiryPhase("closing"); }, 350);
      try {
        const { data } = await trackTelegramMutation(() => api.post(`/payment-gateway/payway/${encodeURIComponent(merchantTranId)}/expire`, {}, { headers: { Authorization: `Bearer ${token}` } }));
        if (disposed) return;
        if (!sameSession()) { expiredSession(); return; }
        applyResponse(data);
        setExpiryPhase(stopped ? "" : "error");
      } catch (error) {
        if (error.response?.status === 401) invalidateTelegramSessionIfCurrent(token);
        if (disposed) return;
        if (!sameSession() || error.response?.status === 401) { expiredSession(); return; }
        const data = error.response?.data;
        if (data?.payment_transaction?.merchant_tran_id === merchantTranId) applyResponse(data);
        setExpiryPhase(stopped ? "" : "error");
      } finally {
        clearTimeout(phaseTimer);
        inFlight = false;
        schedule();
      }
    };
    expireAction.current = () => expire(true);
    const checkDeadline = () => {
      if (activeStatus(transaction?.status) && Date.parse(transaction.expires_at) <= Date.now()) expire();
    };
    const fetchStatus = async () => {
      if (disposed || stopped || inFlight) return;
      if (!sameSession()) { expiredSession(); return; }
      inFlight = true;
      try {
        const { data } = await api.get(`/payment-gateway/payway/${encodeURIComponent(merchantTranId)}`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
        if (disposed) return;
        if (!sameSession()) { expiredSession(); return; }
        applyResponse(data);
        schedule();
      } catch (error) {
        if (error.response?.status === 401) invalidateTelegramSessionIfCurrent(token);
        if (disposed) return;
        if (!sameSession() || error.response?.status === 401) expiredSession();
        else if ([403, 404].includes(error.response?.status)) { stopped = true; setResult({ status: "notfound" }); }
        else { setResult(current => ({ ...current, status: current.transaction ? "ready" : "error", networkIssue: true })); schedule(); }
      } finally { inFlight = false; if (!disposed) checkDeadline(); }
    };
    const start = async () => {
      try { token = await verifyTelegramSession(api); launch = window.Telegram?.WebApp?.initData; }
      catch { if (!disposed) expiredSession(); return; }
      if (!disposed) fetchStatus();
    };
    const visibilityChanged = () => {
      sessionChanged();
      clearTimeout(timer);
      if (document.visibilityState !== "hidden" && token) fetchStatus();
    };
    expiryTimer = setInterval(checkDeadline, 1000);
    start();
    document.addEventListener("visibilitychange", visibilityChanged);
    window.addEventListener("userChanged", sessionChanged);
    window.addEventListener("storage", sessionChanged);
    window.addEventListener("focus", sessionChanged);
    const stopActivation = subscribeTelegramEvent(sessionWebApp, "activated", sessionChanged);
    return () => {
      disposed = true; clearTimeout(timer); clearTimeout(phaseTimer); clearInterval(expiryTimer); expireAction.current = null; controller.abort();
      document.removeEventListener("visibilitychange", visibilityChanged);
      window.removeEventListener("userChanged", sessionChanged);
      window.removeEventListener("storage", sessionChanged);
      window.removeEventListener("focus", sessionChanged);
      stopActivation();
    };
  }, [merchantTranId, attempt]);
  const transaction = result.transaction;
  // Only the current authenticated payment response supplies this destination.
  const orderDestination = orderPath(transaction?.order_id);
  useEffect(() => {
    if (!activeStatus(transaction?.status) || !transaction?.expires_at) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [transaction?.status, transaction?.expires_at]);
  const canRetry = transaction?.can_retry === true && transaction.order?.status === "pending"
    && ["expired", "declined", "cancelled", "failed"].includes(transaction.status)
    && (transaction.status !== "expired" || Boolean(transaction.closed_at));
  const payAgain = async () => {
    if (retryGuard.current || !canRetry) return;
    retryGuard.current = true;
    setRetryState({ status: "pending" });
    const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
    let token;
    const current = () => alive.current && safeLocalStorageGet("token") === token && window.Telegram?.WebApp?.initData === result.launch;
    const signIn = () => { if (alive.current) setResult({ status: "signin" }); };
    try {
      token = await verifyTelegramSession(api);
      if (!current() || token !== result.token) { signIn(); return; }
    } catch { signIn(); return; }
    const config = { headers: { Authorization: `Bearer ${token}` } };
    const recover = async (status) => {
      setRetryState({ status });
      try {
        const { data } = await api.get("/me/recoverable-payment", config);
        if (!current()) { signIn(); return; }
        const latest = data?.recoverable_payment;
        if (latest && String(latest.order_id) === String(transaction.order_id)
          && typeof latest.merchant_tran_id === "string" && latest.merchant_tran_id !== merchantTranId
          && ["pending", "processing", "expired", "declined", "cancelled", "failed"].includes(latest.status)) {
          setRetryState({ status, latest: { merchantTranId: latest.merchant_tran_id, status: latest.status } });
        }
      } catch (error) {
        if (error.response?.status === 401) { invalidateTelegramSessionIfCurrent(token); signIn(); }
      }
    };
    try {
      const { status, data } = await trackTelegramMutation(() => api.post(`/payment-gateway/payway/${encodeURIComponent(merchantTranId)}/retry`, {}, config));
      if (!current()) { signIn(); return; }
      const next = data?.payment_transaction;
      if (status === 201 && data.outcome === "retry_created" && typeof next?.merchant_tran_id === "string"
        && next.merchant_tran_id && next.merchant_tran_id !== merchantTranId && String(next.order_id) === String(transaction.order_id)) {
        navigate(`/telegram-app/payment/${encodeURIComponent(next.merchant_tran_id)}`, { replace: true });
      } else await recover("uncertain");
    } catch (error) {
      if (error.response?.status === 401) invalidateTelegramSessionIfCurrent(token);
      if (!current()) { signIn(); return; }
      const { status, data } = error.response || {};
      if (status === 401) { signIn(); return; }
      if (status === 409 && data?.outcome === "approved" && data.payment_transaction?.status === "approved"
        && data.payment_transaction.merchant_tran_id === merchantTranId) {
        setResult(previous => ({ ...previous, transaction: data.payment_transaction, gateway: null }));
        setRetryState({ status: "approved" });
      } else if (status === 409 && data?.outcome === "reconciliation_required") setRetryState({ status: "review" });
      else if (status === 422 && data?.error_code === "payway_retry_failed") {
        const messageKey = retryBlockMessages.get(data.message);
        if (messageKey) setRetryState({ status: "blocked", messageKey });
        else await recover("failed");
      } else await recover("uncertain");
    }
  };
  const expiry = Date.parse(transaction?.expires_at);
  const remaining = Number.isFinite(expiry) ? Math.max(0, Math.ceil((expiry - now) / 1000)) : null;
  const approved = result.status === "ready" && transaction?.status === "approved";
  return <main className="telegram-mini-app telegram-shop telegram-aba-payment" data-telegram-theme={webApp?.platform && webApp.platform !== "unknown" ? theme : undefined}>
    <div className="telegram-shop__content">
      <header className={`telegram-aba-payment__header${approved ? " telegram-aba-payment__header--approved" : ""}`}>
        {!approved && <Link to="/telegram-app/shop"><i className="bi bi-arrow-left" aria-hidden="true" />{t.backToShop}</Link>}<TelegramLanguageSelector />
      </header>
      {!approved && <><h1>{t.abaPaymentTitle}</h1>
        <p className="telegram-aba-payment__subtitle">{t.abaPaymentScanGuidance}</p></>}
      {result.status === "loading" ? <p role="status">{t.loading}</p>
        : result.status === "signin" ? <><p>{t.bbsSignInAgain}</p><Link to="/telegram-app">{t.returnToMiniApp}</Link></>
          : result.status === "notfound" ? <p role="alert">{t.paymentSimulatorNotFound}</p>
            : result.status === "error" ? <div role="alert"><p>{t.abaPaymentLoadFailed}</p><button onClick={() => { setResult({ status: "loading" }); setAttempt(value => value + 1); }}>{t.retry}</button></div>
              : approved ? <section className="telegram-aba-payment__card telegram-aba-payment__confirmed" aria-labelledby="telegram-payment-confirmed">
                <i className="bi bi-check-circle telegram-aba-payment__confirmed-icon" aria-hidden="true" />
                <h1 id="telegram-payment-confirmed">{t.telegramQr.confirmed}</h1>
                <p className="telegram-aba-payment__confirmed-message">{t.abaPaymentSuccessfulMessage}</p>
                <div className="telegram-aba-payment__amount"><strong>{paymentAmount(transaction)}</strong></div>
                {orderDestination && <p className="telegram-aba-payment__confirmed-order">{t.order} #{transaction.order_id}</p>}
                <nav className="telegram-aba-payment__success-actions" aria-label={t.abaPaymentSuccessActions}>
                  {orderDestination && <Link className="telegram-aba-payment__view-order" to={orderDestination}><i className="bi bi-receipt" aria-hidden="true" />{t.telegramQr.viewOrder}</Link>}
                  <Link to="/telegram-app/shop"><i className="bi bi-bag" aria-hidden="true" />{t.cartUi.continueShopping}</Link>
                </nav>
              </section>
              : <section className="telegram-aba-payment__card">
                <div className="telegram-aba-payment__brands"><img src="/assets/brands/aba.png" alt="ABA" /><img src="/assets/brands/khqr.png" alt="KHQR" /></div>
                {transaction.status === "expired" && <><h2 className="telegram-aba-payment__outcome"><i className="bi bi-clock-history" aria-hidden="true" />{t.abaPaymentQrExpired}</h2><p>{t.abaPaymentQrUnusable}</p></>}
                <div className="telegram-aba-payment__amount"><span>{t.amount}</span><strong>{paymentAmount(transaction)}</strong></div>
                {activeStatus(transaction.status) && (result.gateway?.qr_image && failedImage !== result.gateway.qr_image ? <div className="telegram-aba-payment__qr-surface"><img className="telegram-aba-payment__qr" src={result.gateway.qr_image} alt={t.abaPaymentQrAlt} onError={() => setFailedImage(result.gateway.qr_image)} /></div> : <p>{t.abaPaymentQrImageUnavailable}</p>)}
                {activeStatus(transaction.status) && !expiryPhase && remaining !== null && <p className="telegram-aba-payment__countdown" role="status"><i className="bi bi-clock" aria-hidden="true" />{remaining > 0 ? `${t.abaPaymentExpiresIn} ${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}` : t.abaPaymentCheckingStatus}</p>}
                {expiryPhase === "checking" && <p role="status">{t.abaPaymentCheckingStatus}</p>}
                {expiryPhase === "closing" && <p role="status">{t.abaPaymentClosingExpired}</p>}
                {expiryPhase === "error" && activeStatus(transaction.status) && <div role="alert"><p>{t.abaPaymentUnableClose}</p><button type="button" onClick={() => expireAction.current?.()}>{t.retry}</button></div>}
                <PaymentUtilities key={`${merchantTranId}:${transaction.status}`} transaction={transaction} source={result.gateway?.qr_image}
                  canSave={activeStatus(transaction.status) && !expiryPhase && remaining > 0 && Boolean(result.gateway?.qr_image) && failedImage !== result.gateway.qr_image}
                  token={result.token} launch={result.launch} />
                {canRetry && !retryState && <button type="button" onClick={payAgain}>{t.abaPaymentPayAgain}</button>}
                {retryState?.status === "pending" && <button type="button" disabled>{t.abaPaymentCreatingNew}</button>}
                {retryState && ["review", "failed", "uncertain", "blocked"].includes(retryState.status) && <div role="alert">
                  <p>{retryState.status === "review" ? t.abaPaymentReviewRequired : retryState.status === "failed" ? t.abaPaymentRetryFailedRecovery : retryState.status === "blocked" ? t[retryState.messageKey] : t.abaPaymentRetryUncertain}</p>
                  {retryState.latest && <><p>{t.abaPaymentLatestStatus}: {paymentStatusLabel(retryState.latest.status, t)}</p><p>{t.merchantTransactionId}: {retryState.latest.merchantTranId}</p></>}
                </div>}
                {result.networkIssue && <p role="alert">{t.abaPaymentConnectionIssue}</p>}
              </section>}
    </div>
  </main>;
}
