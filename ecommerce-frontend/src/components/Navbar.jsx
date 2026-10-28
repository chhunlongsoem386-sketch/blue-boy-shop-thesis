import { Link, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { resolveBackendMediaUrl } from "../utils/mediaUrl";
import langData, { getCategoryDisplayName } from "../lang";
import SoundToggle from "./SoundToggle";
import UserAvatar from "./UserAvatar";
import ProfilePhotoDialog from "./ProfilePhotoDialog";

import { logout } from "../utils/logout";
import { toast } from "react-toastify";
import { ROLE_ACCESS, roleCanAccess } from "../utils/roleAccess";
import { getCartQuantity } from "../utils/cartQuantity";
import CustomerCartReminder from "./CustomerCartReminder";

function Navbar({ lang, setLang }) {
  const t = langData[lang] || langData.EN;
  const displayCategory = (category) =>
    getCategoryDisplayName(category?.name, t) || t.noCategory;
  const brandName = lang === "KH" ? "ប្លូ ប៊យ" : "Blue Boy";
  const brandLogo = "/images/profile.jpg";
  const [langOpen, setLangOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuRendered, setMenuRendered] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const [isScrolled, setIsScrolled] = useState(window.scrollY > 120);
  const [compactSearch, setCompactSearch] = useState("");
  const [typedSearchPlaceholder, setTypedSearchPlaceholder] = useState("");
  const [categories, setCategories] = useState([]);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const logoutStarted = useRef(false);
  const [showProfilePhoto, setShowProfilePhoto] = useState(false);

  const location = useLocation();
  const navigate = useNavigate();

  const [cartCount, setCartCount] = useState(0);
  const [cartTotal, setCartTotal] = useState(0);
  const cartRequestSequence = useRef(0);
  const authenticatedCartCount = useRef({ token: null, count: null });
  const [user, setUser] = useState(null);
  const canManagePhoto = ["admin", "customer", "staff"].includes(user?.role);
  const compactNavRef = useRef(null);
  const compactDropdownRef = useRef(null);
  const mainNavRef = useRef(null);
  const languageMenuRef = useRef(null);

  const hiddenPaths = ["/login", "/register", "/verify-email", "/forgot-password", "/reset-password", "/auth/google/complete"];
  const shouldHideNavbar = hiddenPaths.includes(location.pathname);

  const loadUser = () => {
    const savedUser = localStorage.getItem("user");
    setUser(savedUser ? JSON.parse(savedUser) : null);
  };

  const updateCartCount = async () => {
    const token = localStorage.getItem("token");
    const requestSequence = ++cartRequestSequence.current;
    const isLatestRequest = () => requestSequence === cartRequestSequence.current
      && localStorage.getItem("token") === token;
    const updateCartMetrics = (items = []) => {
      if (!isLatestRequest()) return;
      const safeItems = Array.isArray(items) ? items : [];
      const totalQty = getCartQuantity(safeItems);
      const totalAmount = safeItems.reduce((sum, item) => {
        const price = Number(item?.variant?.selling_price ?? item?.product?.selling_price ?? item.price ?? 0);
        const quantity = Number(item?.quantity || 0);
        return sum + price * (Number.isFinite(quantity) ? quantity : 0);
      }, 0);
      setCartCount(totalQty);
      setCartTotal(totalAmount);
      if (token) authenticatedCartCount.current = { token, count: totalQty };
    };

    if (token) {
      try {
        const res = await axios.get("/cart");
        updateCartMetrics(res.data);
      } catch (error) {
        if (!isLatestRequest()) return;
        console.log(error);
        if (authenticatedCartCount.current.token !== token) {
          setCartCount(0);
          setCartTotal(0);
        }
      }
    } else {
      let cart = [];
      try {
        const savedCart = localStorage.getItem("cart");
        cart = savedCart ? JSON.parse(savedCart) : [];
      } catch {
        cart = [];
      }
      updateCartMetrics(cart);
    }
  };

  useEffect(() => {
    loadUser();
    updateCartCount();
    axios
      .get("/categories")
      .then((res) => setCategories(Array.isArray(res.data) ? res.data : []))
      .catch((error) => console.log(error));

    const handleCartUpdate = () => updateCartCount();
    const handleUserChange = () => {
      loadUser();
      updateCartCount();
    };

    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
      setMenuOpen(false);
      setCategoryOpen(false);
    };
    const handleScroll = () => {
      const scrolled = window.scrollY > 120;
      setIsScrolled(scrolled);
      if (!scrolled) setQuickActionsOpen(false);
    };

    window.addEventListener("cartUpdated", handleCartUpdate);
    window.addEventListener("userChanged", handleUserChange);
    window.addEventListener("resize", handleResize);
    window.addEventListener("orientationchange", handleResize);
    window.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      window.removeEventListener("cartUpdated", handleCartUpdate);
      window.removeEventListener("userChanged", handleUserChange);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("orientationchange", handleResize);
      window.removeEventListener("scroll", handleScroll);
    };
  }, []);

  useEffect(() => {
    if (!menuOpen || showProfilePhoto) return undefined;

    const handleOutsidePointerDown = (event) => {
      const target = event.target;
      const clickedCompactNav = compactNavRef.current?.contains(target);
      const clickedCompactDropdown = compactDropdownRef.current?.contains(target);
      const clickedMainNav = mainNavRef.current?.contains(target);

      if (clickedCompactNav || clickedCompactDropdown || clickedMainNav) return;

      setMenuOpen(false);
      setCategoryOpen(false);
    };

    const handleEscape = (event) => {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      setCategoryOpen(false);
    };

    document.addEventListener("pointerdown", handleOutsidePointerDown);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointerDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [menuOpen, showProfilePhoto]);

  useEffect(() => {
    if (menuOpen) {
      setMenuRendered(true);
      return undefined;
    }

    const timer = setTimeout(() => {
      setMenuRendered(false);
    }, 220);

    return () => clearTimeout(timer);
  }, [menuOpen]);

  useEffect(() => {
    if (!langOpen) return undefined;

    const handleOutsidePointerDown = (event) => {
      if (languageMenuRef.current?.contains(event.target)) return;
      setLangOpen(false);
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") setLangOpen(false);
    };

    document.addEventListener("pointerdown", handleOutsidePointerDown);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointerDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [langOpen]);

  useEffect(() => {
    if (!showLogoutConfirm) return undefined;

    const handleEscape = (event) => {
      if (event.key === "Escape") setShowLogoutConfirm(false);
    };

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [showLogoutConfirm]);

  useEffect(() => {
    if (shouldHideNavbar) {
      setShowLogoutConfirm(false);
    }
  }, [shouldHideNavbar]);

  useEffect(() => {
    const text = t.searchProductPlaceholder || t.searchProduct || "Search product...";
    const characters = Array.from(text);
    let index = 0;
    let pauseTicks = 0;

    setTypedSearchPlaceholder("");

    const timer = setInterval(() => {
      if (index < characters.length) {
        index += 1;
        setTypedSearchPlaceholder(characters.slice(0, index).join(""));
        return;
      }

      if (pauseTicks < 8) {
        pauseTicks += 1;
        return;
      }

      index = 0;
      pauseTicks = 0;
      setTypedSearchPlaceholder("");
    }, 115);

    return () => clearInterval(timer);
  }, [t.searchProductPlaceholder, t.searchProduct]);

  const handleLogout = async () => {
    if (logoutStarted.current) return;
    logoutStarted.current = true;
    setLoggingOut(true);
    setShowLogoutConfirm(false);
    const { revoked } = await logout();
    if (!revoked) toast.warning(t.logoutLocalOnly);
    window.dispatchEvent(new Event("cartUpdated"));
    navigate("/login");
    logoutStarted.current = false;
    setLoggingOut(false);
  };

  const handleCompactSearchSubmit = (event) => {
    event.preventDefault();
    const query = compactSearch.trim();

    closeMenus();

    if (query) {
      navigate(`/home?search=${encodeURIComponent(query)}`);
    } else {
      navigate("/home");
    }
  };

  const renderSearch = (className) => (
      <form className={className} onSubmit={handleCompactSearchSubmit}>
        <input
          type="search"
          value={compactSearch}
          onChange={(event) => setCompactSearch(event.target.value)}
          placeholder={`${typedSearchPlaceholder}${
            typedSearchPlaceholder ? " |" : ""
          }`}
        />
        <button type="submit" aria-label={t.search || "Search"}>
          <i className="bi bi-search"></i>
        </button>
      </form>
  );

  if (shouldHideNavbar) return null;

  const isDiscoveryPage = location.pathname === "/home"
    || /^\/category\/[^/]+\/?$/.test(location.pathname)
    || /^\/product\/[^/]+\/?$/.test(location.pathname);
  const isCustomerOrGuest = localStorage.getItem("token")
    ? user?.role === "customer"
    : !user || user.role === "customer";
  const showCartReminder = isDiscoveryPage && isCustomerOrGuest && cartCount > 0;

  const isActive = (path) => location.pathname === path;

  const closeMenus = () => {
    setMenuOpen(false);
    setCategoryOpen(false);
  };

  const primaryLinks = (() => {
    if (user?.role === "admin") {
      return [
        { to: "/dashboard", label: t.dashboard, icon: "bi-speedometer2" },
        { to: "/home", label: t.home, icon: "bi-house" },
        { to: "/cart", label: t.cart, icon: "bi-cart3", count: cartCount },
        { to: "/admin/orders", label: t.orders, icon: "bi-receipt" },
        { to: "/admin/products", label: t.admin, icon: "bi-box-seam" },
        { to: "/admin/activity-logs", label: t.logs, icon: "bi-clock-history" },
      ];
    }

    if (user?.role === "staff") {
      return [
        { to: "/home", label: t.home, icon: "bi-house" },
        ...(roleCanAccess(user.role, ROLE_ACCESS.operations) ? [
          { to: "/admin/orders", label: t.orders, icon: "bi-receipt" },
          { to: "/admin/orders/walk-in", label: t.walkInSale, icon: "bi-cash-coin" },
        ] : []),
      ];
    }

    if (user?.role === "customer") {
      return [
        { to: "/home", label: t.home, icon: "bi-house" },
        { to: "/cart", label: t.cart, icon: "bi-cart3", count: cartCount },
        { to: "/orders", label: t.myOrderHistory, icon: "bi-clock-history" },
      ];
    }

    return [
      { to: "/home", label: t.home, icon: "bi-house" },
      { to: "/cart", label: t.cart, icon: "bi-cart3", count: cartCount },
      { to: "/login", label: t.login, icon: "bi-box-arrow-in-right" },
    ];
  })();

  const linkStyle = (path) => ({
    display: "inline-flex",
    alignItems: "center",
    justifyContent: isMobile ? "flex-start" : "center",
    gap: isMobile ? "6px" : "5px",
    textDecoration: "none",
    color: !isMobile && isActive(path) ? "#1d4ed8" : "#ffffff",
    borderRadius: isMobile ? "12px" : "999px",
    padding: isMobile ? "12px 16px" : "9px 12px",
    fontSize: isMobile ? "15px" : "14px",
    fontWeight: isActive(path) ? 800 : 700,
    width: isMobile ? "100%" : "auto",
    minHeight: isMobile ? "46px" : "40px",
    lineHeight: 1.2,
    whiteSpace: "nowrap",
    background: isActive(path)
      ? isMobile
        ? "rgba(255,255,255,0.22)"
        : "#ffffff"
      : "transparent",
    boxShadow: !isMobile && isActive(path) ? "0 8px 18px rgba(15,23,42,0.12)" : "none",
  });

  return (
    <>
    <div
      ref={compactNavRef}
      className={`compact-scroll-navbar no-print ${isScrolled ? "is-visible" : ""}`}
    >
      <Link to={user?.role === "admin" ? "/dashboard" : "/home"} className="compact-scroll-logo">
        <img src={brandLogo} alt={brandName} />
        <span>{brandName}</span>
      </Link>

      {renderSearch("compact-scroll-search")}

      <button
        type="button"
        className={`compact-scroll-menu${menuOpen && isScrolled ? " is-open" : ""}`}
        onClick={() => {
          setMenuOpen((open) => !open);
          setCategoryOpen(false);
        }}
        aria-label={t.menu}
        aria-expanded={menuOpen && isScrolled}
      >
        <i className={menuOpen && isScrolled ? "bi bi-x-lg" : "bi bi-list"}></i>
      </button>

      <button
        type="button"
        className="compact-scroll-user"
        onClick={() => user?.role === "customer" ? navigate("/my-profile") : user?.role === "staff" ? navigate("/staff/profile") : canManagePhoto ? setShowProfilePhoto(true) : navigate(user ? "/dashboard" : "/login")}
        title={user?.role === "customer" ? t.myProfileText.title : user?.role === "staff" ? t.staffProfile.title : canManagePhoto ? t.profilePhotoChange : undefined}
        aria-label={user ? `${user.role === "customer" ? t.myProfileText.title : user.role === "staff" ? t.staffProfile.title : t.profilePhotoChange}: ${user.name}` : t.login}
      >
        <UserAvatar user={user} className="compact-scroll-avatar" />
        <span className="compact-scroll-user-text">
          <strong>{user ? user.name : t.login}</strong>
          <small>{user ? t[user.role] || user.role : t.login}</small>
        </span>
      </button>

      <button type="button" className="compact-scroll-cart" onClick={() => navigate("/cart")}>
        <span className="compact-scroll-cart-icon">
          <i className="bi bi-cart3"></i>
          {cartCount > 0 && <b>{cartCount}</b>}
        </span>
        <span>
          <small>{t.cart}</small>
          <strong>${cartTotal.toFixed(2)}</strong>
        </span>
      </button>
    </div>

    {isScrolled && menuRendered && (
      <div
        ref={compactDropdownRef}
        className={`compact-scroll-dropdown no-print ${
          menuOpen ? "is-open" : "is-closing"
        }`}
      >
        <div className="compact-category-menu">
          <button
            type="button"
            className="compact-category-trigger"
            onClick={() => setCategoryOpen((open) => !open)}
          >
            <i className="bi bi-grid-1x2-fill"></i>
            <span>{t.categories}</span>
            <i className={`bi ${categoryOpen ? "bi-chevron-up" : "bi-chevron-down"}`}></i>
          </button>

          {categoryOpen && (
            <div className="compact-category-list">
              {categories.length > 0 ? (
                categories.map((category) => (
                  <Link
                    key={category.id}
                    to={`/category/${category.id}`}
                    onClick={closeMenus}
                  >
                    {category.image_url ? (
                      <img src={resolveBackendMediaUrl(category.image_url)} alt="" />
                    ) : (
                      <i className="bi bi-grid-1x2-fill"></i>
                    )}
                    <span>{displayCategory(category)}</span>
                  </Link>
                ))
              ) : (
                <span className="compact-category-empty">{t.noCategoriesFound}</span>
              )}
            </div>
          )}
        </div>

        <div className="compact-scroll-links">
          {primaryLinks.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              className={`compact-scroll-link ${isActive(link.to) ? "is-active" : ""}`}
              aria-current={isActive(link.to) ? "page" : undefined}
              onClick={closeMenus}
            >
              <i className={`bi ${link.icon}`}></i>
              <span>{link.label}</span>
              {link.count > 0 && <b>{link.count}</b>}
            </Link>
          ))}
        </div>
      </div>
    )}

    <div
      className="customer-contact-strip no-print"
      style={{
        background: "var(--bbs-nav-surface, #ffffff)",
        color: "var(--bbs-nav-text, #000)",
        fontSize: isMobile ? "12px" : "13px",
        padding: isMobile ? "8px 14px" : "6px 24px",
        display: "flex",
        flexDirection: isMobile ? "column" : "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: isMobile ? "8px" : "12px",
        borderBottom: "1px solid var(--bbs-nav-border, #e5e7eb)",
        boxShadow: "var(--bbs-nav-shadow, 0 1px 8px rgba(15,23,42,0.04))",
        position: "relative",
        zIndex: 10001,
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: isMobile ? "center" : "flex-start",
          gap: "4px 10px",
          lineHeight: 1.35,
          textAlign: isMobile ? "center" : "left",
        }}
      >
        <span>{t.email}: minishop@gmail.com</span>
        <span style={{ color: "var(--bbs-nav-muted, #6b7280)" }}>|</span>
        <span>{t.phone}: 087-927-386</span>
      </div>

      <div
        ref={languageMenuRef}
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "center",
          gap: isMobile ? "8px" : "12px",
        }}
      >
        <a
          href="https://t.me/chhunlongsoem"
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: "var(--bbs-nav-text, #000)", textDecoration: "none", fontWeight: "600" }}
        >
          <i className="bi bi-telegram me-1" aria-hidden="true"></i>
          {t.telegram}
        </a>

        <a
          href="https://web.facebook.com/chhunlong.seom/"
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: "var(--bbs-nav-text, #000)", textDecoration: "none", fontWeight: "600" }}
        >
          <i className="bi bi-facebook me-1" aria-hidden="true"></i>
          {t.facebook}
        </a>

        <a
          href="https://www.tiktok.com/@chhunlongseom?is_from_webapp=1&sender_device=pc"
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: "var(--bbs-nav-text, #000)", textDecoration: "none", fontWeight: "600" }}
        >
          <i className="bi bi-tiktok me-1" aria-hidden="true"></i>
          {t.tiktok}
        </a>

        <SoundToggle
          t={t}
          showText={false}
          className="header-sound-toggle"
        />

        <button
          type="button"
          className="customer-language-trigger"
          onClick={() => setLangOpen(!langOpen)}
          style={{
            border: "1px solid var(--bbs-nav-border, #ddd)",
            background: "var(--bbs-nav-surface, #fff)",
            borderRadius: "6px",
            padding: "3px 8px",
            fontSize: "12px",
            cursor: "pointer",
          }}
        >
          <img
            src={
              lang === "EN"
                ? "https://flagcdn.com/w20/us.png"
                : lang === "KH"
                ? "https://flagcdn.com/w20/kh.png"
                : "https://flagcdn.com/w20/cn.png"
            }
            alt=""
            width="16"
            style={{ marginRight: "5px" }}
          />
          {lang} ▾
        </button>

        {langOpen && (
          <div
            className="customer-language-menu"
            style={{
              position: "absolute",
              right: isMobile ? "50%" : "15px",
              top: isMobile ? "76px" : "34px",
              transform: isMobile ? "translateX(50%)" : "none",
              background: "var(--bbs-nav-surface, #fff)",
              border: "1px solid var(--bbs-nav-border, #ddd)",
              borderRadius: "8px",
              boxShadow: "var(--bbs-nav-shadow, 0 8px 20px rgba(0,0,0,0.12))",
              zIndex: 99999,
              minWidth: "100px",
              overflow: "hidden",
            }}
          >
            {[
              { code: "EN", flag: "https://flagcdn.com/w20/us.png" },
              { code: "KH", flag: "https://flagcdn.com/w20/kh.png" },
              { code: "CN", flag: "https://flagcdn.com/w20/cn.png" },
            ].map((item) => (
              <button
                className="customer-language-option"
                key={item.code}
                type="button"
                onClick={() => {
                  setLang(item.code);
                  localStorage.setItem("lang", item.code);
                  setLangOpen(false);
                }}
                style={{
                  display: "block",
                  width: "100%",
                  border: "none",
                  background: lang === item.code ? "var(--bbs-nav-elevated, #f3f4f6)" : "var(--bbs-nav-surface, #fff)",
                  padding: "8px 10px",
                  textAlign: "left",
                  cursor: "pointer",
                  fontSize: "13px",
                }}
              >
                <img src={item.flag} alt="" width="16" style={{ marginRight: "6px" }} />
                {item.code}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>

    <nav
      ref={mainNavRef}
      className="navbar navbar-expand-lg py-2 no-print customer-main-navbar"
      style={{
        background: "linear-gradient(135deg, #2563eb, #3b82f6)",
        boxShadow: "0 10px 24px rgba(37, 99, 235, 0.3)",
        padding: isMobile ? "9px 14px" : "12px 28px",
        position: "relative",
        zIndex: 10000,
        display: "flex",
        alignItems: "center",
        justifyContent: isMobile ? "space-between" : "center",
        gap: isMobile ? "10px" : "12px",
      }}
    >
      <div
        className="container-fluid"
        style={{
          position: isMobile ? "static" : "absolute",
          left: isMobile ? "auto" : "32px",
          top: isMobile ? "auto" : "50%",
          transform: isMobile ? "none" : "translateY(-50%)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: isMobile ? "10px" : "12px",
          width: isMobile ? "100%" : "auto",
          flex: isMobile ? "1 1 auto" : "0 0 auto",
          padding: 0,
          zIndex: 2,
        }}
      >
        <Link
          to={user?.role === "admin" ? "/dashboard" : "/home"}
          style={{
            color: "#ffffff",
            textDecoration: "none",
            fontWeight: "800",
            fontSize: isMobile ? "21px" : "24px",
            display: "inline-flex",
            alignItems: "center",
            gap: isMobile ? "8px" : "8px",
            whiteSpace: "nowrap",
            flex: isMobile ? "1 1 auto" : undefined,
            minWidth: isMobile ? 0 : undefined,
          }}
        >
          <img
            src={brandLogo}
            alt={brandName}
            style={{
              width: isMobile ? "40px" : "44px",
              height: isMobile ? "40px" : "44px",
              borderRadius: "50%",
              objectFit: "cover",
              background: "#ffffff",
              boxShadow: "0 4px 10px rgba(15,23,42,0.16)",
              flex: "0 0 auto",
            }}
          />
          <span
            style={{
              color: "#ffffff",
              fontSize: isMobile ? "17px" : "22px",
              fontWeight: 800,
              lineHeight: 1.1,
              overflow: isMobile ? "hidden" : undefined,
              textOverflow: isMobile ? "ellipsis" : undefined,
              letterSpacing: 0,
              textShadow: "0 1px 4px rgba(15,23,42,0.16)",
            }}
          >
            {brandName}
          </span>
        </Link>

        <div className={isMobile ? "customer-mobile-actions" : undefined} style={isMobile ? undefined : { display: "contents" }}>
          {isMobile && user?.role === "customer" && (
            <button
              type="button"
              className="profile-photo-trigger customer-mobile-avatar"
              title={t.myProfileText.title}
              aria-label={`${t.myProfileText.title}: ${user.name}`}
              onClick={() => {
                setMenuOpen(false);
                navigate("/my-profile");
              }}
              style={{ flexShrink: 0, width: "44px", height: "44px", display: "inline-flex", alignItems: "center", justifyContent: "center" }}
            >
              <UserAvatar user={user} style={{ width: "34px", height: "34px" }} />
            </button>
          )}

          {isMobile && (
            <Link to="/cart" className="main-mobile-cart" aria-label={t.cart}>
              <i className="bi bi-cart3" aria-hidden="true" />
              {cartCount > 0 && <b>{cartCount}</b>}
            </Link>
          )}

          <button
            onClick={() => setMenuOpen(!menuOpen)}
            className="menu-btn"
            aria-label={t.menu}
            aria-expanded={menuOpen}
            style={{
              flexShrink: 0,
              border: "none",
              background: "rgba(255,255,255,0.16)",
              color: "#fff",
              fontSize: "24px",
              cursor: "pointer",
              display: isMobile ? "inline-flex" : "none",
              alignItems: "center",
              justifyContent: "center",
              width: "44px",
              height: "44px",
              borderRadius: "14px",
            }}
          >
            <i className={menuOpen ? "bi bi-x-lg" : "bi bi-list"}></i>
          </button>
        </div>
      </div>

      <div
        style={{
          position: isMobile ? "absolute" : "static",
          top: "100%",
          right: isMobile ? "18px" : 0,
          left: isMobile ? "18px" : "auto",
          width: isMobile ? "auto" : "100%",
          flex: isMobile ? "initial" : "1 1 auto",
          minWidth: 0,
          background: isMobile
            ? "var(--bbs-nav-menu, linear-gradient(135deg, #1d4ed8, #2563eb))"
            : "transparent",
          borderRadius: isMobile ? "0 0 16px 16px" : 0,
          boxShadow: isMobile && menuOpen ? "0 18px 32px rgba(37,99,235,0.28)" : "none",
          zIndex: 9999,
          display: isMobile ? (menuOpen ? "block" : "none") : "block",
          padding: isMobile ? "10px" : "0",
        }}
      >
        <ul
          style={{
            display: isMobile ? (menuOpen ? "flex" : "none") : "flex",
            flexDirection: isMobile ? "column" : "row",
            alignItems: isMobile ? "flex-start" : "center",
            justifyContent: isMobile ? "flex-start" : "center",
            gap: isMobile ? "6px" : "8px",
            flexWrap: "nowrap",
            width: isMobile ? "100%" : "100%",
            position: "relative",
            listStyle: "none",
            margin: 0,
            padding: 0,
          }}
        >
          <li
            style={{
              display: isMobile ? "block" : "none",
              width: "100%",
            }}
          >
            <button
              type="button"
              onClick={() => setCategoryOpen((open) => !open)}
              style={{
                ...linkStyle("/category"),
                border: "0",
                justifyContent: "space-between",
                background: categoryOpen ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.12)",
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: "10px" }}>
                <i className="bi bi-grid-1x2-fill"></i>
                {t.categories}
              </span>
              <i className={`bi ${categoryOpen ? "bi-chevron-up" : "bi-chevron-down"}`}></i>
            </button>

            {categoryOpen && (
              <div
                style={{
                  display: "grid",
                  gap: "6px",
                  margin: "6px 0 8px",
                  padding: "8px",
                  borderRadius: "14px",
                  background: "rgba(255,255,255,0.12)",
                }}
              >
                {categories.length > 0 ? (
                  categories.map((category) => (
                    <Link
                      key={category.id}
                      to={`/category/${category.id}`}
                      onClick={closeMenus}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        minHeight: "46px",
                        padding: "8px 12px",
                        borderRadius: "12px",
                        color: "#ffffff",
                        textDecoration: "none",
                        fontWeight: 700,
                        background: "rgba(255,255,255,0.1)",
                      }}
                    >
                      {category.image_url ? (
                        <img
                          src={resolveBackendMediaUrl(category.image_url)}
                          alt=""
                          style={{
                            width: "32px",
                            height: "32px",
                            borderRadius: "50%",
                            objectFit: "cover",
                            background: "#ffffff",
                          }}
                        />
                      ) : (
                        <i className="bi bi-grid-1x2-fill"></i>
                      )}
                      <span>{displayCategory(category)}</span>
                    </Link>
                  ))
                ) : (
                  <span style={{ color: "#dbeafe", padding: "8px 12px" }}>
                    {t.noCategoriesFound}
                  </span>
                )}
              </div>
            )}
          </li>

          {primaryLinks.map((link) => (
            <li key={link.to} style={{ width: isMobile ? "100%" : "auto" }}>
              <Link
                to={link.to}
                className={`customer-main-nav-link${isActive(link.to) ? " is-active" : ""}`}
                aria-current={isActive(link.to) ? "page" : undefined}
                style={linkStyle(link.to)}
                onClick={() => setMenuOpen(false)}
              >
                <i className={`bi ${link.icon}`}></i>
                <span>{link.label}</span>
                {link.count > 0 && (
                  <span className="badge bg-warning text-dark ms-1">
                    {link.count}
                  </span>
                )}
              </Link>
            </li>
          ))}

          {user ? (
            <>
              <li
                className="customer-profile-pill"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: isMobile ? "10px" : "8px",
                  color: "#fff",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                  padding: isMobile ? "4px 8px" : "4px 8px 4px 5px",
                  borderRadius: "999px",
                  background: "rgba(255,255,255,0.12)",
                  width: isMobile ? "100%" : "auto",
                  minHeight: isMobile ? "auto" : "40px",
                  position: isMobile ? "static" : "absolute",
                  right: isMobile ? "auto" : "116px",
                  top: isMobile ? "auto" : "50%",
                  transform: isMobile ? "none" : "translateY(-50%)",
                }}
              >
                <button
                  type="button"
                  className="profile-photo-trigger"
                  disabled={!canManagePhoto}
                  title={user.role === "customer" ? t.myProfileText.title : t.profilePhotoChange}
                  aria-label={`${user.role === "customer" ? t.myProfileText.title : t.profilePhotoChange}: ${user.name}`}
                  onClick={() => user.role === "customer" ? (setMenuOpen(false), navigate("/my-profile")) : user.role === "staff" ? (setMenuOpen(false), navigate("/staff/profile")) : setShowProfilePhoto(true)}
                >
                  <UserAvatar
                    user={user}
                    style={{
                      width: isMobile ? "34px" : "38px",
                      height: isMobile ? "34px" : "38px",
                      borderRadius: "50%",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      background: "linear-gradient(135deg, #ffffff, #dbeafe)",
                      color: "#2563eb",
                      boxShadow: "0 6px 14px rgba(15,23,42,0.18)",
                      flex: "0 0 auto",
                    }}
                    fallback={<i className="bi bi-person-fill" style={{ fontSize: isMobile ? "20px" : "21px" }}></i>}
                  />
                </button>
                <span
                  style={{
                    maxWidth: isMobile ? "180px" : "220px",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    display: "inline-block",
                    fontWeight: 700,
                    fontSize: isMobile ? "16px" : "16px",
                  }}
                  title={user.name}
                >
                  {user.name}
                </span>

                <span
                  className={`badge ${
                    user.role === "admin"
                      ? "bg-warning text-dark"
                      : user.role === "staff"
                      ? "bg-info text-dark"
                      : "bg-light text-dark"
                  }`}
                  style={{
                    borderRadius: "999px",
                    padding: isMobile ? "6px 10px" : "7px 9px",
                    textTransform: "capitalize",
                    fontSize: isMobile ? "12px" : "13px",
                    lineHeight: 1,
                  }}
                >
                  {t[user.role] || user.role}
                </span>
              </li>

              <li
                style={{
                  width: isMobile ? "100%" : "auto",
                  position: isMobile ? "static" : "absolute",
                  right: isMobile ? "auto" : 0,
                  top: isMobile ? "auto" : "50%",
                  transform: isMobile ? "none" : "translateY(-50%)",
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setShowLogoutConfirm(true);
                  }}
                  disabled={loggingOut}
                  title={t.logout}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                    justifyContent: isMobile ? "flex-start" : "center",
                    width: isMobile ? "100%" : "auto",
                    minHeight: isMobile ? "46px" : "40px",
                    background: "rgba(255, 255, 255, 0.15)",
                    color: "#fff",
                    border: "none",
                    borderRadius: isMobile ? "12px" : "14px",
                    padding: isMobile ? "8px 14px" : "9px 12px",
                    fontWeight: "700",
                    fontSize: isMobile ? "15px" : "14px",
                    whiteSpace: "nowrap",
                    cursor: "pointer",
                    transition: "all 0.25s ease",
                    transform: "translateY(0)",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = "#ef4444";
                    e.currentTarget.style.transform = "translateY(-2px)";
                    e.currentTarget.style.boxShadow =
                      "0 8px 18px rgba(239,68,68,0.35)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background =
                      "rgba(255, 255, 255, 0.15)";
                    e.currentTarget.style.transform = "translateY(0)";
                    e.currentTarget.style.boxShadow = "none";
                  }}
                >
                  <i className="bi bi-box-arrow-right"></i>
                  <span>{t.logout}</span>
                </button>
              </li>
            </>
          ) : null}
        </ul>
      </div>
    </nav>


    <div className={`side-quick-actions no-print ${isScrolled ? "is-visible" : ""}${quickActionsOpen ? " is-open" : ""}`}>
      <button
        type="button"
        className="side-quick-actions-toggle"
        aria-label={t.contact}
        aria-expanded={quickActionsOpen}
        aria-controls="customer-quick-actions-list"
        onClick={() => setQuickActionsOpen((open) => !open)}
      >
        <i className={quickActionsOpen ? "bi bi-x-lg" : "bi bi-chat-dots-fill"} aria-hidden="true"></i>
      </button>
      <div className="side-quick-actions-items" id="customer-quick-actions-list">
        <a href="tel:087927386" aria-label={t.phone}>
          <i className="bi bi-telephone-fill" aria-hidden="true"></i>
        </a>
        <a
          href="https://web.facebook.com/chhunlong.seom/"
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t.facebook}
        >
          <i className="bi bi-messenger" aria-hidden="true"></i>
        </a>
        <a
          href="https://t.me/chhunlongsoem"
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t.telegram}
        >
          <i className="bi bi-telegram" aria-hidden="true"></i>
        </a>
        <button
          type="button"
          aria-label={t.backToTop}
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        >
          <i className="bi bi-chevron-up" aria-hidden="true"></i>
        </button>
      </div>
    </div>

    {showCartReminder && (
      <CustomerCartReminder
        count={cartCount}
        total={cartTotal}
        cartLabel={t.cart}
        totalLabel={t.total}
        viewCartLabel={t.viewCart}
      />
    )}

    {showProfilePhoto && canManagePhoto && (
      <ProfilePhotoDialog user={user} t={t} onClose={() => setShowProfilePhoto(false)} />
    )}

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
          aria-labelledby="navbar-logout-confirm-title"
          aria-describedby="navbar-logout-confirm-message"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="admin-logout-confirm-icon" aria-hidden="true">
            <i className="bi bi-box-arrow-right"></i>
          </div>
          <h2 id="navbar-logout-confirm-title">{t.logoutConfirmTitle}</h2>
          <p id="navbar-logout-confirm-message">{t.logoutConfirmMessage}</p>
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


export default Navbar;
