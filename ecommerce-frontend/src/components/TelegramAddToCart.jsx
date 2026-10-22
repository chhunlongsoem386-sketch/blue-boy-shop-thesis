import { useTelegramProductNavigation } from "../context/telegramProductNavigation";
import { trackTelegramMutation } from "../utils/telegramSession";
import { safeLocalStorageGet } from "../utils/safeStorage.js";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { getTelegramSessionUser, invalidateTelegramSessionIfCurrent, verifyTelegramSession } from "../utils/telegramSession";

import { useTelegramLanguage } from "../context/useTelegramLanguage";
import { playAddToCart, playError } from "../utils/sounds";

export default function TelegramAddToCart({ product, selectedVariant, stock }) {
  const { t } = useTelegramLanguage();
  const productNavigation = useTelegramProductNavigation();
  const [verified, setVerified] = useState(false);
  const [checking, setChecking] = useState(true);
  const [pending, setPending] = useState(false);
  const [outcome, setOutcome] = useState(null);
  const busy = useRef(false);
  const mounted = useRef(false);
  const [api] = useState(() => axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 }));
  useEffect(() => {
    let active = true;
    mounted.current = true;
    const session = { token: safeLocalStorageGet("token"), launch: window.Telegram?.WebApp?.initData };
    const sameSession = () => safeLocalStorageGet("token") === session.token && window.Telegram?.WebApp?.initData === session.launch;
    const changed = () => {
      if (sameSession() && getTelegramSessionUser()?.role === "customer") return;
      active = false;
      setVerified(false);
      setOutcome(null);
      setChecking(false);
    };
    window.addEventListener("userChanged", changed);
    window.addEventListener("storage", changed);
    verifyTelegramSession(api).then(() => { if (active) setVerified(sameSession()); })
      .catch(() => { if (active) setVerified(false); })
      .finally(() => { if (active) setChecking(false); });
    return () => {
      active = false; mounted.current = false;
      window.removeEventListener("userChanged", changed);
      window.removeEventListener("storage", changed);
    };
  }, [api]);
  const hasVariants = (product.variants || []).length > 0;
  const available = stock > 0 && (!hasVariants || Boolean(selectedVariant?.id));
  const add = async () => {
    if (busy.current || !verified || !available) return;
    busy.current = true;
    setPending(true);
    setOutcome(null);
    let token, launch;
    try {
      // Recheck both proofs on each mutation, including token/account switches.
      token = await verifyTelegramSession(api);
      launch = window.Telegram?.WebApp?.initData;
    } catch {
      if (mounted.current) { setVerified(false); setPending(false); }
      busy.current = false;
      return;
    }
    try {
      if (!mounted.current) return;
      await trackTelegramMutation(() => api.post("/cart/add", {
        product_id: product.id,
        product_variant_id: selectedVariant?.id || null,
        quantity: 1,
        options: { color: selectedVariant?.color || "", size: selectedVariant?.size || "" },
      }, { headers: { Authorization: `Bearer ${token}` } }));
      if (mounted.current && safeLocalStorageGet("token") === token && window.Telegram?.WebApp?.initData === launch) {
        playAddToCart();
        setOutcome("success");
      }
    } catch (error) {
      if (error.response?.status === 401) invalidateTelegramSessionIfCurrent(token);
      if (!mounted.current) return;
      if (safeLocalStorageGet("token") !== token || window.Telegram?.WebApp?.initData !== launch) {
        setVerified(false); return;
      }
      if (error.response?.status === 401) {
        setVerified(false);
      } else {
        playError();
        const serverMessage = error.response?.data?.message;
        const stockMessages = { "Not enough stock": "notEnoughStock", "Cannot add more than available stock": "cannotAddMoreThanAvailableStock" };
        const variantMessages = ["Please select a product variant", "Selected variant is not available", "Selected variant does not belong to this product"];
        setOutcome(Object.hasOwn(stockMessages, serverMessage) ? stockMessages[serverMessage]
          : variantMessages.includes(serverMessage) ? "selectVariant" : "errorAddingToCart");
      }
    } finally {
      busy.current = false;
      if (mounted.current) setPending(false);
    }
  };
  return <section className="telegram-product__cart" aria-label={t.addToCart}>
    {checking ? <p role="status">{t.checkingCustomerSession}</p> : !verified ? <>
      <p role="status">{t.bbsSignInAgain}</p><Link to="/telegram-app" state={{ telegramConnectExisting: true }} onClick={() => productNavigation.continueProduct(product.id)}>{t.returnToBbsSignIn}</Link>
    </> : <button type="button" onClick={add} disabled={pending || !available}><i className="bi bi-bag-plus" aria-hidden="true" />{pending ? t.addingToCart : t.addToCart}</button>}
    {outcome && <p className={outcome === "success" ? "telegram-product__cart-success" : undefined} role="status">{outcome === "success" ? <><i className="bi bi-check-circle" aria-hidden="true" />{t.addedToCart}</> : t[outcome]}</p>}
    {verified && outcome === "success" && <Link className="telegram-product__view-cart" to="/telegram-app/cart"><i className="bi bi-bag" aria-hidden="true" />{t.viewCart}<i className="bi bi-arrow-right" aria-hidden="true" /></Link>}
  </section>;
}
