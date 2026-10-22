import { subscribeTelegramEvent, readyTelegram } from "../utils/telegramBridge";
import { useTelegramTheme } from "../context/telegramTheme";
import { safeLocalStorageGet } from "../utils/safeStorage.js";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { useTelegramLanguage } from "../context/useTelegramLanguage";
import { addressLabels } from "../utils/customerAddresses";
import { getTelegramSessionUser, invalidateTelegramSessionIfCurrent, verifyTelegramSession } from "../utils/telegramSession";
import { isUsableTelegramCheckoutAddress, readTelegramCheckoutDraft, resolveTelegramCheckoutAddress, saveTelegramCheckoutDraft, telegramCheckoutAddressId } from "../utils/telegramCheckoutDraft";
import "./telegram-mini-app.css";
import "./telegram-checkout-shipping-address.css";

const sameSession = session => {
  const webApp = window.Telegram?.WebApp;
  if (!session?.token || !session.launch || !webApp?.platform || webApp.platform === "unknown"
    || session.token !== safeLocalStorageGet("token") || session.launch !== webApp.initData) return false;
  if (!session.customer) return true;
  const customer = getTelegramSessionUser();
  return customer?.role === "customer" && String(customer.id) === String(session.customer.id)
    && customer.email === session.customer.email;
};
const displayText = value => typeof value === "string" ? value : "";

export default function TelegramCheckoutShippingAddress() {
  const { lang, t } = useTelegramLanguage();
  const navigate = useNavigate();
  const [webApp] = useState(() => window.Telegram?.WebApp);
  const { theme } = useTelegramTheme();
  const [result, setResult] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => { if (webApp) readyTelegram(webApp); }, [webApp]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const session = { token: safeLocalStorageGet("token"), launch: window.Telegram?.WebApp?.initData, customer: getTelegramSessionUser() };
    const checkSession = () => {
      if (!active || sameSession(session)) return;
      active = false;
      controller.abort();
      setResult({ status: "signin" });
    };
    window.addEventListener("userChanged", checkSession);
    window.addEventListener("storage", checkSession);
    window.addEventListener("focus", checkSession);
    document.addEventListener("visibilitychange", checkSession);
    const stopActivation = subscribeTelegramEvent(webApp, "activated", checkSession);
    const load = async () => {
      let verified = false;
      try {
        const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
        const token = await verifyTelegramSession(api);
        if (!active) return;
        const customer = getTelegramSessionUser();
        if (!customer || token !== session.token || !sameSession(session) || !readTelegramCheckoutDraft()) {
          setResult({ status: "signin" }); return;
        }
        session.customer = customer;
        verified = true;
        const { data } = await api.get("/me/addresses", {
          headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
        });
        if (!active) return;
        if (!sameSession(session)) { checkSession(); return; }
        if (!Array.isArray(data?.addresses) || data.addresses.some(address => !address || typeof address !== "object" || Array.isArray(address))) {
          throw new Error("Invalid address response");
        }
        const selected = resolveTelegramCheckoutAddress(data.addresses);
        setResult({ status: "ready", addresses: data.addresses, selectedId: selected?.id ?? null, session });
      } catch (error) {
        if (error.response?.status === 401) invalidateTelegramSessionIfCurrent(session.token);
        if (!active) return;
        const status = error.response?.status;
        const signin = !sameSession(session) || [401, 403].includes(status) || (!verified && status === 422);
        setResult({ status: signin ? "signin" : "error" });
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

  const selectAddress = address => {
    if (!sameSession(result.session)) { setResult({ status: "signin" }); return; }
    if (!isUsableTelegramCheckoutAddress(address)) return;
    if (!saveTelegramCheckoutDraft({ selectedAddressId: address.id })) { setResult({ status: "signin" }); return; }
    navigate("/telegram-app/checkout", { replace: true });
  };
  const retry = () => { setResult({ status: "loading" }); setAttempt(value => value + 1); };
  const status = result.session && !sameSession(result.session) ? "signin" : result.status;

  return <main className="telegram-mini-app telegram-checkout-shipping-address" data-telegram-theme={webApp?.platform && webApp.platform !== "unknown" ? theme : undefined}>
    <div className="telegram-checkout-shipping-address__content">
      <Link className="telegram-checkout-shipping-address__back" to="/telegram-app/checkout"><i className="bi bi-arrow-left" aria-hidden="true" />{t.backToCheckout}</Link>
      <h1>{t.shippingAddress}</h1>
      {status === "loading" ? <p role="status">{t.loadingAddresses}</p>
        : status === "signin" ? <><p role="status">{t.bbsSignInAgain}</p><Link to="/telegram-app">{t.returnToMiniApp}</Link></>
          : status === "error" ? <div role="alert"><p>{t.shippingAddressFlow.loadFailed}</p><button type="button" onClick={retry}>{t.retry}</button></div>
            : <>
              {result.addresses.length === 0 ? <p>{t.savedAddresses.empty}</p>
                : <div className="telegram-checkout-shipping-address__list" aria-label={t.savedAddresses.title}>
                  {result.addresses.map((address, index) => {
                    const usable = isUsableTelegramCheckoutAddress(address);
                    const selected = usable && String(address.id) === String(result.selectedId);
                    const addressId = telegramCheckoutAddressId(address.id);
                    return <div className="telegram-checkout-shipping-address__row" key={address.id ?? `unavailable-${index}`}><button type="button" disabled={!usable} aria-pressed={selected}
                      className={`telegram-checkout-shipping-address__card${selected ? " is-selected" : ""}`} onClick={() => selectAddress(address)}>
                      <span className="telegram-checkout-shipping-address__indicator" aria-hidden="true"><i className={`bi ${selected ? "bi-check-circle-fill" : "bi-circle"}`} /></span>
                      <span className="telegram-checkout-shipping-address__details">
                        <span className="telegram-checkout-shipping-address__label"><strong title={displayText(address.recipient_name)}>{displayText(address.recipient_name)}</strong>
                          {address.is_default && <span className="telegram-checkout-shipping-address__default">{t.savedAddresses.default}</span>}
                        </span>
                        <span className="telegram-checkout-shipping-address__phone">{displayText(address.phone)}</span>
                        <span className="telegram-checkout-shipping-address__muted">{addressLabels(address, lang).map(label => label || t.savedAddresses.unavailable).join(" · ")}</span>
                        {displayText(address.address_detail) && <span className="telegram-checkout-shipping-address__muted">{address.address_detail}</span>}
                        {!usable && <span>{t.shippingAddressFlow.notFound}</span>}
                        {selected && <span className="telegram-checkout-shipping-address__selected">{t.shippingAddressFlow.selected}</span>}
                      </span>
                    </button>
                      {addressId !== null && <Link className="telegram-checkout-shipping-address__edit" to={`/telegram-app/addresses/${addressId}/edit`}
                        aria-label={`${t.edit} ${displayText(address.recipient_name)} — ${displayText(address.phone)}`} onClick={event => {
                          if (!sameSession(result.session)) { event.preventDefault(); setResult({ status: "signin" }); }
                        }}><i className="bi bi-pencil" aria-hidden="true" /></Link>}
                    </div>;
                  })}
                </div>}
              {result.addresses.length < 10 ? <Link className="telegram-checkout-shipping-address__create" to="/telegram-app/addresses/new"><i className="bi bi-plus-lg" aria-hidden="true" /><span>{t.shippingAddressFlow.create}</span></Link>
                : <p role="status">{t.savedAddresses.limit}</p>}
            </>}
    </div>
  </main>;
}
