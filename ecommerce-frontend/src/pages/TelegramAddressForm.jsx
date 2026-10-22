import { trackTelegramMutation } from "../utils/telegramSession";
import { useTelegramTheme } from "../context/telegramTheme";
import { subscribeTelegramEvent, readyTelegram } from "../utils/telegramBridge";
import { safeLocalStorageGet } from "../utils/safeStorage.js";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { useTelegramLanguage } from "../context/useTelegramLanguage";
import CheckoutLocationPicker from "../components/CheckoutLocationPicker";
import { addressOptions, emptyAddress, locationFields } from "../utils/customerAddresses";
import { nationalAddressPhone } from "../utils/checkoutAddresses";
import { getTelegramSessionUser, invalidateTelegramSessionIfCurrent, verifyTelegramSession } from "../utils/telegramSession";
import { isUsableTelegramCheckoutAddress, readTelegramCheckoutDraft, saveTelegramCheckoutDraft, telegramCheckoutAddressId } from "../utils/telegramCheckoutDraft";
import "./telegram-mini-app.css";
import "./checkout-address.css";
import "./telegram-address-create.css";

const addressErrorCodes = ["invalid", "hierarchy", "limit", "limited"];
const fieldNames = Object.keys(emptyAddress());
const sameSession = session => session?.token === safeLocalStorageGet("token")
  && session?.launch === window.Telegram?.WebApp?.initData
  && (!session?.customerId || session.customerId === telegramCheckoutAddressId(getTelegramSessionUser()?.id));
const invalidSession = (error, session) => !sameSession(session) || !session.token || !session.launch
  || !window.Telegram?.WebApp?.platform || window.Telegram.WebApp.platform === "unknown"
  || [401, 403, 422].includes(error.response?.status);
const createApi = () => axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
const shippingAddressPath = "/telegram-app/checkout/shipping-address";
const addressIds = addresses => {
  if (!Array.isArray(addresses)) return null;
  const ids = addresses.map(address => telegramCheckoutAddressId(address?.id));
  const unique = new Set(ids);
  return ids.includes(null) || unique.size !== ids.length ? null : unique;
};

