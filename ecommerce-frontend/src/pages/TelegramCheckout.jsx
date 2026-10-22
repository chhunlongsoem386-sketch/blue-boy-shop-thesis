import { trackTelegramMutation } from "../utils/telegramSession";
import { useTelegramTheme } from "../context/telegramTheme";
import { subscribeTelegramEvent, readyTelegram } from "../utils/telegramBridge";
import { safeLocalStorageGet } from "../utils/safeStorage.js";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { useTelegramLanguage } from "../context/useTelegramLanguage";
import { playError, playPlaceOrderSuccess, playSelection } from "../utils/sounds";
import { getTelegramSessionUser, invalidateTelegramSessionIfCurrent, verifyTelegramSession } from "../utils/telegramSession";
import { addressLabels } from "../utils/customerAddresses";
import { savedAddressCheckoutFields, normalizeCheckoutPhoneForOrder } from "../utils/checkoutAddresses";
import { calculateCheckoutPreview, calculateShippingFee, defaultCheckoutForm, formatDbCart, getCartItemOptions, getRepeatCustomerOffer, getDeliveryRuleId, resolveCartImageUrl } from "../utils/checkout";
import { clearTelegramCheckoutDraft, isUsableTelegramCheckoutAddress as usable, readTelegramCheckoutDraft, resolveTelegramCheckoutAddress, saveTelegramCheckoutDraft } from "../utils/telegramCheckoutDraft";
import TelegramLanguageSelector from "../components/TelegramLanguageSelector";
import "./telegram-mini-app.css";
import "./telegram-shop.css";
import "./telegram-checkout.css";

const sameSession = (token, launch, customerId) => safeLocalStorageGet("token") === token
  && window.Telegram?.WebApp?.initData === launch
  && (customerId == null || String(getTelegramSessionUser()?.id) === String(customerId));

// Handle each protected response before combined requests or stale UI guards
// can discard it. A previous request's token cannot invalidate a newer login.
const protectedRequest = (request, token) => Promise.resolve(request).catch(error => {
  if (error.response?.status === 401) invalidateTelegramSessionIfCurrent(token);
  throw error;
});

const validOrderId = value => /^(?:[1-9]\d*)$/.test(String(value)) && Number.isSafeInteger(Number(value));
const validMerchantId = value => typeof value === "string" && /^[A-Za-z0-9_-]+$/.test(value);

function PaymentLogo({ method }) {
  const [failed, setFailed] = useState(false);
  return <span className="telegram-checkout__payment-logo">{!failed && <img src={`/assets/brands/${method.toLowerCase()}.png`} alt={method} onError={() => setFailed(true)} />}</span>;
}

function CheckoutThumbnail({ item }) {
  const { t } = useTelegramLanguage();
  const image = resolveCartImageUrl(item);
  const [failedImage, setFailedImage] = useState(null);
  return <div className="telegram-checkout__thumbnail">
    {image && failedImage !== image ? <img src={image} alt={item.name} onError={() => setFailedImage(image)} />
      : <span role="img" aria-label={t.noProductImage}>{(item.name || "?").charAt(0)}</span>}
  </div>;
}

