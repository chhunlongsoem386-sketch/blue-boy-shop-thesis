import { trackTelegramMutation } from "../utils/telegramSession";
import { useTelegramTheme } from "../context/telegramTheme";
import { subscribeTelegramEvent, readyTelegram } from "../utils/telegramBridge";
import { safeLocalStorageGet } from "../utils/safeStorage.js";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { resolveBackendMediaUrl } from "../utils/mediaUrl";
import { useTelegramLanguage } from "../context/useTelegramLanguage";
import { invalidateTelegramSessionIfCurrent, verifyTelegramSession } from "../utils/telegramSession";
import { playError, playSuccess } from "../utils/sounds";
import "./telegram-mini-app.css";
import "./telegram-shop.css";
import "./telegram-cart.css";

const priceFor = (item) => Number(item.variant?.selling_price ?? item.product?.selling_price ?? 0);
const sameSession = session => session?.token === safeLocalStorageGet("token")
  && session?.launch === window.Telegram?.WebApp?.initData;

function CartLine({ item, session, onUpdated, onRemoved, onExpired }) {
  const { t } = useTelegramLanguage();
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const busy = useRef(false);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const mutate = async (action, quantity) => {
    if (busy.current || (action === "update" && quantity < 1)) return;
    busy.current = true;
    setPending(action);
    setError("");
    const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
    let token;
    try {
      token = await verifyTelegramSession(api);
      if (token !== session.token || window.Telegram?.WebApp?.initData !== session.launch) throw new Error("Session changed");
    } catch {
      if (mounted.current) onExpired();
      busy.current = false;
      return;
    }
    try {
      if (!mounted.current) return;
      const config = { headers: { Authorization: `Bearer ${token}` } };
      const response = action === "remove" ? await trackTelegramMutation(() => api.delete(`/cart/${item.id}`, config))
        : await trackTelegramMutation(() => api.put(`/cart/${item.id}`, { quantity }, config));
      if (!mounted.current) return;
      if (safeLocalStorageGet("token") !== token || window.Telegram?.WebApp?.initData !== session.launch) {
        onExpired(); return;
      }
      if (action === "remove") { playSuccess(); onRemoved(item.id); }
      else {
        const updated = response.data?.item;
        if (!updated || String(updated.id) !== String(item.id) || !Number.isInteger(Number(updated.quantity)) || Number(updated.quantity) < 1) throw new Error("Invalid cart response");
        onUpdated(updated);
      }
    } catch (failure) {
      if (failure.response?.status === 401) invalidateTelegramSessionIfCurrent(token);
      if (!mounted.current) return;
      if (failure.response?.status === 401 || !sameSession(session)) onExpired();
      else {
        playError();
        const message = failure.response?.data?.message;
        const allowed = { "Not enough stock": "notEnoughStock", "Cannot add more than available stock": "cannotAddMoreThanAvailableStock", "Selected variant is not available": "selectVariant", "Please select a product variant": "selectVariant" };
        setError(Object.hasOwn(allowed, message) ? allowed[message] : action === "remove" ? "cartRemoveFailed" : "cartQuantityFailed");
      }
    } finally {
      busy.current = false;
      if (mounted.current) setPending("");
    }
  };
  const [failedImage, setFailedImage] = useState(null);
  const product = item.product;
  const image = resolveBackendMediaUrl(product?.image_url);
  const name = product?.name || t.unknownProduct;
  return <article className="telegram-cart__item">
    <div className="telegram-cart__media">
      {image && failedImage !== image ? <img src={image} alt={name} onError={() => setFailedImage(image)} />
        : <div className="telegram-cart__placeholder" role="img" aria-label={t.noProductImage}>{name.charAt(0)}</div>}
    </div>
    <div className="telegram-cart__info">
      <h2 title={name}>{name}</h2>
      <dl className="telegram-cart__variants">
        <div><dt>{t.color}</dt><dd>{item.variant?.color || item.selected_color || "—"}</dd></div>
        <div><dt>{t.size}</dt><dd>{item.variant?.size || item.selected_size || "—"}</dd></div>
      </dl>
      <dl className="telegram-cart__unit-price"><dt>{t.unitPrice}</dt><dd>${priceFor(item).toFixed(2)}</dd></dl>
    </div>
    <div className="telegram-cart__item-footer">
      <div className="telegram-cart__quantity-block"><span>{t.quantity}</span><div className="telegram-cart__quantity" role="group" aria-label={`${t.quantity}: ${name}`}>
        <button type="button" aria-label={`${t.decreaseQuantity}: ${name}`} disabled={Boolean(pending) || Number(item.quantity) <= 1} onClick={() => mutate("update", Number(item.quantity) - 1)}><i className="bi bi-dash" aria-hidden="true" /></button>
        <span>{item.quantity}</span>
        <button type="button" aria-label={`${t.increaseQuantity}: ${name}`} disabled={Boolean(pending)} onClick={() => mutate("update", Number(item.quantity) + 1)}><i className="bi bi-plus" aria-hidden="true" /></button>
      </div></div>
      <dl className="telegram-cart__line-total"><dt>{t.lineTotal}</dt><dd>${(priceFor(item) * Number(item.quantity || 0)).toFixed(2)}</dd></dl>
    </div>
    <button className="telegram-cart__remove" type="button" aria-label={`${t.remove} ${name}`} disabled={Boolean(pending)} onClick={() => mutate("remove")}><i className="bi bi-trash" aria-hidden="true" />{t.remove}</button>
    {pending && <p className="telegram-cart__feedback" role="status">{pending === "remove" ? t.removing : t.updating}</p>}
    {error && <p className="telegram-cart__feedback" role="alert">{t[error]}</p>}
  </article>;
}

