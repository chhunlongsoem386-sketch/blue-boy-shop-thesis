import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTheme } from "../context/useTheme.js";
import axios from "axios";
import { resolveBackendMediaUrl } from "../utils/mediaUrl";
import langData from "../lang";
import "../styles/admin-page-transition.css";
import "../styles/dashboard-compact.css";
import { getOrderCustomerName } from "../utils/orderDisplay";
import {
  getProductStockAlertItems,
  getProductStockQuantity,
  getProductStockStatusKey,
} from "../utils/variantStockStatus";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  ArcElement,
  Tooltip,
  Legend,
  Filler,
} from "chart.js";
import { Line, Doughnut } from "react-chartjs-2";

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  ArcElement,
  Tooltip,
  Legend,
  Filler
);

function useReducedMotion() {
  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
  );
  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!query) return;
    const update = () => setReducedMotion(query.matches);
    update();
    if (query.addEventListener) {
      query.addEventListener("change", update);
      return () => query.removeEventListener("change", update);
    }
    query.addListener(update);
    return () => query.removeListener(update);
  }, []);
  return reducedMotion;
}

function AnimatedNumber({ value, prefix = "", decimals = 0, reducedMotion }) {
  if (reducedMotion) return <>{prefix}{Number(value).toFixed(decimals)}</>;
  return <CountUpNumber value={value} prefix={prefix} decimals={decimals} />;
}