export default function TelegramCheckout() {
  const { lang, t } = useTelegramLanguage();
  const navigate = useNavigate();
  const [webApp] = useState(() => window.Telegram?.WebApp);
  const { theme } = useTelegramTheme();
  const [result, setResult] = useState({ status: "loading", addresses: [] });
  const [selectedId, setSelectedId] = useState(null);
  const [shippingMethod, setShippingMethod] = useState(defaultCheckoutForm.shipping_method);
  const [paymentMethod, setPaymentMethod] = useState(defaultCheckoutForm.payment_method.toUpperCase());
  const [deliveryLocation, setDeliveryLocation] = useState("");
  const deliveryLocationRef = useRef(null);
  const [locationFocusRequest, setLocationFocusRequest] = useState(0);
  useLayoutEffect(() => {
    // Match website checkout: focus only after an explicit carrier interaction.
    if (locationFocusRequest > 0) deliveryLocationRef.current?.focus();
  }, [locationFocusRequest]);
  const [deliveryNote, setDeliveryNote] = useState("");
  const [repeatOfferPreview, setRepeatOfferPreview] = useState(null);
  const [submission, setSubmission] = useState({ status: "idle" });
  const submissionGuard = useRef(false);
  const mounted = useRef(false);
  const generation = useRef(0);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { if (webApp) readyTelegram(webApp); }, [webApp]);
  useEffect(() => {
    generation.current += 1;
    let active = true;
    const controller = new AbortController();
    const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
    const session = { token: safeLocalStorageGet("token"), launch: window.Telegram?.WebApp?.initData };
    const changed = () => {
      if (!active || sameSession(session.token, session.launch, session.customerId)) return;
      active = false;
      generation.current += 1;
      controller.abort();
      readTelegramCheckoutDraft();
      setResult({ status: "signin", addresses: [] });
    };
    window.addEventListener("userChanged", changed);
    window.addEventListener("storage", changed);
    window.addEventListener("focus", changed);
    document.addEventListener("visibilitychange", changed);
    const stopActivation = subscribeTelegramEvent(webApp, "activated", changed);
    const loadRepeatOffer = async (config, token) => {
      try {
        const [account, orders] = await Promise.all([
          protectedRequest(api.get("/me", config), token),
          protectedRequest(api.get("/orders", config), token),
        ]);
        if (!active || submissionGuard.current) return;
        if (!sameSession(session.token, session.launch, session.customerId)) { changed(); return; }
        if (account.data?.role !== "customer" || String(account.data.id) !== String(session.customerId) || !Array.isArray(orders.data)) {
          setRepeatOfferPreview(null); return;
        }
        const completedOrders = orders.data.filter(order => order.status === "completed").length;
        setRepeatOfferPreview(getRepeatCustomerOffer(completedOrders + 1));
      } catch (error) {
        if (!active || submissionGuard.current) return;
        if (!sameSession(session.token, session.launch, session.customerId)) { changed(); return; }
        if ([401, 403].includes(error.response?.status)) setResult({ status: "signin", addresses: [] });
        else setRepeatOfferPreview(null);
      }
    };
    const load = async () => {
      let token;
      try { token = await verifyTelegramSession(api); }
      catch (error) {
        const invalid = !sameSession(session.token, session.launch) || !session.token || !session.launch
          || !webApp?.platform || webApp.platform === "unknown" || [401, 403, 422].includes(error.response?.status);
        if (active) setResult({ status: invalid ? "signin" : "error", addresses: [] });
        return;
      }
      if (!active) return;
      if (!sameSession(session.token, session.launch) || token !== session.token) { changed(); return; }
      session.customerId = getTelegramSessionUser()?.id;
      const launch = window.Telegram?.WebApp?.initData;
      try {
        const config = { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal };
        const [{ data }, cart] = await Promise.all([
          protectedRequest(api.get("/me/addresses", config), token),
          protectedRequest(api.get("/cart", config), token),
        ]);
        if (!Array.isArray(cart.data)) throw new Error("Invalid cart");
        if (!active) return;
        if (!sameSession(token, launch, session.customerId)) {
          setResult({ status: "signin", addresses: [] }); return;
        }
        if (!Array.isArray(data?.addresses) || data.addresses.some(address => !address || typeof address !== "object")) throw new Error("Invalid addresses");
        const draft = readTelegramCheckoutDraft();
        if (!draft) { setResult({ status: "signin", addresses: [] }); return; }
        setSelectedId(resolveTelegramCheckoutAddress(data.addresses)?.id ?? null);
        setShippingMethod(draft.shippingMethod);
        setDeliveryLocation(draft.deliveryLocation);
        setDeliveryNote(draft.deliveryNote);
        setPaymentMethod(draft.paymentMethod);
        setRepeatOfferPreview(null);
        setResult({ status: "ready", addresses: data.addresses, cart: formatDbCart(cart.data), token, launch, customerId: draft.customerId });
        void loadRepeatOffer(config, token);
      } catch (error) {
        if (active) setResult({ status: !sameSession(session.token, session.launch) || [401, 403].includes(error.response?.status) ? "signin" : "error", addresses: [] });
      }
    };
    load();
    return () => {
      active = false; generation.current += 1; controller.abort();
      window.removeEventListener("userChanged", changed);
      window.removeEventListener("storage", changed);
      window.removeEventListener("focus", changed);
      document.removeEventListener("visibilitychange", changed);
      stopActivation();
    };
  }, [attempt, webApp]);
  const selected = result.addresses.find(address => address.id === selectedId);
  const shippingFee = selected && usable(selected) ? calculateShippingFee(result.cart || [], savedAddressCheckoutFields(selected).province) : null;
  const subtotal = (result.cart || []).reduce((sum, item) => sum + item.price * Number(item.quantity), 0);
  const { repeatOfferAmount, grandTotal } = calculateCheckoutPreview(subtotal, repeatOfferPreview, shippingFee ?? 0);
  const ready = result.status === "ready" && sameSession(result.token, result.launch, result.customerId) && result.cart?.length > 0 && ["ABA", "ACLEDA", "KHQR"].includes(paymentMethod) && selected && usable(selected) && ["VET", "J&T Express"].includes(shippingMethod) && Boolean(deliveryLocation.trim());
  const updateChoices = patch => {
    if (!sameSession(result.token, result.launch, result.customerId) || !saveTelegramCheckoutDraft(patch)) {
      setResult({ status: "signin", addresses: [] }); return;
    }
    if ((Object.hasOwn(patch, "shippingMethod") && patch.shippingMethod !== shippingMethod)
      || (Object.hasOwn(patch, "paymentMethod") && patch.paymentMethod !== paymentMethod)) playSelection();
    if (Object.hasOwn(patch, "shippingMethod")) setShippingMethod(patch.shippingMethod);
    if (Object.hasOwn(patch, "deliveryLocation")) setDeliveryLocation(patch.deliveryLocation);
    if (Object.hasOwn(patch, "paymentMethod")) setPaymentMethod(patch.paymentMethod);
    if (Object.hasOwn(patch, "deliveryNote")) setDeliveryNote(patch.deliveryNote);
  };
  const placeOrder = async () => {
    if (submissionGuard.current || !ready) return;
    submissionGuard.current = true;
    const checkoutGeneration = generation.current;
    setSubmission({ status: "pending" });
    const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
    let token, customer;
    const sameSession = () => safeLocalStorageGet("token") === token && window.Telegram?.WebApp?.initData === result.launch
      && String(getTelegramSessionUser()?.id) === String(result.customerId);
    try {
      token = await verifyTelegramSession(api);
      if (token !== result.token || !sameSession()) throw new Error("Session changed");
      const me = await protectedRequest(api.get("/me", { headers: { Authorization: `Bearer ${token}` } }), token);
      customer = me.data;
      if (!sameSession() || customer?.role !== "customer" || typeof customer.email !== "string" || !customer.email) throw new Error("Invalid customer");
    } catch {
      if (mounted.current) { setResult({ status: "signin", addresses: [] }); }
      return;
    }
    if (!mounted.current) return;
    const fields = savedAddressCheckoutFields(selected);
    const checkoutLocale = ["EN", "KH", "CN"].includes(lang) ? lang : "EN";
    // addressLabels resolves saved codes through getLocationLabel, including ambiguous villages.
    const [province, district_khan, commune_sangkat, village] = addressLabels(selected, checkoutLocale);
    const payload = {
      customer_name: fields.customer_name,
      customer_phone: normalizeCheckoutPhoneForOrder(fields.customer_phone),
      customer_email: customer.email,
      telegram_number: fields.telegram_number,
      address_detail: fields.address_detail,
      province, district_khan, commune_sangkat, village,
      shipping_method: shippingMethod,
      delivery_location: deliveryLocation.trim(),
      payment_method: paymentMethod,
      locale: checkoutLocale,
      delivery_note: deliveryNote,
      cart: result.cart.map(item => {
        const { color, size } = getCartItemOptions(item);
        return { id: item.id, product_variant_id: item.product_variant_id || item.variant?.id || null, quantity: item.quantity, options: { color, size } };
      }),
    };
    const config = { headers: { Authorization: `Bearer ${token}` } };
    const committed = async (data, recovery) => {
      const merchantTranId = data.payment_transaction?.merchant_tran_id;
      const orderId = data.order.id;
      const consistentTransaction = data.payment_transaction?.order_id == null
        || String(data.payment_transaction.order_id) === String(orderId);
      const paymentPath = paymentMethod === "ABA" && validOrderId(orderId) && validMerchantId(merchantTranId)
        && consistentTransaction ? `/telegram-app/payment/${encodeURIComponent(merchantTranId)}` : null;
      const directPayment = !recovery && paymentPath && data.payment_gateway?.provider === "aba_payway"
        && data.payment_gateway?.mode === "generate_qr"
        && (data.payment_gateway.merchant_tran_id == null || data.payment_gateway.merchant_tran_id === merchantTranId);
      const currentCheckout = () => mounted.current && generation.current === checkoutGeneration
        && submissionGuard.current && sameSession();
      // Preserve references before cleanup. Never release the submission guard after commit.
      if (mounted.current) setSubmission({ status: "committed", orderId, merchantTranId,
        paymentGateway: data.payment_gateway, paymentSimulator: data.payment_simulator,
        paymentMethod, recovery, paymentPath: recovery || directPayment ? paymentPath : null,
        transitioning: Boolean(directPayment) });
      if (!sameSession()) return;
      if (!recovery) playPlaceOrderSuccess();
      if (String(getTelegramSessionUser()?.id) === String(result.customerId)) clearTelegramCheckoutDraft();
      let cleanupFailed = false;
      try { await protectedRequest(trackTelegramMutation(() => api.delete("/cart", config)), token); }
      catch { cleanupFailed = true; }
      if (directPayment && !cleanupFailed && currentCheckout()) {
        try {
          await navigate(paymentPath, { replace: true });
          return;
        } catch {
          // Navigation failure cannot turn an already-created order into a retryable checkout.
        }
      }
      if (mounted.current) setSubmission(current => ({ ...current, transitioning: false, cleanupFailed }));
    };
    try {
      const response = await protectedRequest(trackTelegramMutation(() => api.post("/checkout", payload, config)), token);
      if (response.status === 201 && response.data?.order?.id) await committed(response.data, false);
      else if (mounted.current) setSubmission({ status: "uncertain" });
    } catch (error) {
      const data = error.response?.data;
      if (error.response?.status === 422 && data?.error_code === "payway_qr_failed" && data.order?.id) {
        playError();
        await committed(data, true);
      } else if (error.response?.status === 401) {
        if (mounted.current) { setResult({ status: "signin", addresses: [] }); }
      } else if (error.response?.status === 422 && data?.errors && typeof data.errors === "object" && !Array.isArray(data.errors) && !data.order && !data.error_code) {
        playError();
        // Laravel field-validation failures occur before the order transaction.
        submissionGuard.current = false;
        if (mounted.current) { setSubmission({ status: "validation" }); }
      } else if (mounted.current) { playError(); setSubmission({ status: "uncertain" }); }
    }
  };
  const status = result.token && !sameSession(result.token, result.launch, result.customerId) ? "signin" : result.status;
  return <main className="telegram-mini-app telegram-shop telegram-checkout" data-telegram-theme={webApp?.platform && webApp.platform !== "unknown" ? theme : undefined}>
    <div className="telegram-shop__content">
      <div className="telegram-checkout__language"><TelegramLanguageSelector /></div>
      <Link className="telegram-checkout__back" to="/telegram-app/cart"><i className="bi bi-arrow-left" aria-hidden="true" />{t.backToCart}</Link>
      <h1>{t.checkout}</h1>
      {status === "loading" ? <p role="status">{t.loadingAddresses}</p>
        : status === "signin" ? <>{submission.status === "committed" && <p>{t.orderCreated}</p>}<p role="status">{t.bbsSignInAgain}</p><Link to="/telegram-app">{t.returnToMiniApp}</Link></>
          : status === "error" ? <div role="alert"><p>{t.savedAddresses.loadFailed}</p><button type="button" onClick={() => { setResult({ status: "loading", addresses: [] }); setSelectedId(null); setAttempt(value => value + 1); }}>{t.retry}</button></div>
            : submission.status === "committed" && submission.transitioning ? <p role="status">{t.placingOrder}</p>
            : submission.status === "committed" ? <section className="telegram-checkout__result" role="status">
              <h2><i className="bi bi-check-circle" aria-hidden="true" />{submission.recovery ? t.orderCreatedRecovery : t.orderCreated}</h2>
              <p>{t.orderId}: {submission.orderId}</p><p>{t.paymentMethod}: {submission.paymentMethod}</p>
              {submission.recovery ? <p>{t.orderQrFailed}</p>
                : submission.paymentGateway?.mode === "generate_qr" && <p>{t.paymentInitialized}</p>}
              {submission.paymentPath && <p><Link to={submission.paymentPath}>{submission.recovery ? t.resumePayment : t.continueToPayment}</Link></p>}
              {validOrderId(submission.orderId) && <p><Link to={`/telegram-app/orders/${submission.orderId}`}>{t.viewOrderDetail}</Link></p>}
              {!submission.recovery && <p>{submission.paymentPath ? t.viewPaymentQrHint : t.paymentPageComing}</p>}
              {submission.cleanupFailed && <p>{t.orderCartCleanupFailed}</p>}
            </section>
            : submission.status === "uncertain" ? <div role="alert"><p>{t.orderResultUncertain}</p><Link to="/telegram-app/cart">{t.backToCart}</Link></div>
            : <fieldset className="telegram-checkout__form" disabled={submission.status === "pending"} aria-label={t.checkoutDetails}>
              {submission.status === "validation" && <p role="alert">{t.checkoutDetailsInvalid}</p>}
              <div className="telegram-checkout__delivery">
              <section aria-labelledby="telegram-checkout-address-title">
                <h2 id="telegram-checkout-address-title"><i className="bi bi-geo-alt" aria-hidden="true" />{t.shippingAddress}</h2>
                <Link className="telegram-checkout__address" to="/telegram-app/checkout/shipping-address"
                  aria-disabled={submission.status === "pending" || undefined}
                  onClick={event => {
                    if (submission.status === "pending") event.preventDefault();
                    else if (!sameSession(result.token, result.launch, result.customerId)) {
                      event.preventDefault(); setResult({ status: "signin", addresses: [] });
                    }
                  }}>
                  {selected && usable(selected) ? <span className="telegram-checkout__address-copy"><span className="telegram-checkout__address-label"><strong title={selected.recipient_name} className="telegram-checkout__recipient">{selected.recipient_name}</strong>{selected.is_default && <span className="telegram-checkout__default">{t.savedAddresses.default}</span>}</span>
                    <span className="telegram-checkout__phone"><i className="bi bi-telephone" aria-hidden="true" />{selected.phone}</span>
                    <span>{addressLabels(selected, lang).join(" · ")}</span>
                    {selected.address_detail && <span>{selected.address_detail}</span>}
                  </span> : <span>{t.shippingAddressFlow.add}</span>}
                  <i className="bi bi-chevron-right" aria-hidden="true" />
                </Link>
              </section>
              <section className="telegram-checkout__shipping">
                <fieldset><legend><i className="bi bi-truck" aria-hidden="true" />{t.shippingMethod}</legend>
                  <div className="telegram-checkout__shipping-row">
                    <div className="telegram-checkout__carriers">{["VET", "J&T Express"].map(method => <label key={method} className={`telegram-checkout__method${shippingMethod === method ? " is-selected" : ""}`}>
                      <input type="radio" name="shipping-method" value={method} checked={shippingMethod === method}
                        onChange={() => {
                          updateChoices({ shippingMethod: method, deliveryLocation: "" });
                          setLocationFocusRequest(request => request + 1);
                        }}
                        onClick={() => {
                          // A checked radio does not emit change when selected again.
                          if (shippingMethod === method) setLocationFocusRequest(request => request + 1);
                        }}
                      /><span className="telegram-checkout__carrier-logo"><img src={method === "VET" ? "/assets/brands/vet.png" : "/assets/brands/jt-express.png"} alt="" aria-hidden="true" /></span>
                      <span>{method === "VET" ? t.deliveryCompanyVet : t.deliveryCompanyJnt}</span>
                    </label>)}</div>
                    <div className="telegram-checkout__location">
                      <label className="telegram-checkout__field-label" htmlFor="telegram-delivery-location"><i className="bi bi-pin-map" aria-hidden="true" />{t.deliveryLocation}</label>
                      <div className="telegram-checkout__location-field">
                        <input ref={deliveryLocationRef} id="telegram-delivery-location" type="text" value={deliveryLocation} placeholder={shippingMethod === "VET" ? t.enterVetLocation : t.enterJntLocation} onChange={event => updateChoices({ deliveryLocation: event.target.value })} />
                      </div>
                    </div>
                  </div>
                </fieldset>
                <div className="telegram-checkout__note">
                  <label className="telegram-checkout__field-label" htmlFor="telegram-delivery-note"><i className="bi bi-card-text" aria-hidden="true" />{t.deliveryNote}</label>
                  <textarea id="telegram-delivery-note" rows={2} value={deliveryNote} onChange={event => updateChoices({ deliveryNote: event.target.value })} aria-describedby="telegram-delivery-note-hint" />
                  <small id="telegram-delivery-note-hint">{t.optional}</small>
                </div>
              </section>
              </div>
              <section className="telegram-checkout__order" aria-labelledby="telegram-your-order-title">
                <h2 id="telegram-your-order-title"><i className="bi bi-bag-check" aria-hidden="true" />{t.yourOrder}</h2>
                {result.cart?.length === 0 && <p>{t.cartEmpty}</p>}
                <div className="telegram-checkout__items">{result.cart.map(item => {
                  const { color, size } = getCartItemOptions(item);
                  return <article key={item.cart_item_id}>
                    <CheckoutThumbnail item={item} />
                    <div className="telegram-checkout__item-copy"><h3 title={item.name}>{item.name}</h3>
                      <dl className="telegram-checkout__variants">
                        {color && <div><dt>{t.color}</dt><dd>{color}</dd></div>}{size && <div><dt>{t.size}</dt><dd>{size}</dd></div>}
                      </dl>
                      <dl className="telegram-checkout__item-amounts"><div><dt>{t.quantity}</dt><dd>{item.quantity}</dd></div><div><dt>{t.unitPrice}</dt><dd>${item.price.toFixed(2)}</dd></div></dl>
                    </div>
                    <dl className="telegram-checkout__line-total"><dt>{t.lineTotal}</dt><dd>${(item.price * Number(item.quantity)).toFixed(2)}</dd></dl>
                  </article>;
                })}</div>
                <dl className="telegram-checkout__totals">
                  <div><dt>{t.subtotal}</dt><dd>${subtotal.toFixed(2)}</dd></div>
                  <div><dt><i className="bi bi-tag" aria-hidden="true" />{t.repeatCustomerOffer}</dt><dd className={repeatOfferAmount > 0 ? "telegram-checkout__savings" : undefined}>{repeatOfferAmount === null ? t.calculatedAtCheckout : repeatOfferAmount > 0 ? `-$${repeatOfferAmount.toFixed(2)}` : "$0.00"}</dd></div>
                  <div className="telegram-checkout__shipping-summary"><dt><i className="bi bi-truck" aria-hidden="true" />{t.shipping}
                    <small>{shippingMethod === "VET" ? t.deliveryCompanyVet : t.deliveryCompanyJnt}</small>
                    {shippingFee === 0 && getDeliveryRuleId(result.cart, savedAddressCheckoutFields(selected).province) === "free_two_pairs_shoes" && <small>{t.freeDeliveryTwoPairsShoes}</small>}
                  </dt><dd className={shippingFee === 0 ? "telegram-checkout__savings" : undefined}>{shippingFee === null ? t.shippingAddressFlow.selectAction : shippingFee === 0 ? t.telegramCheckoutFreeShipping : `$${shippingFee.toFixed(2)}`}</dd></div>
                  <div className="telegram-checkout__total"><dt>{t.total}</dt><dd>{shippingFee === null ? t.calculatedAtCheckout : `$${grandTotal.toFixed(2)}`}</dd></div>
                </dl>
              </section>
              <section className="telegram-checkout__payment"><fieldset><legend><i className="bi bi-credit-card" aria-hidden="true" />{t.paymentMethod}</legend><div className="telegram-checkout__payment-options">{["ABA", "ACLEDA", "KHQR"].map(method => <label key={method} className={`telegram-checkout__method${paymentMethod === method ? " is-selected" : ""}`}>
                <input type="radio" aria-label={method} name="payment-method" value={method} checked={paymentMethod === method} onChange={() => updateChoices({ paymentMethod: method })} /><PaymentLogo method={method} /><span>{method}</span>
              </label>)}</div></fieldset>
              <p className="telegram-checkout__help">{t.checkoutPrivacyNote}</p>
              <button className="telegram-checkout__place-order" type="button" onClick={placeOrder} disabled={!ready || submission.status === "pending"}><i className="bi bi-bag-check" aria-hidden="true" />{submission.status === "pending" ? t.placingOrder : t.placeOrder}</button>
              </section>
            </fieldset>}
    </div>
  </main>;
}
