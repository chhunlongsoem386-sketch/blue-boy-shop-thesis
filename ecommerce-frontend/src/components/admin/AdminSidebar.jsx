import ThemeSelector from "../ThemeSelector";
import { Link, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import langData from "../../lang";
import UserAvatar from "../UserAvatar";
import ProfilePhotoDialog from "../ProfilePhotoDialog";
import { readStoredUser } from "../../utils/profilePhoto";
import { ROLE_ACCESS, roleCanAccess } from "../../utils/roleAccess";

const adminBrandLogo = "/images/profile.jpg";

function AdminSidebar({ lang, open, collapsed, onClose }) {
  const t = langData[lang] || langData.EN;
  const location = useLocation();
  const [user, setUser] = useState(readStoredUser);
  const [showProfilePhoto, setShowProfilePhoto] = useState(false);
  const canManagePhoto = ["admin", "customer", "staff"].includes(user?.role);
  const roleLabel = t[user?.role] || user?.role || t.admin;

  useEffect(() => {
    const updateUser = () => setUser(readStoredUser());
    window.addEventListener("userChanged", updateUser);
    return () => window.removeEventListener("userChanged", updateUser);
  }, []);

  const navSections = [
    {
      title: t.manage,
      items: [
        { label: t.dashboard, to: "/dashboard", icon: "bi-speedometer2", roles: ROLE_ACCESS.admin },
        { label: t.adminProducts, to: "/admin/products", icon: "bi-box-seam", roles: ROLE_ACCESS.admin },
        {
          label: t.categories,
          to: "/admin/categories",
          icon: "bi-grid-3x3-gap",
          roles: ROLE_ACCESS.admin,
        },
        {
          label: t.inventory,
          to: "/admin/inventory",
          icon: "bi-boxes",
          roles: ROLE_ACCESS.admin,
        },
        {
          label: t.stockHistory,
          to: "/admin/stock-history",
          icon: "bi-clock-history",
          roles: ROLE_ACCESS.admin,
        },
        { label: t.orders, to: "/admin/orders", icon: "bi-receipt", roles: ROLE_ACCESS.operations },
        {
          label: t.walkInSale,
          to: "/admin/orders/walk-in",
          icon: "bi-cash-coin",
          roles: ROLE_ACCESS.operations,
        },
        { label: t.customers, to: "/admin/customers", icon: "bi-people", roles: ROLE_ACCESS.admin },
      ],
    },
    {
      title: t.operations,
      items: [
        { label: t.payments, to: "/admin/payments", icon: "bi-credit-card", roles: ROLE_ACCESS.admin },
        { label: t.invoices, to: "/admin/invoices", icon: "bi-file-earmark-text", roles: ROLE_ACCESS.admin },
        {
          label: t.reports,
          to: "/admin/reports",
          icon: "bi-graph-up-arrow",
          roles: ROLE_ACCESS.admin,
        },
      ],
    },
    {
      title: t.system,
      items: [
        { label: t.usersStaffAccounts, to: "/admin/users", icon: "bi-person-gear", roles: ROLE_ACCESS.admin },
        { label: t.activityLogs, to: "/admin/activity-logs", icon: "bi-clock-history", roles: ROLE_ACCESS.admin },
      ],
    },
  ];
  const visibleSections = navSections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => roleCanAccess(user?.role, item.roles)),
    }))
    .filter((section) => section.items.length > 0);

  const renderItem = (item) => {
    if (item.disabled) {
      return (
        <button className="admin-sidebar-link is-disabled" type="button" disabled title={item.label}>
          <i className={`bi ${item.icon}`} aria-hidden="true"></i>
          <span>{item.label}</span>
          {item.helper && <small>{item.helper}</small>}
        </button>
      );
    }

    const isActive =
      !item.suppressActive &&
      (item.activePaths?.includes(location.pathname) ||
        location.pathname === item.to ||
        (item.to !== "/dashboard" && location.pathname.startsWith(`${item.to}/`)));

    return (
      <Link
        to={item.to}
        className={`admin-sidebar-link ${isActive ? "is-active" : ""}`}
        onClick={onClose}
        title={item.label}
      >
        <i className={`bi ${item.icon}`} aria-hidden="true"></i>
        <span>{item.label}</span>
        {item.helper && <small>{item.helper}</small>}
      </Link>
    );
  };

  return (
    <>
      <aside className={`admin-sidebar ${open ? "is-open" : ""} ${collapsed ? "is-collapsed" : ""}`}>
        <div className="admin-sidebar-brand">
          <span className="admin-sidebar-logo">
            <img src={adminBrandLogo} alt={t.blueBoyShop} />
          </span>
          <strong>{t.blueBoyShop}</strong>
        </div>

        <div className="admin-sidebar-profile">
          {user?.role === "staff" ? <Link to="/staff/profile" className="admin-sidebar-staff-profile" onClick={onClose}>
            <UserAvatar user={user} className="admin-sidebar-profile-avatar" />
            <div><strong>{user?.name || user?.email || t.staff}</strong><small><span aria-hidden="true"></span>{roleLabel}</small></div>
          </Link> : <>
          <button
            type="button"
            className="profile-photo-trigger"
            disabled={!canManagePhoto}
            title={t.profilePhotoChange}
            aria-label={t.profilePhotoChange}
            onClick={() => setShowProfilePhoto(true)}
          >
            <UserAvatar user={user} className="admin-sidebar-profile-avatar" />
          </button>
          <div>
            <strong>{user?.name || user?.email || t.admin}</strong>
            <small>
              <span aria-hidden="true"></span>
              {roleLabel}
            </small>
          </div>
          </>}
        </div>

        <div className="admin-theme-sidebar"><ThemeSelector t={t} /></div>

        <nav className="admin-sidebar-nav" aria-label={t.adminNavigation}>
          {visibleSections.map((section) => (
            <div className="admin-sidebar-section" key={section.title}>
              <p>{section.title}</p>
              {section.items.map((item) => (
                  <div key={`${section.title}-${item.label}`}>{renderItem(item)}</div>
                ))}
            </div>
          ))}
        </nav>
      </aside>

      {showProfilePhoto && canManagePhoto && (
        <ProfilePhotoDialog context="admin" user={user} t={t} onClose={() => setShowProfilePhoto(false)} />
      )}

      {open && (
        <button
          type="button"
          className="admin-sidebar-backdrop"
          aria-label={t.closeAdminMenu}
          onClick={onClose}
        />
      )}
    </>
  );
}

export default AdminSidebar;