function CountUpNumber({ value, prefix, decimals }) {
  const [displayValue, setDisplayValue] = useState(0);
  const currentValue = useRef(0);

  useEffect(() => {
    const from = currentValue.current;
    if (from === value) return;
    const started = performance.now();
    let frame;
    const tick = (now) => {
      const progress = Math.min(1, Math.max(0, (now - started) / 650));
      const eased = 1 - (1 - progress) ** 3;
      const next = progress === 1 ? value : from + (value - from) * eased;
      currentValue.current = next;
      setDisplayValue(next);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return (
    <>
      {prefix}
      {Number(displayValue).toFixed(decimals)}
    </>
  );
}

const compareStableText = (left, right) => {
  const a = String(left ?? "").toLowerCase();
  const b = String(right ?? "").toLowerCase();
  return a < b ? -1 : a > b ? 1 : 0;
};

const compareStockAlerts = (left, right) => {
  const severity = { out: 0, low: 1 };
  const productOrder = compareStableText(left.product?.name, right.product?.name)
    || compareStableText(left.product?.product_code, right.product?.product_code)
    || compareStableText(left.variant?.variant_sku, right.variant?.variant_sku)
    || compareStableText(left.variant?.color, right.variant?.color)
    || compareStableText(left.variant?.size, right.variant?.size)
    || compareStableText(left.product?.id, right.product?.id)
    || compareStableText(left.variant?.id, right.variant?.id);

  return severity[left.status] - severity[right.status]
    || left.stock - right.stock
    || productOrder;
};

function Dashboard({ lang }) {
  const reducedMotion = useReducedMotion();
  const { resolvedTheme } = useTheme();
  // Canvas options must update with the existing theme; retain Light defaults.
  const darkCharts = resolvedTheme === "dark";
  const chartTokens = darkCharts ? getComputedStyle(document.documentElement) : null;
  const chartText = darkCharts ? chartTokens.getPropertyValue("--bbs-text").trim() : "#111827";
  const chartMuted = darkCharts ? chartTokens.getPropertyValue("--bbs-text-secondary").trim() : "#374151";
  const chartGrid = darkCharts ? chartTokens.getPropertyValue("--bbs-border").trim() : "rgba(15,23,42,0.08)";
  const chartTooltip = darkCharts ? {
    backgroundColor: chartTokens.getPropertyValue("--bbs-surface-elevated").trim(),
    titleColor: chartText,
    bodyColor: chartText,
    borderColor: chartGrid,
    borderWidth: 1,
  } : {};
  const navigate = useNavigate();
  const t = langData[lang] || langData.EN;

  const [search, setSearch] = useState("");
  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [userName, setUserName] = useState(t.admin);
  const [lastUpdated, setLastUpdated] = useState("");

  useEffect(() => {
    const storedUser = localStorage.getItem("user");

    if (storedUser) {
      try {
        const parsedUser = JSON.parse(storedUser);
        setUserName(parsedUser?.name || parsedUser?.email || t.admin);
      } catch {
        setUserName(t.admin);
      }
    }
  }, [t.admin]);

  const fetchData = async (isManualRefresh = false) => {
    try {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      const [ordersRes, productsRes] = await Promise.all([
        axios.get("/orders"),
        axios.get("/products"),
      ]);

      setOrders(Array.isArray(ordersRes.data) ? ordersRes.data : []);
      setProducts(Array.isArray(productsRes.data) ? productsRes.data : []);
      setLastUpdated(new Date().toLocaleString());
    } catch (error) {
      console.error(t.dashboardFetchErrorLog, error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const activeRevenueOrders = useMemo(() => {
    return orders.filter((order) => (order.status || "pending") === "completed");
  }, [orders]);

  const totalRevenue = useMemo(() => {
    return activeRevenueOrders.reduce(
      (sum, order) => sum + Number(order.total_amount || 0),
      0
    );
  }, [activeRevenueOrders]);

  const totalOrders = orders.length;
  const totalProducts = products.length;

  const totalStock = useMemo(() => {
    return products.reduce(
      (sum, product) => sum + getProductStockQuantity(product),
      0
    );
  }, [products]);

  const lowStockProducts = useMemo(() => {
    return products.filter((product) => getProductStockStatusKey(product) === "low").length;
  }, [products]);

  const stockAlertList = useMemo(() => {
    return products
      .flatMap((product) => getProductStockAlertItems(product))
      .sort(compareStockAlerts)
      .slice(0, 5);
  }, [products]);

  const _topValueOrders = useMemo(() => {
    return [...activeRevenueOrders]
      .sort(
        (a, b) => Number(b.total_amount || 0) - Number(a.total_amount || 0)
      )
      .slice(0, 5);
  }, [activeRevenueOrders]);

  const topSellingProducts = useMemo(() => {
    const soldMap = new Map();

    activeRevenueOrders.forEach((order) => {
      const items = Array.isArray(order.items)
        ? order.items
        : Array.isArray(order.order_items)
        ? order.order_items
        : Array.isArray(order.products)
        ? order.products
        : [];

      if (!items.length) return;

      items.forEach((item, index) => {
        const productId = item.product_id ?? item.id ?? item.product?.id ?? null;

        const productName =
          item.product_name ||
          item.name ||
          item.product?.name ||
          `${t.unknownProduct} ${index + 1}`;

        const quantity = Number(
          item.quantity ?? item.qty ?? item.pivot?.quantity ?? 0
        );

        if (quantity <= 0) return;

        const mapKey =
          productId !== null ? `id-${productId}` : `name-${productName}`;

        const existing = soldMap.get(mapKey) || {
          id: productId ?? mapKey,
          name: productName,
          quantitySold: 0,
        };

        existing.quantitySold += quantity;
        soldMap.set(mapKey, existing);
      });
    });

    return [...soldMap.values()]
      .sort((a, b) => b.quantitySold - a.quantitySold)
      .slice(0, 5);
  }, [activeRevenueOrders]);

  const _recentCustomers = useMemo(() => {
    const seen = new Set();

    return [...orders]
      .reverse()
      .filter((order) => {
        const key = `${order.customer_name || ""}-${order.customer_phone || ""}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 5);
  }, [orders]);

  const inStockCount = useMemo(() => {
    return products.filter((product) => getProductStockStatusKey(product) === "in").length;
  }, [products]);

  const outOfStockCount = useMemo(() => {
    return products.filter((product) => getProductStockStatusKey(product) === "out").length;
  }, [products]);

  const averageOrderValue = useMemo(() => {
    if (!activeRevenueOrders.length) return 0;
    return totalRevenue / activeRevenueOrders.length;
  }, [activeRevenueOrders, totalRevenue]);

  const pendingOrdersCount = useMemo(() => {
    return orders.filter((order) => (order.status || "pending") === "pending")
      .length;
  }, [orders]);

  const completedOrdersCount = useMemo(() => {
    return orders.filter((order) => order.status === "completed").length;
  }, [orders]);

  const cancelledOrdersCount = useMemo(() => {
    return orders.filter((order) => order.status === "cancelled").length;
  }, [orders]);

  const uncheckedOrdersCount = useMemo(() => {
    return orders.filter((order) => !order.is_checked).length;
  }, [orders]);

  const _actionNeededOrders = useMemo(() => {
    return [...orders]
      .filter((order) => !order.is_checked || (order.status || "pending") === "pending")
      .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
      .slice(0, 5);
  }, [orders]);

  const monthlyComparison = useMemo(() => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    const lastMonthDate = new Date(currentYear, currentMonth - 1, 1);
    const lastMonth = lastMonthDate.getMonth();
    const lastMonthYear = lastMonthDate.getFullYear();

    let thisMonthRevenue = 0;
    let lastMonthRevenue = 0;
    let thisMonthOrders = 0;
    let lastMonthOrders = 0;

    activeRevenueOrders.forEach((order) => {
      if (!order.created_at) return;

      const date = new Date(order.created_at);
      if (Number.isNaN(date.getTime())) return;

      const amount = Number(order.total_amount || 0);
      const orderMonth = date.getMonth();
      const orderYear = date.getFullYear();

      if (orderMonth === currentMonth && orderYear === currentYear) {
        thisMonthRevenue += amount;
        thisMonthOrders += 1;
      }

      if (orderMonth === lastMonth && orderYear === lastMonthYear) {
        lastMonthRevenue += amount;
        lastMonthOrders += 1;
      }
    });

    const revenueChange =
      lastMonthRevenue === 0
        ? thisMonthRevenue > 0
          ? 100
          : 0
        : ((thisMonthRevenue - lastMonthRevenue) / lastMonthRevenue) * 100;

    const ordersChange =
      lastMonthOrders === 0
        ? thisMonthOrders > 0
          ? 100
          : 0
        : ((thisMonthOrders - lastMonthOrders) / lastMonthOrders) * 100;

    return {
      thisMonthRevenue,
      lastMonthRevenue,
      thisMonthOrders,
      lastMonthOrders,
      revenueChange,
      ordersChange,
    };
  }, [activeRevenueOrders]);

  const monthlyData = useMemo(() => {
    const months = Array(12).fill(0);
    const orderCounts = Array(12).fill(0);

    activeRevenueOrders.forEach((order) => {
      if (!order.created_at) return;

      const date = new Date(order.created_at);
      if (Number.isNaN(date.getTime())) return;

      const month = date.getMonth();
      months[month] += Number(order.total_amount || 0);
      orderCounts[month] += 1;
    });

    return {
      revenue: months,
      orders: orderCounts,
    };
  }, [activeRevenueOrders]);

  const recentOrders = [...orders].sort((a, b) => {
    const aTime = new Date(a.created_at || 0).getTime();
    const bTime = new Date(b.created_at || 0).getTime();
    return bTime - aTime;
  });
  const reversedRevenueOrders = [...activeRevenueOrders].reverse();

  const displayedOrders = recentOrders
    .filter((order) =>
      (order.customer_name || "").toLowerCase().includes(search.toLowerCase())
    )
    .filter((order) => (selectedOrderId ? order.id === selectedOrderId : true))
    .slice(0, selectedOrderId ? recentOrders.length : 5);

  const _salesByOrderChart = {
    labels: reversedRevenueOrders.map((order) => `${t.orderNumber} #${order.id}`),
    datasets: [
      {
        label: t.revenue,
        data: reversedRevenueOrders.map((order) => Number(order.total_amount || 0)),
        backgroundColor: reversedRevenueOrders.map((order) =>
          selectedOrderId === order.id
            ? "rgba(255, 193, 7, 0.95)"
            : "rgba(13, 110, 253, 0.75)"
        ),
        borderRadius: 8,
      },
    ],
  };

  const _stockByProductChart = {
    labels: products.map((product) => product.name),
    datasets: [
      {
        label: t.stock,
        data: products.map((product) => Number(product.stock || 0)),
        borderColor: "rgba(25, 135, 84, 1)",
        backgroundColor: "rgba(25, 135, 84, 0.2)",
        fill: true,
        tension: 0.35,
      },
    ],
  };

  const stockStatusChart = {
    labels: [t.inStock, t.lowStock, t.outOfStock],
    datasets: [
      {
        data: [inStockCount, lowStockProducts, outOfStockCount],
        backgroundColor: ["rgba(25, 135, 84, 0.9)", "rgba(255, 193, 7, 0.9)", "rgba(220, 53, 69, 0.9)"],
        borderWidth: 1,
      },
    ],
  };

  const _orderStatusChart = {
    labels: [t.pending, t.completed, t.cancelled],
    datasets: [
      {
        data: [pendingOrdersCount, completedOrdersCount, cancelledOrdersCount],
        backgroundColor: [
          "rgba(255, 193, 7, 0.9)",
          "rgba(25, 135, 84, 0.9)",
          "rgba(220, 53, 69, 0.9)",
        ],
        borderWidth: 1,
      },
    ],
  };

  const monthlyChart = {
    labels: [
      t.jan,
      t.feb,
      t.mar,
      t.apr,
      t.may,
      t.jun,
      t.jul,
      t.aug,
      t.sep,
      t.oct,
      t.nov,
      t.dec,
    ],
    datasets: [
      {
        label: t.revenue,
        data: monthlyData.revenue,
        borderColor: "rgba(13,110,253,1)",
        backgroundColor: "rgba(13,110,253,0.2)",
        fill: true,
        tension: 0.4,
      },
      {
        label: t.orders,
        data: monthlyData.orders,
        borderColor: "rgba(25,135,84,1)",
        backgroundColor: "rgba(25,135,84,0.2)",
        fill: true,
        tension: 0.4,
      },
    ],
  };

  const handleOpenInvoice = (orderId) => {
    navigate(`/admin/orders/${orderId}`);
  };

  if (loading) {
    return (
      <div className="admin-dashboard-page dashboard-compact">
        <section className="admin-panel admin-dashboard-state">
          <i className="bi bi-arrow-repeat" aria-hidden="true"></i>
          <span>{t.loadingDashboard}</span>
        </section>
      </div>
    );
  }

  const dashboardKpis = [
    {
      label: t.dashboardCompletedRevenue,
      value: <AnimatedNumber value={totalRevenue} prefix="$" decimals={2} reducedMotion={reducedMotion} />,
      helper: `${t.averageOrder}: $${averageOrderValue.toFixed(2)}`,
      icon: "bi-cash-stack",
      tone: "primary",
      action: () => navigate("/admin/reports"),
    },
    {
      label: t.totalOrders,
      value: <AnimatedNumber value={totalOrders} reducedMotion={reducedMotion} />,
      helper: `${t.pending}: ${pendingOrdersCount} ${t.separator} ${t.completed}: ${completedOrdersCount}`,
      icon: "bi-receipt",
      tone: "success",
      action: () => navigate("/admin/orders"),
    },
    {
      label: t.totalProducts,
      value: <AnimatedNumber value={totalProducts} reducedMotion={reducedMotion} />,
      helper: null,
      icon: "bi-box-seam",
      tone: "neutral",
      action: () => navigate("/admin/products"),
    },
    {
      label: t.totalStock,
      value: <AnimatedNumber value={totalStock} reducedMotion={reducedMotion} />,
      helper: `${t.inStock}: ${inStockCount} ${t.separator} ${t.lowStock}: ${lowStockProducts} ${t.separator} ${t.outOfStock}: ${outOfStockCount}`,
      icon: "bi-boxes",
      tone: "info",
      action: () => navigate("/admin/inventory"),
    },
    {
      label: t.lowStock,
      value: <AnimatedNumber value={lowStockProducts} />,
      helper: t.productsNeedingStock,
      icon: "bi-exclamation-triangle",
      tone: "warning",
      action: () => navigate("/admin/inventory"),
    },
    {
      label: t.outOfStock,
      value: <AnimatedNumber value={outOfStockCount} />,
      helper: t.zeroStockProducts,
      icon: "bi-x-circle",
      tone: "danger",
      action: () => navigate("/admin/inventory"),
    },
    {
      label: t.pendingOrders,
      value: <AnimatedNumber value={pendingOrdersCount} />,
      helper: t.waitingToProcess,
      icon: "bi-hourglass-split",
      tone: "warning",
      action: () => navigate("/admin/orders"),
    },
    {
      label: t.uncheckedOrders,
      value: <AnimatedNumber value={uncheckedOrdersCount} />,
      helper: t.needStaffReview,
      icon: "bi-clipboard-check",
      tone: "danger",
      action: () => navigate("/admin/orders"),
    },
  ];

  const _actionAlerts = [
    {
      label: t.lowStockProducts,
      value: lowStockProducts,
      helper: t.lowStockDashboardHelp,
      icon: "bi-exclamation-triangle",
      tone: "warning",
      actionLabel: t.inventory,
      action: () => navigate("/admin/inventory"),
    },
    {
      label: t.outOfStock,
      value: outOfStockCount,
      helper: t.zeroStockProducts,
      icon: "bi-x-octagon",
      tone: "danger",
      actionLabel: t.inventory,
      action: () => navigate("/admin/inventory"),
    },
    {
      label: t.uncheckedOrders,
      value: uncheckedOrdersCount,
      helper: t.ordersWaitingReview,
      icon: "bi-clipboard-check",
      tone: "primary",
      actionLabel: t.viewAllOrders,
      action: () => navigate("/admin/orders"),
    },
    {
      label: t.pendingOrders,
      value: pendingOrdersCount,
      helper: t.pendingOrdersDashboardHelp,
      icon: "bi-hourglass-split",
      tone: "warning",
      actionLabel: t.viewAllOrders,
      action: () => navigate("/admin/orders"),
    },
  ];

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    animation: reducedMotion ? false : { duration: 450, easing: "easeOutQuart" },
    plugins: {
      tooltip: { ...chartTooltip, callbacks: {
        label: (context) => `${context.dataset.label}: ${context.datasetIndex === 0 ? `$${Number(context.parsed.y).toFixed(2)}` : context.parsed.y}`,
      } },
      legend: {
        labels: {
          color: chartText,
          boxWidth: 12,
          padding: 14,
        },
      },
    },
    scales: {
      x: {
        ticks: {
          color: chartMuted,
          autoSkip: true,
          maxRotation: 0,
        },
        grid: {
          color: chartGrid,
        },
      },
      y: {
        beginAtZero: true,
        ticks: { color: chartMuted },
        grid: {
          color: chartGrid,
        },
      },
    },
  };

  return (
    <div className="admin-dashboard-page dashboard-compact dashboard-motion-ready">
      <section className="admin-dashboard-header">
        <div>
          <h1>{t.dashboard}</h1>
          <small>
            {t.welcomeBack}, {userName} • {t.lastUpdated}:{" "}
            {lastUpdated || t.notUpdatedYet}
          </small>
        </div>

        <div className="admin-dashboard-header-actions">
          <button
            type="button"
            className="btn btn-outline-secondary"
            onClick={() => fetchData(true)}
            disabled={refreshing}
          >
            <i className={`bi bi-arrow-clockwise me-2${refreshing ? " dashboard-refresh-spinning" : ""}`} aria-hidden="true"></i>
            {refreshing ? t.refreshing : t.refreshData}
          </button>
        </div>
      </section>

      <section className="admin-dashboard-kpi-grid">
        {dashboardKpis.slice(0, 4).map((card, index) => (
          <button
            type="button"
            className={`admin-dashboard-kpi ${card.tone}`}
            key={card.icon}
            style={{ "--dashboard-enter-delay": `${index * 50}ms` }}
            onClick={card.action}
          >
            <i className={`bi ${card.icon}`} aria-hidden="true"></i>
            <span>{card.label}</span>
            <strong>{card.value}</strong>
            {card.helper && <small>{card.helper}</small>}
          </button>
        ))}
      </section>

      <div className="dashboard-content-row">
        <div className="dashboard-content-column">
          <section className="admin-panel admin-dashboard-orders-panel dashboard-enter">
            <div className="admin-panel-header">
              <div>
                <h2>{t.recentOrders}</h2>
                <p>{t.dashboardRecentOrdersHelp}</p>
              </div>
              <button type="button" className="btn btn-outline-secondary" onClick={() => navigate("/admin/orders")}>
                <i className="bi bi-receipt me-2" aria-hidden="true"></i>
                {t.viewAllOrders}
              </button>
            </div>

            <div className="admin-dashboard-search-row">
              <input
                type="search"
                className="form-control"
                aria-label={t.searchCustomerPlaceholder}
                placeholder={t.searchCustomerPlaceholder}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {selectedOrderId && (
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  onClick={() => setSelectedOrderId(null)}
                >
                  {t.clearOrderFilter}
                </button>
              )}
            </div>

            {displayedOrders.length === 0 ? (
              <div className="admin-dashboard-state compact">{t.noMatchingOrders}</div>
            ) : (
              <>
                <div className="table-responsive admin-dashboard-orders-table-wrap">
                  <table className="table align-middle admin-dashboard-orders-table mb-0">
                    <thead>
                      <tr>
                        <th>{t.orderNumber}</th>
                        <th>{t.customer}</th>
                        <th>{t.total}</th>
                        <th>{t.status}</th>
                        <th>{t.checkedStatus}</th>
                        <th>{t.date}</th>
                        <th>{t.action}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayedOrders.map((order) => {
                        const status = order.status || "pending";

                        return (
                          <tr key={order.id}>
                            <td>
                              <strong>#{order.id}</strong>
                            </td>
                            <td>
                              <strong>{getOrderCustomerName(order, t)}</strong>
                            </td>
                            <td>${Number(order.total_amount || 0).toFixed(2)}</td>
                            <td>
                              <span
                                className={`badge ${
                                  status === "completed"
                                    ? "bg-success"
                                    : status === "cancelled"
                                    ? "bg-danger"
                                    : "bg-warning text-dark"
                                }`}
                              >
                                {t[status] || status}
                              </span>
                            </td>
                            <td>
                              <span className={`badge ${order.is_checked ? "bg-success" : "bg-secondary"}`}>
                                {order.is_checked ? t.checkedOrder : t.uncheckedOrder}
                              </span>
                            </td>
                            <td>
                              {order.created_at
                                ? new Date(order.created_at).toLocaleString()
                                : t.noDate}
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary"
                                onClick={() => handleOpenInvoice(order.id)}
                              >
                                {t.openInvoice}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="admin-dashboard-order-cards">
                  {displayedOrders.map((order) => {
                    const status = order.status || "pending";

                    return (
                      <article className="admin-dashboard-order-card" key={`card-${order.id}`}>
                        <div className="admin-dashboard-order-card-head">
                          <span>
                            <strong>{t.orderNumber} #{order.id}</strong>
                            <small>{getOrderCustomerName(order, t)}</small>
                          </span>
                          <strong>${Number(order.total_amount || 0).toFixed(2)}</strong>
                        </div>

                        <div className="admin-dashboard-order-card-meta">
                          <span>{order.payment_method || "-"}</span>
                          <span>
                            {order.created_at
                              ? new Date(order.created_at).toLocaleDateString()
                              : t.noDate}
                          </span>
                        </div>

                        <div className="admin-dashboard-order-card-actions">
                          <span
                            className={`badge ${
                              status === "completed"
                                ? "bg-success"
                                : status === "cancelled"
                                ? "bg-danger"
                                : "bg-warning text-dark"
                            }`}
                          >
                            {t[status] || status}
                          </span>
                          <span className={`badge ${order.is_checked ? "bg-success" : "bg-secondary"}`}>
                            {order.is_checked ? t.checkedOrder : t.uncheckedOrder}
                          </span>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            onClick={() => handleOpenInvoice(order.id)}
                          >
                            {t.openInvoice}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </div>

        <div className="dashboard-content-column">
          <section className="admin-panel admin-dashboard-chart-panel dashboard-enter" style={{ "--dashboard-enter-delay": "60ms" }}>
            <div className="admin-panel-header">
              <div>
                <h2>{t.stockStatus}</h2>
                <p>
                  {t.totalProducts}: {totalProducts} {t.separator} {t.totalStock}: {totalStock}
                </p>
              </div>
              <button type="button" className="btn btn-outline-secondary" onClick={() => navigate("/admin/inventory")}>
                {t.inventory}
              </button>
            </div>

            <div className="admin-dashboard-stock-grid">
              <div className="admin-dashboard-doughnut">
                <Doughnut
                  data={stockStatusChart}
                  options={{
                    responsive: true,
                    animation: reducedMotion ? false : { duration: 450, easing: "easeOutQuart" },
                    plugins: {
                      tooltip: chartTooltip,
                      legend: {
                        position: "bottom",
                        labels: { color: chartText, boxWidth: 10, boxHeight: 10, padding: 12, usePointStyle: true },
                      },
                    },
                  }}
                />
              </div>

              <div className="admin-dashboard-stock-list">
                <span>{t.inStock} <strong>{inStockCount}</strong></span>
                <span>{t.lowStock} <strong>{lowStockProducts}</strong></span>
                <span>{t.outOfStock} <strong>{outOfStockCount}</strong></span>
              </div>
            </div>
          </section>
        </div>
      </div>

      <div className="dashboard-content-row dashboard-list-columns">
        <div className="dashboard-content-column">
          <section className="admin-panel admin-dashboard-list-panel dashboard-enter" style={{ "--dashboard-enter-delay": "120ms" }}>
            <div className="admin-panel-header">
              <div>
                <h2>{t.stockAlerts}</h2>
              </div>
              <button type="button" className="btn btn-outline-secondary" onClick={() => navigate("/admin/inventory")}>
                {t.inventory}
              </button>
            </div>

            {stockAlertList.length === 0 ? (
              <div className="admin-dashboard-state compact admin-dashboard-stock-empty"><i className="bi bi-check-circle" aria-hidden="true" />{t.noStockAlerts}</div>
            ) : (
              <div className="admin-dashboard-list">
                {stockAlertList.map(({ key, product, variant, stock, status }) => (
                  <button
                    type="button"
                    className="admin-dashboard-list-row"
                    key={key}
                    onClick={() => navigate("/admin/inventory")}
                  >
                    <span className="admin-dashboard-product-info">
                      {product.image_url && <span className="admin-dashboard-product-thumb">
                        <i className="bi bi-image" aria-hidden="true" />
                        <img src={resolveBackendMediaUrl(product.image_url)} alt="" loading="lazy" onError={(event) => { event.currentTarget.hidden = true; }} />
                      </span>}
                      <span>
                        <strong>{product.name}</strong>
                        {product.product_code && <small>{product.product_code}</small>}
                        {variant && <small>{[variant.color, variant.size, variant.variant_sku].filter(Boolean).join(" / ")}</small>}
                        {!variant && Array.isArray(product.variants) && product.variants.some((item) => item.is_active !== false) && <small>{t.totalStock}</small>}
                      </span>
                    </span>
                    <span
                      className={`badge ${status === "out" ? "bg-danger" : "bg-warning text-dark"}`}
                    >
                      {status === "out" ? t.outOfStock : t.lowStock} · {t.stock}: {stock}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="dashboard-content-column">
          <section className="admin-panel admin-dashboard-list-panel dashboard-enter" style={{ "--dashboard-enter-delay": "180ms" }}>
            <div className="admin-panel-header">
              <div>
                <h2>{t.topSellingProducts}</h2>
              </div>
              <button type="button" className="btn btn-outline-secondary" onClick={() => navigate("/admin/products")}>
                {t.viewProducts}
              </button>
            </div>

            {topSellingProducts.length === 0 ? (
              <div className="admin-dashboard-state compact">{t.noProductSalesData}</div>
            ) : (
              <div className="admin-dashboard-list">
                {topSellingProducts.map((product, index) => (
                  <div className="admin-dashboard-list-row static" key={product.id}>
                    <span className="admin-dashboard-ranked-product">
                      <span className="admin-dashboard-rank">#{index + 1}</span>
                      <strong>{product.name}</strong>
                    </span>
                    <span className="badge admin-dashboard-sold">
                      {t.sold}: {product.quantitySold}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      <section className="admin-panel admin-dashboard-chart-panel dashboard-enter" style={{ "--dashboard-enter-delay": "240ms" }}>
        <div className="admin-panel-header">
          <div>
            <h2>{t.monthlySalesOverview}</h2>
            <p>
              {t.revenueThisMonth}: $
              {monthlyComparison.thisMonthRevenue.toFixed(2)} {t.separator} {t.ordersThisMonth}:{" "}
              {monthlyComparison.thisMonthOrders}
            </p>
          </div>
          <button type="button" className="btn btn-outline-secondary" onClick={() => navigate("/admin/reports")}>
            {t.dashboardViewReports}
          </button>
        </div>

        <div className="admin-dashboard-chart-lg">
          <Line data={monthlyChart} options={chartOptions} />
        </div>
      </section>
    </div>
  );
}

export default Dashboard;