export default function TelegramAddressForm({ mode = "create", editId }) {
  const { lang, t } = useTelegramLanguage();
  const failureText = { invalid: t.savedAddresses.invalid, hierarchy: t.savedAddresses.hierarchy,
    limit: t.savedAddresses.limit, limited: t.savedAddresses.limited,
    defaultUnconfirmed: t.addressDefaultUnconfirmed, defaultCheckFailed: t.addressDefaultCheckFailed,
    defaultFailed: t.addressDefaultFailed, saveFailed: t.savedAddresses.failed };
  const editing = mode === "edit";
  const targetId = editing && typeof editId === "string" && /^[1-9][0-9]*$/.test(editId) ? telegramCheckoutAddressId(editId) : null;
  const navigate = useNavigate();
  const [webApp] = useState(() => window.Telegram?.WebApp);
  const { theme } = useTelegramTheme();
  const [result, setResult] = useState({ status: "loading" });
  const [form, setForm] = useState(emptyAddress);
  const [portalContainer, setPortalContainer] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");
  const [invalid, setInvalid] = useState([]);
  const [makeDefault, setMakeDefault] = useState(false);
  const [alreadyDefault, setAlreadyDefault] = useState(false);
  const [defaultPhase, setDefaultPhase] = useState("idle");
  // Once confirmed, address saving is complete. Default recovery must never save it again.
  const savedAddress = useRef(null);
  const mounted = useRef(false);
  const flight = useRef(false);
  const reviewOnly = useRef(false);
  const savedSession = useRef(null);

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { if (webApp) readyTelegram(webApp); }, [webApp]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const session = { token: safeLocalStorageGet("token"), launch: window.Telegram?.WebApp?.initData };
    const reviewing = reviewOnly.current;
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
      if (editing && targetId === null) { setResult({ status: "unavailable" }); return; }
      try {
        const api = createApi();
        const token = await verifyTelegramSession(api);
        if (!active) return;
        if (!sameSession(session) || token !== session.token || (reviewing && !sameSession(savedSession.current))) {
          setResult({ status: "signin" }); return;
        }
        session.customerId = telegramCheckoutAddressId(getTelegramSessionUser()?.id);
        if (!session.customerId) { setResult({ status: "signin" }); return; }
        readTelegramCheckoutDraft();
        const { data } = await api.get("/me/addresses", { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
        if (!active) return;
        if (!sameSession(session)) { checkSession(); return; }
        if (!Array.isArray(data?.addresses)) throw new Error("Invalid address response");
        if (reviewing) {
          // The earlier POST may have committed. Let the customer choose from a fresh list.
          navigate(shippingAddressPath, { replace: true });
        } else if (editing) {
          const matches = data.addresses.filter(address => telegramCheckoutAddressId(address?.id) === targetId);
          if (matches.length !== 1) { setResult({ status: "unavailable" }); return; }
          const address = matches[0];
          const fields = Object.fromEntries(fieldNames.map(key => [key, typeof address[key] === "string" ? address[key] : ""]));
          fields.phone = nationalAddressPhone(fields.phone);
          setForm(fields);
          setAlreadyDefault(address.is_default === true);
          setMakeDefault(address.is_default === true);
          setResult({ status: "ready", session });
        } else setResult({ status: data.addresses.length >= 10 ? "limit" : "ready", session, addressIds: addressIds(data.addresses) });
      } catch (error) {
        if (error.response?.status === 401) invalidateTelegramSessionIfCurrent(session.token);
        if (active) setResult({ status: invalidSession(error, session) ? "signin" : editing && error.response?.status === 404 ? "unavailable" : reviewing ? "review" : "error" });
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
  }, [attempt, webApp, navigate, editing, targetId]);

  const current = session => {
    if (!mounted.current) return false;
    if (!sameSession(session)) { setResult({ status: "signin" }); return false; }
    return true;
  };
  const finish = saved => {
    if (!current(saved.session)) return;
    const draft = readTelegramCheckoutDraft();
    if (!draft) { setResult({ status: "signin" }); return; }
    if (editing) {
      navigate(draft.selectedAddressId === saved.id ? "/telegram-app/checkout" : shippingAddressPath, { replace: true });
    } else if (isUsableTelegramCheckoutAddress(saved.address)) {
      saveTelegramCheckoutDraft({ selectedAddressId: saved.id });
      navigate("/telegram-app/checkout", { replace: true });
    } else navigate(shippingAddressPath, { replace: true });
  };
  const defaultAccessError = (error, saved) => {
    if (error.response?.status === 401) invalidateTelegramSessionIfCurrent(saved.session.token);
    if (!current(saved.session)) return true;
    if (error.response?.status === 401) { setResult({ status: "signin" }); return true; }
    if ([403, 404].includes(error.response?.status)) { setResult({ status: "unavailable" }); return true; }
    return false;
  };
  const stageConfig = async (api, saved) => {
    if (!current(saved.session)) return null;
    const token = await verifyTelegramSession(api);
    if (!current(saved.session)) return null;
    if (token !== saved.session.token) { setResult({ status: "signin" }); return null; }
    return { headers: { Authorization: `Bearer ${token}` } };
  };
  const confirmedDefaultAddress = (data, id) => {
    if (!addressIds(data?.addresses)) throw new Error("Invalid address response");
    return data.addresses.find(address => telegramCheckoutAddressId(address.id) === id);
  };
  const checkDefault = async (api, saved) => {
    setDefaultPhase("checking"); setFailure("");
    try {
      const config = await stageConfig(api, saved);
      if (!config) return;
      const { data } = await api.get("/me/addresses", config);
      if (!current(saved.session)) return;
      const address = confirmedDefaultAddress(data, saved.id);
      if (!address) { setResult({ status: "unavailable" }); return; }
      if (address.is_default === true) { finish({ ...saved, address }); return; }
      if (address.is_default !== false) throw new Error("Unconfirmed default status");
      setDefaultPhase("retry");
      setFailure("defaultUnconfirmed");
    } catch (error) {
      if (defaultAccessError(error, saved)) return;
      setDefaultPhase("check-retry");
      setFailure(error.response?.status === 429 ? "limited" : "defaultCheckFailed");
    }
  };
  const setDefault = async saved => {
    const api = createApi();
    setDefaultPhase("setting"); setFailure("");
    try {
      const config = await stageConfig(api, saved);
      if (!config) return;
      const response = await trackTelegramMutation(() => api.post(`/me/addresses/${saved.id}/default`, {}, config));
      if (!current(saved.session)) return;
      const address = confirmedDefaultAddress(response.data, saved.id);
      if (response.status !== 200 || address?.is_default !== true) throw new Error("Unconfirmed default update");
      finish({ ...saved, address });
    } catch (error) {
      if (defaultAccessError(error, saved)) return;
      const status = error.response?.status;
      if (status >= 400 && status < 500 && status !== 408) {
        setDefaultPhase("retry");
        setFailure(status === 429 ? "limited" : "defaultFailed");
      } else await checkDefault(api, saved);
    }
  };
  const retryDefault = async () => {
    const saved = savedAddress.current;
    if (flight.current || !saved || !current(saved.session)) return;
    flight.current = true; setSaving(true);
    try {
      if (defaultPhase === "check-retry") await checkDefault(createApi(), saved);
      else if (defaultPhase === "retry") await setDefault(saved);
    } finally {
      flight.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const submit = async event => {
    event.preventDefault();
    if (flight.current || savedAddress.current || result.status !== "ready") return;
    const session = result.session;
    if (!sameSession(session)) { setResult({ status: "signin" }); return; }
    const payload = Object.fromEntries(fieldNames.map(key => [key, String(form[key] || "").trim()]));
    // Keep the required API label internal; edits retain the original stored value.
    payload.label = editing ? form.label : "Home";
    payload.phone = `+855${nationalAddressPhone(form.phone)}`;
    const fields = ["label", "recipient_name"].filter(key => !payload[key]);
    if (!/^\+855[1-9][0-9]{7,8}$/.test(payload.phone)) fields.push("phone");
    for (const [field, max] of [["label", 80], ["recipient_name", 255], ["telegram_facebook", 50], ["address_detail", 2000]]) {
      if (payload[field].length > max) fields.push(field);
    }
    const locationValid = addressOptions(payload).every((options, index) => options.some(option => option.code === payload[locationFields[index]]));
    if (!locationValid) fields.push(...locationFields);
    if (fields.length) { setInvalid(fields); setFailure(locationValid ? "invalid" : "hierarchy"); return; }
    flight.current = true;
    setSaving(true); setFailure(""); setInvalid([]);
    let posted = false;
    try {
      const api = createApi();
      const token = await verifyTelegramSession(api);
      if (!mounted.current) return;
      if (!sameSession(session) || token !== session.token) { setResult({ status: "signin" }); return; }
      posted = true;
      const config = { headers: { Authorization: `Bearer ${token}` } };
      const response = editing ? await trackTelegramMutation(() => api.patch(`/me/addresses/${targetId}`, payload, config))
        : await trackTelegramMutation(() => api.post("/me/addresses", payload, config));
      if (!mounted.current) return;
      if (!sameSession(session)) { setResult({ status: "signin" }); return; }
      let saved;
      if (editing) {
        if (response.status !== 200 || !Array.isArray(response.data?.addresses)) throw new Error("Unconfirmed address update");
        saved = response.data.addresses.find(address => telegramCheckoutAddressId(address?.id) === targetId);
        if (!saved) {
          setResult({ status: "unavailable" }); return;
        }
      } else {
        if (response.status !== 201) throw new Error("Unconfirmed address creation");
        const addresses = response.data?.addresses;
        const returnedIds = addressIds(addresses);
        const newAddresses = result.addressIds && returnedIds
          ? addresses.filter(address => !result.addressIds.has(telegramCheckoutAddressId(address.id))) : [];
        if (newAddresses.length !== 1 || !isUsableTelegramCheckoutAddress(newAddresses[0])) {
          navigate(shippingAddressPath, { replace: true }); return;
        }
        saved = newAddresses[0];
      }
      const confirmed = { id: telegramCheckoutAddressId(saved.id), address: saved, session };
      savedAddress.current = confirmed;
      if (makeDefault && saved.is_default !== true) await setDefault(confirmed);
      else finish(confirmed);
    } catch (error) {
      if (error.response?.status === 401) invalidateTelegramSessionIfCurrent(session.token);
      if (!mounted.current) return;
      const status = error.response?.status;
      if (!sameSession(session) || status === 401 || (!editing && status === 403) || (!posted && invalidSession(error, session))) {
        setResult({ status: "signin" });
      } else if (editing && posted && [403, 404].includes(status)) {
        setResult({ status: "unavailable" });
      } else if (posted && [422, 429].includes(status)) {
        const data = error.response?.data;
        setFailure(editing && status === 429 ? "limited" : addressErrorCodes.includes(data?.code) && !(editing && data.code === "limit") ? data.code : "invalid");
        setInvalid(Array.isArray(data?.fields) ? data.fields.filter(field => fieldNames.includes(field)) : []);
        if (!editing && data?.code === "limit") setResult({ status: "limit" });
      } else if (editing) {
        setFailure("saveFailed");
      } else if (posted) {
        reviewOnly.current = true;
        savedSession.current = session;
        setResult({ status: "review" });
      } else setResult({ status: "error" });
    } finally {
      flight.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const retry = () => { setResult({ status: "loading" }); setAttempt(value => value + 1); };
  const status = result.session && !sameSession(result.session) ? "signin" : result.status;
  const field = (name, label, maxLength, required = false, autoComplete = "off") => <div>
    <label htmlFor={`telegram-address-${name}`}>{label}</label>
    <input id={`telegram-address-${name}`} required={required} maxLength={maxLength} autoComplete={autoComplete}
      value={form[name]} onChange={event => setForm(current => ({ ...current, [name]: event.target.value }))}
      aria-invalid={invalid.includes(name) || undefined} aria-describedby={invalid.includes(name) ? "saved-address-error" : undefined} />
  </div>;
  return <main ref={setPortalContainer} className="telegram-mini-app telegram-address-create" data-telegram-theme={webApp?.platform && webApp.platform !== "unknown" ? theme : undefined}>
    <div className="telegram-address-create__content">
      <Link className="telegram-address-create__back" to={shippingAddressPath}><i className="bi bi-arrow-left" aria-hidden="true" />{t.backToShippingAddress}</Link><h1>{editing ? t.shippingAddressFlow.edit : t.addressPolish.create}</h1>
      {status === "loading" ? <p role="status">{t.loadingAddressForm}</p>
        : status === "signin" ? <><p role="status">{t.bbsSignInAgain}</p><Link to="/telegram-app">{t.returnToMiniApp}</Link></>
          : status === "unavailable" ? <p role="alert">{t.shippingAddressFlow.notFound}</p>
          : status === "limit" ? <p role="alert">{t.savedAddresses.limit}</p>
            : ["error", "review"].includes(status) ? <div role="alert">
              <p>{status === "review" ? t.addressCreationUncertain : t.addressFormLoadFailed}</p>
              <button type="button" onClick={retry}>{t.retry}</button>
            </div> : <form onSubmit={submit} aria-label={t.shippingAddress} aria-busy={saving}>
              <div className="telegram-address-create__section"><fieldset disabled={saving || Boolean(savedAddress.current)}>
                <legend><i className="bi bi-geo-alt" aria-hidden="true" />{t.addressInformation}</legend>
                <CheckoutLocationPicker value={form} onChange={setForm} t={t} lang={lang}
                  disabled={saving || Boolean(savedAddress.current)} invalid={locationFields.some(key => invalid.includes(key))}
                  errorId="saved-address-error" portalContainer={portalContainer} />
                <div><label htmlFor="telegram-address-detail">{t.addressDetail}</label>
                  <textarea id="telegram-address-detail" maxLength={2000} rows={2} value={form.address_detail}
                    onChange={event => setForm(current => ({ ...current, address_detail: event.target.value }))}
                    aria-invalid={invalid.includes("address_detail") || undefined} aria-describedby={invalid.includes("address_detail") ? "saved-address-error" : undefined} />
                </div>
              </fieldset></div>
              <div className="telegram-address-create__section"><fieldset disabled={saving || Boolean(savedAddress.current)}>
                <legend><i className="bi bi-person" aria-hidden="true" />{t.shippingAddressFlow.recipientInformation}</legend>
                {field("recipient_name", t.savedAddresses.recipient_name, 255, true, "name")}
                <div><label htmlFor="telegram-address-phone">{t.phone}</label>
                  <div className="telegram-address-create__phone"><span aria-hidden="true">+855</span>
                    <input id="telegram-address-phone" type="tel" inputMode="numeric" autoComplete="tel-national" required pattern="[1-9][0-9]{7,8}"
                      value={form.phone} onChange={event => setForm(current => ({ ...current, phone: nationalAddressPhone(event.target.value) }))}
                      aria-invalid={invalid.includes("phone") || undefined} aria-describedby={`telegram-address-phone-hint${invalid.includes("phone") ? " saved-address-error" : ""}`} />
                  </div><small id="telegram-address-phone-hint">{t.shippingAddressFlow.phoneHint}</small>
                </div>
                {field("telegram_facebook", t.savedAddresses.telegram_facebook, 50)}
                <label className="telegram-address-create__default">
                  <input type="checkbox" checked={makeDefault} disabled={alreadyDefault}
                    onChange={event => setMakeDefault(event.target.checked)} />
                  <span>{t.savedAddresses.setDefault}</span>
                </label>
              </fieldset></div>
              {failure && <p id="saved-address-error" role="alert">{failureText[failure]}</p>}
              {savedAddress.current ? <>
                {["setting", "checking"].includes(defaultPhase) && <p role="status">{defaultPhase === "setting" ? t.settingDefault : t.checkingDefault}</p>}
                {["retry", "check-retry"].includes(defaultPhase) && <button className="telegram-address-create__save" type="button" disabled={saving} onClick={retryDefault}>
                  {defaultPhase === "retry" ? t.retrySetDefault : t.retryDefaultCheck}
                </button>}
              </> : <button className="telegram-address-create__save" type="submit" disabled={saving}><i className="bi bi-check2" aria-hidden="true" />{saving ? t.saving : editing ? t.addressPolish.saveChanges : t.savedAddresses.save}</button>}
            </form>}
    </div>
  </main>;
}