export default function TelegramCart() {
  const { t } = useTelegramLanguage();
  const [webApp] = useState(() => window.Telegram?.WebApp);
  const { theme } = useTelegramTheme();
  const [result, setResult] = useState({ status: "loading", items: [] });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { if (webApp) readyTelegram(webApp); }, [webApp]);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
    const session = { token: safeLocalStorageGet("token"), launch: window.Telegram?.WebApp?.initData };
    const changed = () => {
      if (!active || sameSession(session)) return;
      active = false;
      controller.abort();
      setResult({ status: "signin", items: [] });
    };
    window.addEventListener("userChanged", changed);
    window.addEventListener("storage", changed);
    window.addEventListener("focus", changed);
    document.addEventListener("visibilitychange", changed);
    const stopActivation = subscribeTelegramEvent(webApp, "activated", changed);
    const load = async () => {
      let token;
      try { token = await verifyTelegramSession(api); }
      catch { if (active) setResult({ status: "signin", items: [] }); return; }
      if (!active) return;
      if (token !== session.token || !sameSession(session)) { changed(); return; }
      try {
        const { data } = await api.get("/cart", { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
        if (!active) return;
        if (!sameSession(session)) {
          setResult({ status: "signin", items: [] }); return;
        }
        if (!Array.isArray(data)) throw new Error("Invalid cart response");
        setResult({ status: "ready", items: data, session });
      } catch (error) {
        if (error.response?.status === 401) invalidateTelegramSessionIfCurrent(token);
        if (active) setResult({ status: error.response?.status === 401 || !sameSession(session) ? "signin" : "error", items: [] });
      }
    };
    load();
    return () => {
      active = false; controller.abort();
      window.removeEventListener("userChanged", changed);
      window.removeEventListener("storage", changed);
      window.removeEventListener("focus", changed);
      document.removeEventListener("visibilitychange", changed);
      stopActivation();
    };
  }, [attempt, webApp]);
  const subtotal = result.items.reduce((sum, item) => sum + priceFor(item) * Number(item.quantity || 0), 0);
  const status = result.session && !sameSession(result.session) ? "signin" : result.status;
  return <main className="telegram-mini-app telegram-shop telegram-cart" data-telegram-theme={webApp?.platform && webApp.platform !== "unknown" ? theme : undefined}>
    <div className="telegram-shop__content">
      <Link className="telegram-cart__back" to="/telegram-app/shop"><i className="bi bi-arrow-left" aria-hidden="true" />{t.backToShop}</Link>
      <h1>{t.cart}</h1>
      {status === "loading" ? <p role="status">{t.loadingCart}</p>
        : status === "signin" ? <><p role="status">{t.bbsSignInAgain}</p><Link to="/telegram-app">{t.returnToMiniApp}</Link></>
          : status === "error" ? <div role="alert"><p>{t.cartLoadFailed}</p><button type="button" onClick={() => { setResult({ status: "loading", items: [] }); setAttempt((value) => value + 1); }}>{t.retry}</button></div>
            : result.items.length === 0 ? <section className="telegram-cart__empty"><i className="bi bi-bag" aria-hidden="true" /><h2>{t.cartEmpty}</h2><p>{t.browseProducts}</p><Link className="telegram-cart__primary" to="/telegram-app/shop">{t.browseProductsAction}<i className="bi bi-arrow-right" aria-hidden="true" /></Link></section>
              : <><div className="telegram-cart__items">{result.items.map((item) => <CartLine key={item.id} item={item} session={result.session}
                onExpired={() => setResult({ status: "signin", items: [] })}
                onUpdated={(updated) => setResult((current) => current.status !== "ready" ? current : { ...current, items: current.items.map((line) => String(line.id) === String(updated.id) ? updated : line) })}
                onRemoved={(id) => setResult((current) => current.status !== "ready" ? current : { ...current, items: current.items.filter((line) => line.id !== id) })} />)}</div><section className="telegram-cart__summary"><h2>{t.orderSummary}</h2><p className="telegram-cart__subtotal"><span>{t.subtotal}</span><strong>${subtotal.toFixed(2)}</strong></p><p className="telegram-cart__shipping-note">{t.cartUi.finalShipping}</p><Link className="telegram-cart__primary" to="/telegram-app/checkout"><i className="bi bi-bag-check" aria-hidden="true" />{t.telegramCartCheckout}</Link></section></>}
    </div>
  </main>;
}
