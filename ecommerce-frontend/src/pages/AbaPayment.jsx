import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import langData from "../lang";

const POLL_INTERVAL_MS = 4000;
const ACTIVE_STATUSES = new Set(["pending", "processing"]);
const TERMINAL_STATUSES = new Set(["declined", "failed", "cancelled", "expired"]);

const qrDownloadFilename = (merchantTranId) => {
  const safeTransactionId = String(merchantTranId || "payment")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "payment";

  return `BBS-ABA-QR-${safeTransactionId}.png`;
};

const pngFileFromDataUri = (dataUri, filename) => {
  const match = /^data:image\/png;base64,(.+)$/i.exec(dataUri || "");
  if (!match || typeof File === "undefined") return null;

  const binary = window.atob(match[1]);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return new File([bytes], filename, { type: "image/png" });
};

function AbaPayment({ lang }) {
  const { merchantTranId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const t = langData[lang] || langData.EN;
  const [initialTransaction] = useState(location.state?.paymentTransaction || null);
  const [transaction, setTransaction] = useState(initialTransaction);
  const [paymentGateway, setPaymentGateway] = useState(location.state?.paymentGateway || null);
  const [checkoutQrInitializationFailed] = useState(location.state?.paywayQrInitializationFailed === true);
  const [loading, setLoading] = useState(!location.state?.paymentTransaction);
  const [notFound, setNotFound] = useState(false);
  const [networkIssue, setNetworkIssue] = useState(false);
  const [paymentSuccessful, setPaymentSuccessful] = useState(false);
  const [qrShareFallback, setQrShareFallback] = useState(false);
  const [secondsRemaining, setSecondsRemaining] = useState(null);
  const [expiryPhase, setExpiryPhase] = useState("");
  const [actionError, setActionError] = useState("");
  const navigationStartedRef = useRef(false);
  const expiryAttemptedRef = useRef(false);
  const retryInFlightRef = useRef(false);

  useEffect(() => {
    let disposed = false;
    let pollingStopped = false;
    let requestInFlight = false;
    let pollTimeout;
    let controller;

    if (!merchantTranId) return undefined;

    const scheduleNextPoll = () => {
      if (disposed || pollingStopped || document.visibilityState === "hidden") return;

      window.clearTimeout(pollTimeout);
      pollTimeout = window.setTimeout(fetchStatus, POLL_INTERVAL_MS);
    };

    const fetchStatus = async () => {
      if (disposed || pollingStopped || requestInFlight) return;

      requestInFlight = true;
      controller = new AbortController();

      try {
        const response = await axios.get(`/payment-gateway/payway/${merchantTranId}`, {
          signal: controller.signal,
        });
        if (disposed) return;

        const nextTransaction = response.data?.payment_transaction || null;
        const status = String(nextTransaction?.status || "").toLowerCase();

        setTransaction(nextTransaction);
        if (Object.prototype.hasOwnProperty.call(response.data || {}, "payment_gateway")) {
          setPaymentGateway(response.data.payment_gateway || null);
        }
        setNotFound(!nextTransaction);
        setNetworkIssue(false);
        setLoading(false);

        if (status === "approved") {
          pollingStopped = true;
          setPaymentSuccessful(true);
          return;
        }

        if (TERMINAL_STATUSES.has(status) || !ACTIVE_STATUSES.has(status)) {
          pollingStopped = true;
          return;
        }

        scheduleNextPoll();
      } catch (error) {
        if (disposed || error?.code === "ERR_CANCELED" || axios.isCancel?.(error)) return;

        setLoading(false);

        if (error?.response?.status === 404) {
          pollingStopped = true;
          setTransaction(null);
          setNotFound(true);
          return;
        }

        if (error?.response?.status === 401) {
          pollingStopped = true;
          return;
        }

        setNetworkIssue(true);
        scheduleNextPoll();
      } finally {
        requestInFlight = false;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        window.clearTimeout(pollTimeout);
        return;
      }

      if (!pollingStopped) {
        window.clearTimeout(pollTimeout);
        fetchStatus();
      }
    };

    setLoading(!initialTransaction);
    setNotFound(false);
    setNetworkIssue(false);
    setPaymentSuccessful(false);
    setActionError("");
    setExpiryPhase("");
    expiryAttemptedRef.current = false;
    retryInFlightRef.current = false;
    navigationStartedRef.current = false;
    fetchStatus();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      disposed = true;
      pollingStopped = true;
      window.clearTimeout(pollTimeout);
      controller?.abort();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [initialTransaction, merchantTranId, navigate]);

  useEffect(() => {
    let disposed = false;
    let countdownTimeout;
    let phaseTimeout;
    const status = String(transaction?.status || "").toLowerCase();
    const expiresAt = transaction?.expires_at ? Date.parse(transaction.expires_at) : NaN;

    if (!ACTIVE_STATUSES.has(status) || !Number.isFinite(expiresAt)) {
      return undefined;
    }

    const tick = () => {
      if (disposed) return;
      const remaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setSecondsRemaining(remaining);

      if (remaining > 0) {
        countdownTimeout = window.setTimeout(tick, 1000);
        return;
      }

      if (expiryAttemptedRef.current) return;
      expiryAttemptedRef.current = true;
      setActionError("");
      setExpiryPhase("checking");
      phaseTimeout = window.setTimeout(() => !disposed && setExpiryPhase("closing"), 350);

      axios.post(`/payment-gateway/payway/${merchantTranId}/expire`)
        .then(({ data }) => {
          if (disposed) return;
          const nextTransaction = data?.payment_transaction || null;
          setTransaction(nextTransaction);
          setPaymentGateway(data?.payment_gateway || null);
          if (nextTransaction?.status === "approved") setPaymentSuccessful(true);
          setExpiryPhase("");
        })
        .catch((error) => {
          if (disposed) return;
          if (error.response?.data?.payment_transaction) {
            setTransaction(error.response.data.payment_transaction);
            setPaymentGateway(error.response.data.payment_gateway || null);
          }
          setExpiryPhase("");
          setActionError("closeFailed");
        });
    };

    tick();
    return () => {
      disposed = true;
      window.clearTimeout(countdownTimeout);
      window.clearTimeout(phaseTimeout);
    };
  }, [merchantTranId, transaction?.expires_at, transaction?.status]);

  const continueToOrder = () => {
    const status = String(transaction?.status || "").toLowerCase();
    const orderId = transaction?.order_id;

    if (!paymentSuccessful || status !== "approved" || !orderId || navigationStartedRef.current) {
      return;
    }

    navigationStartedRef.current = true;
    navigate(`/orders/${orderId}/detail`, { replace: true });
  };

  const handleSuccessKeyDown = (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      continueToOrder();
    }
  };

  const handleQrAction = async (event) => {
    const filename = qrDownloadFilename(transaction?.merchant_tran_id || merchantTranId);
    let pngFile;

    try {
      pngFile = pngFileFromDataUri(paymentGateway?.qr_image, filename);
    } catch {
      return;
    }

    if (!pngFile || !navigator.canShare?.({ files: [pngFile] })) {
      return;
    }

    event.preventDefault();

    try {
      await navigator.share({ files: [pngFile] });
    } catch (error) {
      if (error?.name !== "AbortError") {
        setQrShareFallback(true);
      }
    }
  };

  const retryPayment = async () => {
    if (!transaction?.can_retry || retryInFlightRef.current) return;
    retryInFlightRef.current = true;
    setActionError("");
    setExpiryPhase("creating");

    try {
      const { data } = await axios.post(`/payment-gateway/payway/${merchantTranId}/retry`);
      const nextTransaction = data?.payment_transaction;
      if (!nextTransaction?.merchant_tran_id) throw new Error("Missing retry transaction");

      setTransaction(nextTransaction);
      setPaymentGateway(data.payment_gateway || null);
      setExpiryPhase("");
      expiryAttemptedRef.current = false;
      navigate(`/aba-payment/${nextTransaction.merchant_tran_id}`, {
        replace: true,
        state: { paymentTransaction: nextTransaction, paymentGateway: data.payment_gateway || null },
      });
    } catch (error) {
      const nextTransaction = error.response?.data?.payment_transaction;
      if (nextTransaction?.status === "approved") {
        setTransaction(nextTransaction);
        setPaymentGateway(null);
        setPaymentSuccessful(true);
      } else {
        setActionError("retryFailed");
      }
      setExpiryPhase("");
    } finally {
      retryInFlightRef.current = false;
    }
  };

  const statusLabel = transaction?.status
    ? t[`paymentSimulatorStatus_${transaction.status}`] || transaction.status
    : t.notAvailable;

  if (loading) {
    return (
      <main className="payment-simulator-page customer-aba-payment">
        <section className="payment-simulator-card">
          <p className="checkout-helper">{t.loading}</p>
        </section>
      </main>
    );
  }

  if (networkIssue && !transaction) {
    return (
      <main className="payment-simulator-page customer-aba-payment">
        <section className="payment-simulator-card">
          <div className="payment-simulator-badge">{t.paymentAba}</div>
          <h1>{t.abaPaymentTitle}</h1>
          <p className="checkout-helper" role="status">{t.abaPaymentConnectionIssue}</p>
          <Link to="/orders" className="payment-simulator-secondary">
            {t.viewOrderHistory}
          </Link>
        </section>
      </main>
    );
  }

  if (notFound || !transaction) {
    return (
      <main className="payment-simulator-page customer-aba-payment">
        <section className="payment-simulator-card">
          <div className="payment-simulator-badge">{t.paymentAba}</div>
          <h1>{t.abaPaymentTitle}</h1>
          <p className="checkout-helper">{t.paymentSimulatorNotFound}</p>
          <Link to="/orders" className="payment-simulator-secondary">
            {t.viewOrderHistory}
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="payment-simulator-page customer-aba-payment">
      <section className="payment-simulator-card">
        <div className="payment-simulator-badge">{t.paymentAba}</div>
        <div className="payment-simulator-header">
          <div>
            <h1>{t.abaPaymentTitle}</h1>
            <p>{t.abaPaymentDescription}</p>
          </div>
          <span className={`payment-simulator-status status-${transaction.status}`}>
            {statusLabel}
          </span>
        </div>

        {transaction.status === "expired" ? (
          <div className="aba-payment-expired" role="status">
            <i className="bi bi-clock-history" aria-hidden="true" />
            <h2>{t.abaPaymentQrExpired}</h2>
            <p>{t.abaPaymentQrExpiredMessage}</p>
            <button type="button" className="payment-simulator-btn approve" disabled={!transaction.can_retry || expiryPhase === "creating"} onClick={retryPayment}>
              {expiryPhase === "creating" ? t.abaPaymentCreatingNew : t.abaPaymentPayAgain}
            </button>
          </div>
        ) : paymentGateway?.qr_image ? (
          <div className="aba-payment-qr">
            <img src={paymentGateway.qr_image} alt={t.abaPaymentQrAlt} />
          </div>
        ) : (
          <div className="checkout-helper" role={checkoutQrInitializationFailed ? "alert" : undefined}>
            {checkoutQrInitializationFailed ? t.orderQrFailed : t.abaPaymentQrUnavailable}
          </div>
        )}

        {transaction.status !== "expired" && transaction.can_retry && (
          <div className="aba-payment-expired" role="group" aria-label={t.abaPaymentTitle}>
            <button type="button" className="payment-simulator-btn approve" disabled={expiryPhase === "creating"} onClick={retryPayment}>
              {expiryPhase === "creating" ? t.abaPaymentCreatingNew : t.abaPaymentPayAgain}
            </button>
          </div>
        )}

        <div className="payment-simulator-grid">
          <div>
            <span>{t.merchantTransactionId}</span>
            <strong>{transaction.merchant_tran_id}</strong>
          </div>
          <div>
            <span>{t.totalAmount}</span>
            <strong>${Number(paymentGateway?.amount || transaction.amount || 0).toFixed(2)}</strong>
          </div>
          <div>
            <span>{t.currency}</span>
            <strong>{paymentGateway?.currency || transaction.currency}</strong>
          </div>
          <div>
            <span>{t.paymentStatus}</span>
            <strong>{statusLabel}</strong>
          </div>
        </div>

        <p className="checkout-helper">{t.abaPaymentScanGuidance}</p>
        {secondsRemaining !== null && ACTIVE_STATUSES.has(String(transaction.status).toLowerCase()) ? (
          <p className="aba-payment-countdown" role="timer">
            {t.abaPaymentExpiresIn} {String(Math.floor(secondsRemaining / 60)).padStart(2, "0")}:{String(secondsRemaining % 60).padStart(2, "0")}
          </p>
        ) : null}
        {expiryPhase === "checking" ? <p className="checkout-helper" role="status">{t.abaPaymentCheckingStatus}</p> : null}
        {expiryPhase === "closing" ? <p className="checkout-helper" role="status">{t.abaPaymentClosingExpired}</p> : null}
        {actionError ? <p className="account-error" role="alert">{actionError === "closeFailed" ? t.abaPaymentUnableClose : t.abaPaymentUnableRetry}</p> : null}
        {networkIssue ? (
          <p className="checkout-helper" role="status">{t.abaPaymentConnectionIssue}</p>
        ) : null}

        <div className="payment-simulator-footer">
          {transaction.status !== "expired" && paymentGateway?.abapay_deeplink ? (
            <a className="payment-simulator-btn approve" href={paymentGateway.abapay_deeplink}>
              {t.openAbaMobile}
            </a>
          ) : null}
          {transaction.status !== "expired" && paymentGateway?.qr_image ? (
            <a
              className="payment-simulator-secondary aba-payment-download"
              href={paymentGateway.qr_image}
              download={qrDownloadFilename(transaction.merchant_tran_id || merchantTranId)}
              onClick={handleQrAction}
            >
              <i className="bi bi-box-arrow-up" aria-hidden="true" />
              <span>{t.saveShareQr}</span>
            </a>
          ) : null}
          <Link to="/orders" className="payment-simulator-secondary">
            {t.viewOrderHistory}
          </Link>
        </div>

        {qrShareFallback && paymentGateway?.qr_image ? (
          <div className="aba-payment-share-fallback" role="status">
            <p>{t.qrShareFallbackGuidance}</p>
            <a
              href={paymentGateway.qr_image}
              download={qrDownloadFilename(transaction.merchant_tran_id || merchantTranId)}
            >
              {t.downloadQr}
            </a>
          </div>
        ) : null}
      </section>

      {paymentSuccessful ? (
        <div
          className="aba-payment-success-overlay"
          role="button"
          tabIndex={0}
          aria-labelledby="aba-payment-success-title"
          aria-describedby="aba-payment-success-message aba-payment-success-action"
          onClick={continueToOrder}
          onKeyDown={handleSuccessKeyDown}
        >
          <div className="aba-payment-success-dialog">
            <div className="aba-payment-success-icon" aria-hidden="true">
              <i className="bi bi-check2" />
            </div>
            <h1 id="aba-payment-success-title">{t.abaPaymentSuccessfulTitle}</h1>
            <p id="aba-payment-success-message">{t.abaPaymentSuccessfulMessage}</p>
            <small id="aba-payment-success-action">{t.abaPaymentContinue}</small>
          </div>
        </div>
      ) : null}
    </main>
  );
}

export default AbaPayment;
