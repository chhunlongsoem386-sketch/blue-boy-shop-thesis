import { useEffect, useState } from "react";
import axios from "axios";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { notify } from "../utils/notify";
import langData from "../lang";

function PaymentSimulator({ lang }) {
  const { merchantTranId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const t = langData[lang] || langData.EN;
  const [transaction, setTransaction] = useState(location.state?.paymentTransaction || null);
  const [order, setOrder] = useState(location.state?.order || null);
  const [loading, setLoading] = useState(!location.state?.paymentTransaction);
  const [simulating, setSimulating] = useState("");

  useEffect(() => {
    let ignore = false;

    if (!merchantTranId) return undefined;

    setLoading(true);
    axios
      .get(`/payment-gateway-simulator/payway/${merchantTranId}`)
      .then((response) => {
        if (ignore) return;

        const nextTransaction = response.data?.payment_transaction;
        setTransaction(nextTransaction);
        setOrder(nextTransaction?.order || location.state?.order || null);
      })
      .catch(() => {
        if (!ignore) notify.error(t.paymentSimulatorLoadFailed);
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, [merchantTranId]);

  const handleSimulate = async (result) => {
    setSimulating(result);

    try {
      let targetMerchantTranId = merchantTranId;

      if (["declined", "cancelled", "failed", "expired"].includes(transaction?.status)) {
        const retryResponse = await axios.post(
          `/payment-gateway-simulator/payway/${merchantTranId}/retry`
        );
        const retryTransaction = retryResponse.data?.payment_transaction;

        if (retryTransaction?.merchant_tran_id) {
          targetMerchantTranId = retryTransaction.merchant_tran_id;
          setTransaction(retryTransaction);
          setOrder(retryTransaction.order || order);
          navigate(`/payment-simulator/${targetMerchantTranId}`, {
            replace: true,
            state: {
              paymentTransaction: retryTransaction,
              order: retryTransaction.order || order,
            },
          });
        }
      }

      const response = await axios.post(`/payment-gateway-simulator/payway/${targetMerchantTranId}`, {
        result,
      });
      const nextTransaction = response.data?.payment_transaction;
      setTransaction(nextTransaction);
      setOrder(nextTransaction?.order || order);
      notify.success(t.paymentSimulationUpdated);
    } catch (error) {
      notify.error(error.response?.data?.message || t.paymentSimulationFailed);
    } finally {
      setSimulating("");
    }
  };

  const statusLabel = transaction?.status
    ? t[`paymentSimulatorStatus_${transaction.status}`] || t[transaction.status] || transaction.status
    : t.notAvailable;

  if (loading) {
    return (
      <main className="payment-simulator-page">
        <section className="payment-simulator-card">
          <p className="checkout-helper">{t.loading}</p>
        </section>
      </main>
    );
  }

  if (!transaction) {
    return (
      <main className="payment-simulator-page">
        <section className="payment-simulator-card">
          <div className="payment-simulator-badge">{t.paymentSimulatorTestMode}</div>
          <h1>{t.paymentSimulatorTitle}</h1>
          <p className="checkout-helper">{t.paymentSimulatorNotFound}</p>
          <Link to="/orders" className="payment-simulator-secondary">
            {t.viewOrderHistory}
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="payment-simulator-page">
      <section className="payment-simulator-card">
        <div className="payment-simulator-badge">{t.paymentSimulatorTestMode}</div>
        <div className="payment-simulator-header">
          <div>
            <h1>{t.paymentSimulatorTitle}</h1>
            <p>{t.paymentSimulatorDescription}</p>
          </div>
          <span className={`payment-simulator-status status-${transaction.status}`}>
            {statusLabel}
          </span>
        </div>

        <div className="payment-simulator-grid">
          <div>
            <span>{t.orderId}</span>
            <strong>#{order?.id || transaction.order_id}</strong>
          </div>
          <div>
            <span>{t.merchantTransactionId}</span>
            <strong>{transaction.merchant_tran_id}</strong>
          </div>
          <div>
            <span>{t.totalAmount}</span>
            <strong>${Number(transaction.amount || 0).toFixed(2)}</strong>
          </div>
          <div>
            <span>{t.currency}</span>
            <strong>{transaction.currency}</strong>
          </div>
          <div>
            <span>{t.paymentMethod}</span>
            <strong>{transaction.payment_method}</strong>
          </div>
          <div>
            <span>{t.paymentStatus}</span>
            <strong>{statusLabel}</strong>
          </div>
        </div>

        <div className="payment-simulator-actions">
          <button
            type="button"
            className="payment-simulator-btn approve"
            onClick={() => handleSimulate("approved")}
            disabled={Boolean(simulating)}
          >
            {simulating === "approved" ? t.loading : t.simulateApproved}
          </button>
          <button
            type="button"
            className="payment-simulator-btn pending"
            onClick={() => handleSimulate("pending")}
            disabled={Boolean(simulating)}
          >
            {simulating === "pending" ? t.loading : t.simulatePending}
          </button>
          <button
            type="button"
            className="payment-simulator-btn decline"
            onClick={() => handleSimulate("declined")}
            disabled={Boolean(simulating)}
          >
            {simulating === "declined" ? t.loading : t.simulateDeclined}
          </button>
        </div>

        <div className="payment-simulator-footer">
          <button
            type="button"
            className="payment-simulator-secondary"
            onClick={() => navigate("/orders")}
          >
            {t.viewOrderHistory}
          </button>
          <button
            type="button"
            className="payment-simulator-secondary"
            onClick={() => navigate("/home")}
          >
            {t.backToShop}
          </button>
        </div>
      </section>
    </main>
  );
}

export default PaymentSimulator;
