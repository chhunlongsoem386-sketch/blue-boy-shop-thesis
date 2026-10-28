import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTelegramLanguage } from "../context/useTelegramLanguage";
import useTelegramCartSummary from "../hooks/useTelegramCartSummary";
import { getTelegramSessionUser } from "../utils/telegramSession";
import TelegramLanguageSelector from "./TelegramLanguageSelector";
import TelegramLogoutButton from "./TelegramLogoutButton";
import UserAvatar from "./UserAvatar";
import CustomerCartReminder from "./CustomerCartReminder";
import "./telegram-mini-app-header.css";

export default function TelegramMiniAppHeader({ theme = "light", connected = false }) {
  const { t } = useTelegramLanguage();
  const location = useLocation();
  const [, refreshUser] = useState(0);
  const [accountOpen, setAccountOpen] = useState(false);
  const cartSummary = useTelegramCartSummary();
  const cartCount = cartSummary?.count ?? null;
  const showCartReminder = cartCount > 0 && (location.pathname === "/telegram-app/shop"
    || /^\/telegram-app\/product\/[^/]+\/?$/.test(location.pathname));
  const accountRef = useRef(null);
  const accountTrigger = useRef(null);
  const accountPanelId = useId();
  const customer = getTelegramSessionUser()?.role === "customer" ? getTelegramSessionUser() : null;
  const customerName = typeof customer?.name === "string" ? customer.name.trim() : "";

  useEffect(() => {
    const changed = () => { refreshUser(value => value + 1); };
    window.addEventListener("userChanged", changed);
    window.addEventListener("telegramSessionVerified", changed);
    window.addEventListener("storage", changed);
    return () => {
      window.removeEventListener("userChanged", changed);
      window.removeEventListener("telegramSessionVerified", changed);
      window.removeEventListener("storage", changed);
    };
  }, []);

  useEffect(() => {
    if (!accountOpen) return;
    const outside = event => { if (!accountRef.current?.contains(event.target)) setAccountOpen(false); };
    const escape = event => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      setAccountOpen(false);
      accountTrigger.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [accountOpen]);

  return <>
  <header className="telegram-mini-app-header" data-telegram-theme={connected ? theme : undefined}>
    <Link className="telegram-mini-app-header__brand" to="/telegram-app/shop" aria-label={t.blueBoyShop}>
      <span className="telegram-mini-app-header__mark" aria-hidden="true"><i className="bi bi-shop" /></span>
      <span className="telegram-mini-app-header__brand-name">{t.telegramMiniAppBrand}</span>
    </Link>
    <div className="telegram-mini-app-header__controls">
      <TelegramLanguageSelector shared />
      <nav className="telegram-mini-app-header__navigation" aria-label={t.miniAppNavigation}>
        <Link to="/telegram-app/cart" aria-label={cartCount > 0 ? `${t.cart}, ${t.quantity}: ${cartCount}` : t.cart}>
          <i className="bi bi-bag" aria-hidden="true" />
          <span className="telegram-mini-app-header__control-label">{t.cart}</span>
          {cartCount > 0 && <span className="telegram-mini-app-header__cart-count" aria-hidden="true">{cartCount > 99 ? "99+" : cartCount}</span>}
        </Link>
        <div ref={accountRef} className="telegram-mini-app-header__account" onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget) && !event.relatedTarget?.closest?.(".telegram-logout-dialog")) setAccountOpen(false);
        }}>
          <button ref={accountTrigger} className={customer ? "telegram-mini-app-header__account-trigger" : undefined} type="button" aria-expanded={accountOpen} aria-controls={accountPanelId}
            aria-label={customerName || t.account} title={customerName || t.account} onClick={() => setAccountOpen(open => !open)}>
            {customer
              ? <><UserAvatar user={customer} className="telegram-mini-app-header__customer-avatar" /><span className="telegram-mini-app-header__customer-name" title={customerName || undefined}>{customerName || t.account}</span></>
              : <><i className="bi bi-person-circle" aria-hidden="true" /><span className="telegram-mini-app-header__control-label">{t.account}</span></>}
          </button>
          <div id={accountPanelId} className="telegram-mini-app-header__account-panel" hidden={!accountOpen}>
            {customer ? <>
              <div className="telegram-mini-app-header__identity"><i className="bi bi-person-circle" aria-hidden="true" /><span><strong title={customer.name}>{customer.name}</strong><small title={customer.email}>{customer.email}</small></span></div>
              <Link className="telegram-mini-app-header__connected-status" to="/telegram-app/profile" onClick={() => setAccountOpen(false)}><i className="bi bi-telegram" aria-hidden="true" /><span>{t.telegramConnectedMenuStatus}</span><i className="bi bi-check-circle-fill" aria-hidden="true" /></Link>
              <Link to="/telegram-app/orders" onClick={() => setAccountOpen(false)}><i className="bi bi-bag-check" aria-hidden="true" /><span>{t.myOrders}</span><i className="bi bi-chevron-right" aria-hidden="true" /></Link>
              <Link to="/telegram-app/profile" state={{ from: location.pathname }} onClick={() => setAccountOpen(false)}><i className="bi bi-gear" aria-hidden="true" /><span>{t.telegramAccountsTitle}</span><i className="bi bi-chevron-right" aria-hidden="true" /></Link>
            </> : <Link to="/telegram-app" onClick={() => setAccountOpen(false)}><i className="bi bi-box-arrow-in-right" aria-hidden="true" /><span>{t.telegramContinueToBbs}</span><i className="bi bi-chevron-right" aria-hidden="true" /></Link>}
            {customer && <div className="telegram-mini-app-header__separator" aria-hidden="true" />}
            <TelegramLogoutButton className="telegram-mini-app-header__logout" label={<><i className="bi bi-box-arrow-right" aria-hidden="true" /><span>{t.telegramSignOut}</span></>}
              returnFocusRef={accountTrigger} />
          </div>
        </div>
      </nav>
    </div>
  </header>
  {showCartReminder && <CustomerCartReminder
    className="telegram-cart-reminder"
    count={cartSummary.count}
    total={cartSummary.total}
    cartLabel={t.cart}
    totalLabel={t.total}
    viewCartLabel={t.viewCart}
    to="/telegram-app/cart"
  />}
  </>;
}
