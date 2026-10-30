import ThemeSelector from "../ThemeSelector";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import langData from "../../lang";
import SoundToggle from "../SoundToggle";

import { logout } from "../../utils/logout";
import { toast } from "react-toastify";

function AdminTopbar({ lang, setLang, onMenuClick, sidebarCollapsed, onToggleSidebar }) {
  const t = langData[lang] || langData.EN;
  const navigate = useNavigate();
  const location = useLocation();
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const logoutStarted = useRef(false);
  const pageTitles = {
    "/dashboard": t.dashboard,
    "/admin/profile": t.myProfileText.title,
    "/staff/profile": t.myProfileText.title,
    "/admin/products": t.adminProducts,
    "/admin/products/new": t.addProduct,
    "/admin/categories": t.categories,
    "/admin/products/restore": t.restoreProducts,
    "/admin/users": t.usersStaffAccounts,
    "/admin/activity-logs": t.activityLogs,
    "/admin/inventory": t.inventory,
    "/admin/stock-history": t.stockHistory,
    "/admin/orders": t.orders,
    "/admin/invoices": t.invoices,
    "/admin/payments": t.payments,
    "/admin/customers": t.customers,
    "/admin/reports": t.reports,
  };
  const title = location.pathname.match(/^\/admin\/products\/[^/]+\/edit$/)
    ? t.editProduct
    : location.pathname.match(/^\/admin\/orders\/[^/]+\/detail$/)
    ? t.orderDetail
    : location.pathname.startsWith("/admin/orders/")
      ? t.invoice
      : pageTitles[location.pathname] || t.adminCms;

  const changeLanguage = (value) => {
    localStorage.setItem("lang", value);
    setLang(value);
  };

  const handleLogout = async () => {
    if (logoutStarted.current) return;
    logoutStarted.current = true;
    setLoggingOut(true);
    setShowLogoutConfirm(false);
    const { revoked } = await logout();
    if (!revoked) toast.warning(t.logoutLocalOnly);
    navigate("/login");
    logoutStarted.current = false;
    setLoggingOut(false);
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);

    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  useEffect(() => {
    if (!showLogoutConfirm) return undefined;

    const handleEscape = (event) => {
      if (event.key === "Escape") setShowLogoutConfirm(false);
    };

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [showLogoutConfirm]);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch (error) {
      console.error("Fullscreen toggle failed:", error);
    }
  };

  return (
    <>
      <header className="admin-topbar">
        <div className="admin-topbar-left">
          <button
            type="button"
            className="admin-icon-button admin-menu-button"
            onClick={onMenuClick}
            aria-label={t.openAdminMenu}
          >
            <i className="bi bi-grid-3x3-gap" aria-hidden="true"></i>
          </button>
          <button
            type="button"
            className="admin-sidebar-collapse"
            onClick={onToggleSidebar}
            aria-label={sidebarCollapsed ? t.expandSidebar : t.collapseSidebar}
            title={sidebarCollapsed ? t.expandSidebar : t.collapseSidebar}
          >
            <i className="bi bi-grid-3x3-gap" aria-hidden="true"></i>
          </button>
          <div>
            <span className="admin-topbar-kicker">{t.businessWorkspace}</span>
            <h1>{title}</h1>
          </div>
        </div>

        <div className="admin-topbar-actions">
          <div className="admin-theme-topbar"><ThemeSelector t={t} /></div>
          <Link className="admin-shop-link" to="/home">
            <i className="bi bi-shop" aria-hidden="true"></i>
            <span>{t.backToShop}</span>
          </Link>

          <span className="admin-language-control">
            <i className="bi bi-globe2" aria-hidden="true"></i>
            <select
              className="admin-language-select"
              value={lang}
              onChange={(event) => changeLanguage(event.target.value)}
              aria-label={t.language}
            >
              <option value="KH">KH</option>
              <option value="EN">EN</option>
              <option value="CN">CN</option>
            </select>
          </span>

          <button
            type="button"
            className="admin-fullscreen-button"
            onClick={toggleFullscreen}
            title={isFullscreen ? t.exitFullScreen : t.fullScreen}
            aria-label={isFullscreen ? t.exitFullScreen : t.fullScreen}
          >
            <i className={`bi ${isFullscreen ? "bi-fullscreen-exit" : "bi-fullscreen"}`} aria-hidden="true"></i>
            <span>{isFullscreen ? t.exitFullScreen : t.fullScreen}</span>
          </button>

          <SoundToggle t={t} className="admin-fullscreen-button" />

          <button type="button" className="admin-logout-button" disabled={loggingOut} onClick={() => setShowLogoutConfirm(true)}>
            <i className="bi bi-box-arrow-right" aria-hidden="true"></i>
            <span>{t.logout}</span>
          </button>
        </div>
      </header>

      {showLogoutConfirm && (
        <div
          className="admin-logout-confirm-backdrop"
          role="presentation"
          onClick={() => setShowLogoutConfirm(false)}
        >
          <div
            className="admin-logout-confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-logout-confirm-title"
            aria-describedby="admin-logout-confirm-message"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="admin-logout-confirm-icon" aria-hidden="true">
              <i className="bi bi-box-arrow-right"></i>
            </div>
            <h2 id="admin-logout-confirm-title">{t.logoutConfirmTitle}</h2>
            <p id="admin-logout-confirm-message">{t.logoutConfirmMessage}</p>
            <div className="admin-logout-confirm-actions">
              <button
                type="button"
                className="admin-logout-confirm-cancel"
                onClick={() => setShowLogoutConfirm(false)}
                autoFocus
              >
                {t.cancel}
              </button>
              <button type="button" className="admin-logout-confirm-submit" onClick={handleLogout} disabled={loggingOut}>
                {t.logout}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default AdminTopbar;
