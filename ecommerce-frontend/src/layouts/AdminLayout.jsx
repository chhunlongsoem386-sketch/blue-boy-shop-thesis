import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import AdminSidebar from "../components/admin/AdminSidebar";
import AdminTopbar from "../components/admin/AdminTopbar";
import "../styles/admin-page-transition.css";

function AdminLayout({ children, lang, setLang }) {
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const documentLanguage = { EN: "en", KH: "km", CN: "zh-Hans" }[lang] || "en";

  useEffect(() => {
    if (!sidebarOpen) return undefined;

    const handleEscape = (event) => {
      if (event.key === "Escape") setSidebarOpen(false);
    };

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [sidebarOpen]);

  return (
    <div className={`admin-shell ${sidebarCollapsed ? "is-sidebar-collapsed" : ""}`} lang={documentLanguage}>
      <div className="admin-sidebar-frame">
        <AdminSidebar
          lang={lang}
          open={sidebarOpen}
          collapsed={sidebarCollapsed}
          onClose={() => setSidebarOpen(false)}
        />
      </div>

      <div className="admin-main">
        <AdminTopbar
          lang={lang}
          setLang={setLang}
          onMenuClick={() => setSidebarOpen((current) => !current)}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={() => setSidebarCollapsed((current) => !current)}
        />
        <main className="admin-content">
          <div
            key={location.pathname}
            className={`admin-page-content${location.pathname === "/dashboard" ? "" : " admin-page-transition-enter"}`}
          >
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

export default AdminLayout;
