import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import langData, { getCategoryDisplayName } from "../lang";
import { getOrderCustomerName } from "../utils/orderDisplay";
import "./admin-reports-cleanup.css";
import AdminReportActions from "../components/AdminReportActions";

const REPORTS = [
  { key: "sales_daily", icon: "bi-calendar-day" },
  { key: "sales_monthly", icon: "bi-calendar3" },
  { key: "best_seller", icon: "bi-trophy" },
  { key: "stock", icon: "bi-boxes" },
  { key: "stock_in", icon: "bi-box-arrow-in-down" },
  { key: "customer", icon: "bi-people" },
  { key: "profit", icon: "bi-graph-up-arrow" },
];

const PAGE_SIZE = 10;

const recorderRole = (row) => {
  const role = typeof row.userRole === "string" ? row.userRole.trim().toLowerCase() : "";
  return row.user !== "-" && ["admin", "staff", "customer"].includes(role) ? role : null;
};

const reportLabel = (key, t) =>
  ({
    sales_daily: t.salesDailyReport,
    sales_monthly: t.salesMonthlyReport,
    best_seller: t.bestSellerProduct,
    stock: t.stockReport,
    stock_in: t.purchaseStockInReport,
    customer: t.customerReport,
    profit: t.profitReport,
  }[key] || key);

const reportSelectorLabel = (key, t) =>
  ({
    sales_daily: t.adminReportsDaily,
    sales_monthly: t.adminReportsMonthly,
    best_seller: t.adminReportsBestSeller,
    stock: t.stock,
    stock_in: t.adminReportsStockIn,
    customer: t.customers,
    profit: t.profit,
  }[key]);

// Presentation only: keep existing column values, calculations and sorting.
const numericColumns = new Set([
  "orders", "items", "grossSales", "productDiscounts", "orderDiscounts", "netSales",
  "onlineSales", "walkInSales", "rank", "quantity", "revenue", "stock", "purchaseCost",
  "sellingPrice", "stockValue", "totalCost", "stockBefore", "stockAfter",
  "itemsPurchased", "completedOrders", "totalSpent", "cost", "profit",
]);
const columnClassName = (column) =>
  [column.className, numericColumns.has(column.key) && "report-number",
    column.key === "payments" && "report-payments"].filter(Boolean).join(" ") || undefined;

const getLocale = (lang) => (lang === "KH" ? "km-KH" : lang === "CN" ? "zh-CN" : "en-US");

const formatCurrency = (value) =>
  value === null || value === undefined || Number.isNaN(Number(value))
    ? "-"
    : `$${Number(value).toFixed(2)}`;

const formatNumber = (value) => Number(value || 0).toLocaleString("en-US");

const formatDate = (value, lang) => {
  if (!value) return "-";
  return new Intl.DateTimeFormat(getLocale(lang), {
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(new Date(value));
};

const formatMonth = (key, lang) => {
  if (!key) return "-";
  const [year, month] = key.split("-");
  return new Intl.DateTimeFormat(getLocale(lang), {
    year: "numeric",
    month: "long",
  }).format(new Date(Number(year), Number(month) - 1, 1));
};

const getShopDateParts = (value) => {
  if (!value) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Phnom_Penh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));

  return {
    year: parts.find((part) => part.type === "year")?.value,
    month: parts.find((part) => part.type === "month")?.value,
    day: parts.find((part) => part.type === "day")?.value,
  };
};

const dateKey = (value) => {
  const parts = getShopDateParts(value);
  return parts ? `${parts.year}-${parts.month}-${parts.day}` : "";
};

const monthKey = (value) => {
  const parts = getShopDateParts(value);
  return parts ? `${parts.year}-${parts.month}` : "";
};

const getOrderItems = (order) => {
  if (Array.isArray(order?.items)) return order.items;
  if (Array.isArray(order?.products)) return order.products;
  return [];
};

const normalize = (value) => String(value || "").toLowerCase();

const getProductVariants = (product) => (Array.isArray(product?.variants) ? product.variants : []);

const getVariantLabel = (variant, t) => {
  if (!variant) return t.productLevelStock;
  const parts = [variant.variant_sku, variant.color, variant.size].filter(Boolean);
  return parts.length > 0 ? parts.join(" / ") : t.defaultVariant;
};

const getPaymentMethodLabel = (method, t) => {
  const normalized = String(method || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

  if (["cash", "cod", "cash_on_delivery"].includes(normalized) || normalized.includes("cash")) {
    return t.paymentCash || t.cashOnDelivery || method || "-";
  }

  if (normalized === "aba") return t.paymentAba || "ABA";
  if (normalized === "acleda") return t.paymentAcleda || "ACLEDA";
  if (normalized === "khqr") return t.paymentKhqr || "KHQR";
  if (["direct_bank_transfer", "bank_transfer"].includes(normalized) || normalized.includes("bank_transfer")) {
    return t.directBankTransfer || method || "-";
  }

  return method || "-";
};

const isWalkInOrder = (order) => order?.order_type === "walk_in";

const getOrderItemsTotal = (order) =>
  getOrderItems(order).reduce(
    (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0),
    0
  );

const getOrderProductDiscount = (order) =>
  getOrderItems(order).reduce(
    (sum, item) => sum + Number(item.line_discount_amount || 0),
    0
  );

const getOrderGrossSales = (order) =>
  getOrderItems(order).reduce((sum, item) => {
    const quantity = Number(item.quantity || 0);
    const originalUnitPrice =
      item.original_unit_price === null || item.original_unit_price === undefined
        ? Number(item.price || 0)
        : Number(item.original_unit_price || 0);

    return sum + originalUnitPrice * quantity;
  }, 0);

const getOrderLevelDiscount = (order) => Number(order.discount_amount || 0);

const getOrderNetSales = (order) =>
  Math.max(0, Number(order.subtotal_amount ?? getOrderItemsTotal(order) ?? 0) - getOrderLevelDiscount(order));

const resolveItemVariant = (item, product) => {
  if (item?.variant) return item.variant;
  if (!item?.product_variant_id || !product) return null;

  return getProductVariants(product).find(
    (variant) => String(variant.id) === String(item.product_variant_id)
  );
};

const getVariantStockRows = (product, t) => {
  const variants = getProductVariants(product);

  if (variants.length === 0) {
    const purchaseCost =
      product.purchase_cost === null || product.purchase_cost === undefined
        ? null
        : Number(product.purchase_cost);
    const stock = Number(product.stock || 0);

    return [
      {
        id: `product-${product.id}`,
        productId: product.id,
        product: product.name,
        sku: product.product_code || "-",
        category: getCategoryDisplayName(product.category?.name, t) || "-",
        variantSku: t.productLevelStock,
        color: "-",
        size: "-",
        sizeType: "-",
        stock,
        status: getStockStatus(stock, t, product.low_stock_threshold ?? 5),
        purchaseCost,
        sellingPrice: product.selling_price,
        stockValue: purchaseCost === null ? null : stock * purchaseCost,
        active: t.productLevelStock,
      },
    ];
  }

  return variants.map((variant) => {
    const stock = Number(variant.stock_quantity || 0);
    const purchaseCost =
      variant.purchase_cost === null || variant.purchase_cost === undefined
        ? product.purchase_cost === null || product.purchase_cost === undefined
          ? null
          : Number(product.purchase_cost)
        : Number(variant.purchase_cost);

    return {
      id: `variant-${variant.id}`,
      productId: product.id,
      product: product.name,
      sku: product.product_code || "-",
      category: getCategoryDisplayName(product.category?.name, t) || "-",
      variantSku: variant.variant_sku || t.defaultVariant,
      color: variant.color || "-",
      size: variant.size || "-",
      sizeType: variant.size_type || "-",
      stock,
      status: getStockStatus(stock, t, variant.low_stock_threshold ?? product.low_stock_threshold ?? 5),
      purchaseCost,
      sellingPrice: variant.selling_price ?? product.selling_price,
      stockValue: purchaseCost === null ? null : stock * purchaseCost,
      active: variant.is_active === false ? t.inactiveVariant : t.activeVariant,
    };
  });
};

const inDateRange = (value, dateFrom, dateTo) => {
  if (!value) return true;
  const key = dateKey(value);
  if (dateFrom && key < dateFrom) return false;
  if (dateTo && key > dateTo) return false;
  return true;
};

const getStockStatus = (stock, t, threshold = 5) => {
  const value = Number(stock || 0);
  if (value <= 0) return t.outOfStock;
  if (value <= Number(threshold ?? 5)) return t.lowStock;
  return t.inStock;
};

const aggregateByKey = (items, getKey, initialValue, reducer) => {
  const map = new Map();
  items.forEach((item) => {
    const key = getKey(item);
    if (!map.has(key)) map.set(key, initialValue(item, key));
    reducer(map.get(key), item);
  });
  return Array.from(map.values());
};

function AdminReports({ lang }) {
  const t = langData[lang] || langData.EN;
  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeReport, setActiveReport] = useState("sales_daily");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortKey, setSortKey] = useState("");
  const [sortDirection, setSortDirection] = useState("desc");
  const [page, setPage] = useState(1);

  const fetchReportsData = async () => {
    try {
      setLoading(true);
      setError("");
      const [ordersRes, productsRes, categoriesRes, customersRes, movementsRes] = await Promise.all([
        axios.get("/orders"),
        axios.get("/products"),
        axios.get("/categories"),
        axios.get("/admin/customers"),
        axios.get("/admin/stock-movements"),
      ]);

      setOrders(Array.isArray(ordersRes.data) ? ordersRes.data : []);
      setProducts(Array.isArray(productsRes.data) ? productsRes.data : []);
      setCategories(Array.isArray(categoriesRes.data) ? categoriesRes.data : []);
      setCustomers(Array.isArray(customersRes.data) ? customersRes.data : []);
      setMovements(Array.isArray(movementsRes.data) ? movementsRes.data : []);
    } catch (err) {
      console.error(err);
      setError(t.failedToLoadReports);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReportsData();
  }, []);

  useEffect(() => {
    setPage(1);
    setSortKey("");
    setSortDirection("desc");
  }, [activeReport, dateFrom, dateTo, search, categoryFilter, statusFilter]);

  const productMap = useMemo(
    () => new Map(products.map((product) => [String(product.id), product])),
    [products]
  );

  const orderMap = useMemo(
    () => new Map(orders.map((order) => [String(order.id), order])),
    [orders]
  );

  const filteredOrders = useMemo(
    () =>
      orders.filter((order) => {
        const statusMatch = statusFilter === "all" || (order.status || "pending") === statusFilter;
        const dateMatch = inDateRange(order.created_at, dateFrom, dateTo);
        const searchValue = normalize(
          `${order.id} ${order.customer_name} ${order.customer_phone} ${order.payment_method}`
        );
        return statusMatch && dateMatch && searchValue.includes(normalize(search));
      }),
    [orders, dateFrom, dateTo, search, statusFilter]
  );

  const completedOrders = useMemo(
    () => filteredOrders.filter((order) => (order.status || "pending") === "completed"),
    [filteredOrders]
  );

  const completedOrdersForItems = useMemo(
    () =>
      orders.filter(
        (order) => (order.status || "pending") === "completed" && inDateRange(order.created_at, dateFrom, dateTo)
      ),
    [orders, dateFrom, dateTo]
  );

  const customerReportOrders = useMemo(
    () =>
      orders.filter((order) => {
        const statusMatch = statusFilter === "all" || (order.status || "pending") === statusFilter;
        return statusMatch && inDateRange(order.created_at, dateFrom, dateTo);
      }),
    [orders, statusFilter, dateFrom, dateTo]
  );

  const filteredProducts = useMemo(
    () =>
      products.filter((product) => {
        const matchesCategory = categoryFilter === "all" || String(product.category_id) === String(categoryFilter);
        const searchValue = normalize(
          `${product.name} ${product.product_code || ""} ${product.category?.name || ""} ${getCategoryDisplayName(
            product.category?.name,
            t
          ) || ""}`
        );
        return matchesCategory && searchValue.includes(normalize(search));
      }),
    [products, categoryFilter, search, t]
  );

  const filteredMovements = useMemo(
    () =>
      movements.filter((movement) => {
        const product = productMap.get(String(movement.product_id));
        const matchesCategory =
          categoryFilter === "all" || String(product?.category_id || "") === String(categoryFilter);
        const dateMatch = inDateRange(movement.created_at, dateFrom, dateTo);
        const searchValue = normalize(
          `${movement.product_name} ${movement.product_sku} ${movement.variant?.variant_sku || ""} ${
            movement.variant?.color || ""
          } ${movement.variant?.size || ""} ${movement.user_name}`
        );
        return matchesCategory && dateMatch && searchValue.includes(normalize(search));
      }),
    [movements, productMap, categoryFilter, dateFrom, dateTo, search]
  );

  const reportRows = useMemo(() => {
    if (activeReport === "sales_daily") {
      return aggregateByKey(
        completedOrders,
        (order) => dateKey(order.created_at),
        (order, key) => ({
          id: key,
          date: key,
          orders: 0,
          grossSales: 0,
          productDiscounts: 0,
          orderDiscounts: 0,
          netSales: 0,
          onlineSales: 0,
          walkInSales: 0,
          revenue: 0,
          items: 0,
          payments: new Map(),
        }),
        (row, order) => {
          row.orders += 1;
          row.grossSales += getOrderGrossSales(order);
          row.productDiscounts += getOrderProductDiscount(order);
          row.orderDiscounts += getOrderLevelDiscount(order);
          row.netSales += getOrderNetSales(order);
          if (isWalkInOrder(order)) {
            row.walkInSales += getOrderNetSales(order);
          } else {
            row.onlineSales += getOrderNetSales(order);
          }
          row.revenue += getOrderNetSales(order);
          row.items += getOrderItems(order).reduce((sum, item) => sum + Number(item.quantity || 0), 0);
          if (order.payment_method) {
            const label = getPaymentMethodLabel(order.payment_method, t);
            row.payments.set(label, (row.payments.get(label) || 0) + 1);
          }
        }
      ).map((row) => ({
        ...row,
        payments: Array.from(row.payments)
          .map(([method, count]) => `${method}: ${count}`)
          .join(", ") || "-",
      }));
    }

    if (activeReport === "sales_monthly") {
      return aggregateByKey(
        completedOrders,
        (order) => monthKey(order.created_at),
        (order, key) => ({
          id: key,
          month: key,
          orders: 0,
          grossSales: 0,
          productDiscounts: 0,
          orderDiscounts: 0,
          netSales: 0,
          onlineSales: 0,
          walkInSales: 0,
          revenue: 0,
          items: 0,
          payments: new Map(),
        }),
        (row, order) => {
          row.orders += 1;
          row.grossSales += getOrderGrossSales(order);
          row.productDiscounts += getOrderProductDiscount(order);
          row.orderDiscounts += getOrderLevelDiscount(order);
          row.netSales += getOrderNetSales(order);
          if (isWalkInOrder(order)) {
            row.walkInSales += getOrderNetSales(order);
          } else {
            row.onlineSales += getOrderNetSales(order);
          }
          row.revenue += getOrderNetSales(order);
          row.items += getOrderItems(order).reduce((sum, item) => sum + Number(item.quantity || 0), 0);
          if (order.payment_method) {
            const label = getPaymentMethodLabel(order.payment_method, t);
            row.payments.set(label, (row.payments.get(label) || 0) + 1);
          }
        }
      ).map((row) => ({
        ...row,
        payments: Array.from(row.payments)
          .map(([method, count]) => `${method}: ${count}`)
          .join(", ") || "-",
      }));
    }

    if (activeReport === "best_seller") {
      const items = completedOrdersForItems
        .flatMap((order) =>
          getOrderItems(order).map((item) => ({ ...item, order_id: order.id, created_at: order.created_at }))
        )
        .filter((item) => {
          const product = productMap.get(String(item.product_id));
          const matchesCategory =
            categoryFilter === "all" || String(product?.category_id || "") === String(categoryFilter);
          const translatedCategory = getCategoryDisplayName(product?.category?.name, t) || "";
          const searchValue = normalize(
            `${item.product_name} ${item.product_code} ${product?.name || ""} ${product?.product_code || ""} ${
              product?.category?.name || ""
            } ${translatedCategory} ${item.variant?.variant_sku || ""} ${item.variant?.color || ""} ${
              item.variant?.size || ""
            }`
          );
          return matchesCategory && searchValue.includes(normalize(search));
        });
      return aggregateByKey(
        items,
        (item) => String(item.product_id),
        (item, key) => {
          const product = productMap.get(String(item.product_id));
          return {
            id: key,
            product: item.product_name || product?.name || "-",
            sku: item.product_code || product?.product_code || "-",
            category: getCategoryDisplayName(product?.category?.name, t) || "-",
            quantity: 0,
            revenue: 0,
            orders: new Set(),
          };
        },
        (row, item) => {
          row.quantity += Number(item.quantity || 0);
          row.revenue += Number(item.price || 0) * Number(item.quantity || 0);
          row.orders.add(item.order_id);
        }
      )
        .map((row) => ({ ...row, orders: row.orders.size }))
        .sort((a, b) => b.quantity - a.quantity)
        .map((row, index) => ({ ...row, rank: index + 1 }));
    }

    if (activeReport === "stock") {
      return filteredProducts.flatMap((product) => getVariantStockRows(product, t));
    }

    if (activeReport === "stock_in") {
      return filteredMovements
        .filter((movement) => ["initial_stock", "add_stock"].includes(movement.type))
        .map((movement) => {
          const product = productMap.get(String(movement.product_id));
          const quantity = Math.max(0, Number(movement.quantity_change || 0));
          const purchaseCost =
            movement.purchase_cost === null || movement.purchase_cost === undefined
              ? null
              : Number(movement.purchase_cost);
          return {
            id: movement.id,
            date: movement.created_at,
            product: movement.product_name || product?.name || "-",
            sku: movement.product_sku || product?.product_code || "-",
            category: getCategoryDisplayName(product?.category?.name, t) || "-",
            variantSku:
              movement.variant?.variant_sku ||
              (movement.product_variant_id ? t.defaultVariant : t.productLevelStock),
            color: movement.variant?.color || "-",
            size: movement.variant?.size || "-",
            quantity,
            purchaseCost,
            totalCost: purchaseCost === null ? null : purchaseCost * quantity,
            stockBefore: movement.stock_before,
            stockAfter: movement.stock_after,
            user: movement.user_name || "-",
            userRole: movement.user_role,
            note: movement.note || "-",
          };
        });
    }

    if (activeReport === "customer") {
      const customerProfiles = new Map(
        customers.map((customer) => [String(customer.user?.id || customer.user_id || customer.id), customer])
      );

      return aggregateByKey(
        customerReportOrders,
        (order) => String(order.user_id || order.customer_email || order.customer_phone || order.customer_name || order.id),
        (order, key) => {
          const profile = customerProfiles.get(String(order.user_id || ""));

          return {
            id: key,
            customer: profile?.user?.name || getOrderCustomerName(order, t) || "-",
            email: profile?.user?.email || order.customer_email || "-",
            phone: profile?.phone || order.customer_phone || "-",
            orders: 0,
            itemsPurchased: 0,
            completedOrders: 0,
            totalSpent: 0,
            lastOrder: null,
          };
        },
        (row, order) => {
          row.orders += 1;
          if (!row.lastOrder || new Date(order.created_at || 0) > new Date(row.lastOrder || 0)) {
            row.lastOrder = order.created_at;
          }

          if (order.status === "completed") {
            row.completedOrders += 1;
            row.itemsPurchased += getOrderItems(order).reduce(
              (itemSum, item) => itemSum + Number(item.quantity || 0),
              0
            );
            row.totalSpent += Number(order.total_amount || 0);
          }
        }
      )
        .filter((row) => normalize(`${row.customer} ${row.email} ${row.phone}`).includes(normalize(search)));
    }

    if (activeReport === "profit") {
      return filteredMovements
        .filter((movement) => movement.type === "sale")
        .map((movement) => {
          const order = orderMap.get(String(movement.order_id));
          const orderItem = getOrderItems(order).find(
            (item) =>
              String(item.product_id) === String(movement.product_id) &&
              String(item.product_variant_id || "") === String(movement.product_variant_id || "")
          );
          const product = productMap.get(String(movement.product_id));
          const itemVariant = resolveItemVariant(orderItem, product);
          const quantity = Math.abs(Number(movement.quantity_change || 0));
          const purchaseCost =
            !movement.product_variant_id || movement.purchase_cost === null || movement.purchase_cost === undefined
              ? null
              : Number(movement.purchase_cost);
          const sellingPrice = orderItem ? Number(orderItem.price || 0) : null;
          const reliable = Boolean(
            movement.product_variant_id &&
              orderItem?.product_variant_id &&
              purchaseCost !== null &&
              sellingPrice !== null
          );
          return {
            id: movement.id,
            date: movement.created_at,
            order: movement.order_id ? `#${movement.order_id}` : "-",
            product: movement.product_name || "-",
            variantSku: getVariantLabel(itemVariant || movement.variant, t),
            quantity,
            revenue: reliable ? sellingPrice * quantity : null,
            cost: reliable ? purchaseCost * quantity : null,
            profit: reliable ? (sellingPrice - purchaseCost) * quantity : null,
            reliability: reliable ? t.reliable : t.notAvailable,
          };
        });
    }

    return [];
  }, [
    activeReport,
    completedOrders,
    completedOrdersForItems,
    filteredProducts,
    filteredMovements,
    customers,
    customerReportOrders,
    orderMap,
    productMap,
    categoryFilter,
    search,
    t,
  ]);

  const columns = useMemo(() => {
    const common = {
      sales_daily: [
        { key: "date", label: t.date, render: (row) => formatDate(row.date, lang) },
        { key: "orders", label: t.orders },
        { key: "items", label: t.productsSold },
        { key: "grossSales", label: t.grossSales, className: "report-money report-money-gross", render: (row) => formatCurrency(row.grossSales) },
        { key: "productDiscounts", label: t.productDiscounts, className: "report-money report-money-discount", render: (row) => formatCurrency(row.productDiscounts) },
        { key: "orderDiscounts", label: t.orderDiscounts, className: "report-money report-money-discount", render: (row) => formatCurrency(row.orderDiscounts) },
        { key: "netSales", label: t.netSales, className: "report-money report-money-net", render: (row) => formatCurrency(row.netSales) },
        { key: "onlineSales", label: t.onlineSales, className: "report-money", render: (row) => formatCurrency(row.onlineSales) },
        { key: "walkInSales", label: t.walkInSales, className: "report-money", render: (row) => formatCurrency(row.walkInSales) },
        { key: "payments", label: t.paymentMethodSummary },
      ],
      sales_monthly: [
        { key: "month", label: t.month, render: (row) => formatMonth(row.month, lang) },
        { key: "orders", label: t.orders },
        { key: "items", label: t.productsSold },
        { key: "grossSales", label: t.grossSales, className: "report-money report-money-gross", render: (row) => formatCurrency(row.grossSales) },
        { key: "productDiscounts", label: t.productDiscounts, className: "report-money report-money-discount", render: (row) => formatCurrency(row.productDiscounts) },
        { key: "orderDiscounts", label: t.orderDiscounts, className: "report-money report-money-discount", render: (row) => formatCurrency(row.orderDiscounts) },
        { key: "netSales", label: t.netSales, className: "report-money report-money-net", render: (row) => formatCurrency(row.netSales) },
        { key: "onlineSales", label: t.onlineSales, className: "report-money", render: (row) => formatCurrency(row.onlineSales) },
        { key: "walkInSales", label: t.walkInSales, className: "report-money", render: (row) => formatCurrency(row.walkInSales) },
        { key: "payments", label: t.paymentMethodSummary },
      ],
      best_seller: [
        { key: "rank", label: t.rank },
        { key: "product", label: t.product },
        { key: "sku", label: t.sku },
        { key: "category", label: t.category },
        { key: "quantity", label: t.quantitySold },
        { key: "orders", label: t.orders },
        { key: "revenue", label: t.revenue, render: (row) => formatCurrency(row.revenue) },
      ],
      stock: [
        { key: "product", label: t.product },
        { key: "sku", label: t.sku },
        { key: "category", label: t.category },
        { key: "variantSku", label: t.variantSku },
        { key: "color", label: t.color },
        { key: "size", label: t.size },
        { key: "stock", label: t.stock },
        { key: "status", label: t.status },
        { key: "purchaseCost", label: t.purchaseCost, render: (row) => formatCurrency(row.purchaseCost) },
        { key: "sellingPrice", label: t.sellingPrice, render: (row) => formatCurrency(row.sellingPrice) },
        { key: "stockValue", label: t.stockValue, render: (row) => formatCurrency(row.stockValue) },
        { key: "active", label: t.visibility },
      ],
      stock_in: [
        { key: "date", label: t.date, render: (row) => formatDate(row.date, lang) },
        { key: "product", label: t.product },
        { key: "category", label: t.category },
        { key: "variantSku", label: t.variantSku },
        { key: "color", label: t.color },
        { key: "size", label: t.size },
        { key: "quantity", label: t.quantityAdded },
        { key: "purchaseCost", label: t.purchaseCost, render: (row) => formatCurrency(row.purchaseCost) },
        { key: "totalCost", label: t.totalPurchaseCost, render: (row) => formatCurrency(row.totalCost) },
        { key: "stockBefore", label: t.stockBefore },
        { key: "stockAfter", label: t.stockAfter },
        {
          key: "user", label: t.recordedBy,
          render: (row) => {
            const role = recorderRole(row);
            return <span className="report-recorder">{row.user}{role && <span className={`admin-users-role-badge ${role}`}>{t[role]}</span>}</span>;
          },
          exportValue: (row) => {
            const role = recorderRole(row);
            return role ? `${row.user} (${t[role]})` : row.user;
          },
        },
        { key: "note", label: t.notes },
      ],
      customer: [
        { key: "customer", label: t.customer },
        { key: "email", label: t.email },
        { key: "phone", label: t.phone },
        { key: "orders", label: t.orders },
        { key: "itemsPurchased", label: t.itemsPurchased },
        { key: "completedOrders", label: t.completedOrders },
        { key: "totalSpent", label: t.totalSpent, render: (row) => formatCurrency(row.totalSpent) },
        { key: "lastOrder", label: t.lastOrder, render: (row) => formatDate(row.lastOrder, lang) },
      ],
      profit: [
        { key: "date", label: t.date, render: (row) => formatDate(row.date, lang) },
        { key: "order", label: t.order },
        { key: "product", label: t.product },
        { key: "variantSku", label: t.variantSku },
        { key: "quantity", label: t.quantitySold },
        { key: "revenue", label: t.revenue, render: (row) => (row.revenue === null ? t.notAvailable : formatCurrency(row.revenue)) },
        { key: "cost", label: t.cost, render: (row) => (row.cost === null ? t.notAvailable : formatCurrency(row.cost)) },
        { key: "profit", label: t.profit, render: (row) => (row.profit === null ? t.notAvailable : formatCurrency(row.profit)) },
        { key: "reliability", label: t.reliability },
      ],
    };
    return common[activeReport] || [];
  }, [activeReport, lang, t]);

  const sortedRows = useMemo(() => {
    const defaultSortKey = activeReport === "best_seller" ? "quantity" : columns[0]?.key || "id";
    const key = sortKey || defaultSortKey;
    return [...reportRows].sort((a, b) => {
      const aValue = a[key] ?? "";
      const bValue = b[key] ?? "";
      const compare =
        typeof aValue === "number" && typeof bValue === "number"
          ? aValue - bValue
          : String(aValue).localeCompare(String(bValue));
      return sortDirection === "asc" ? compare : -compare;
    });
  }, [reportRows, sortKey, sortDirection, columns, activeReport]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / PAGE_SIZE));
  const paginatedRows = sortedRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const summaries = useMemo(() => {
    const sum = (key) => reportRows.reduce((total, row) => total + Number(row[key] || 0), 0);
    const reliableRows = reportRows.filter((row) => row.reliability === t.reliable);
    const unavailableRows = reportRows.filter((row) => row.reliability === t.notAvailable);

    if (["sales_daily", "sales_monthly"].includes(activeReport)) {
      return [
        { label: t.orders, value: formatNumber(sum("orders")), icon: "bi-receipt" },
        { label: t.grossSales, value: formatCurrency(sum("grossSales")), icon: "bi-cash-stack" },
        { label: t.netSales, value: formatCurrency(sum("netSales")), icon: "bi-wallet2" },
        { label: t.itemsSold, value: formatNumber(sum("items")), icon: "bi-box" },
      ];
    }

    if (activeReport === "best_seller") {
      return [
        { label: t.products, value: formatNumber(reportRows.length), icon: "bi-box-seam" },
        { label: t.unitsSold, value: formatNumber(sum("quantity")), icon: "bi-trophy" },
        { label: t.orders, value: formatNumber(sum("orders")), icon: "bi-receipt" },
        { label: t.revenue, value: formatCurrency(sum("revenue")), icon: "bi-cash-stack" },
      ];
    }

    if (activeReport === "stock") {
      return [
        { label: t.stockItems, value: formatNumber(reportRows.length), icon: "bi-box-seam" },
        { label: t.totalStock, value: formatNumber(sum("stock")), icon: "bi-boxes" },
        { label: t.stockValue, value: formatCurrency(sum("stockValue")), icon: "bi-wallet2" },
        {
          label: t.lowOrOutOfStock,
          value: formatNumber(reportRows.filter((row) => row.status === t.lowStock || row.status === t.outOfStock).length),
          icon: "bi-exclamation-triangle",
        },
      ];
    }

    if (activeReport === "stock_in") {
      return [
        { label: t.stockInRecords, value: formatNumber(reportRows.length), icon: "bi-box-arrow-in-down" },
        { label: t.quantityAdded, value: formatNumber(sum("quantity")), icon: "bi-plus-circle" },
        { label: t.totalPurchaseCost, value: formatCurrency(sum("totalCost")), icon: "bi-cash-stack" },
        { label: t.reportRows, value: formatNumber(reportRows.length), icon: "bi-table" },
      ];
    }

    if (activeReport === "customer") {
      return [
        { label: t.customers, value: formatNumber(reportRows.length), icon: "bi-people" },
        { label: t.orders, value: formatNumber(sum("orders")), icon: "bi-receipt" },
        { label: t.completedOrders, value: formatNumber(sum("completedOrders")), icon: "bi-check2-circle" },
        { label: t.revenue, value: formatCurrency(sum("totalSpent")), icon: "bi-cash-stack" },
      ];
    }

    if (activeReport === "profit") {
      return [
        { label: t.revenue, value: formatCurrency(reliableRows.reduce((total, row) => total + Number(row.revenue || 0), 0)), icon: "bi-cash-stack" },
        { label: t.cost, value: formatCurrency(reliableRows.reduce((total, row) => total + Number(row.cost || 0), 0)), icon: "bi-wallet2" },
        { label: t.profit, value: formatCurrency(reliableRows.reduce((total, row) => total + Number(row.profit || 0), 0)), icon: "bi-graph-up" },
        { label: t.unavailableRecords, value: formatNumber(unavailableRows.length), icon: "bi-exclamation-circle" },
      ];
    }

    return [{ label: t.reportRows, value: formatNumber(reportRows.length), icon: "bi-table" }];
  }, [activeReport, reportRows, t]);

  const handleSort = (key) => {
    if (sortKey === key) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(key);
    setSortDirection("desc");
  };

  const clearFilters = () => {
    setDateFrom("");
    setDateTo("");
    setSearch("");
    setCategoryFilter("all");
    setStatusFilter("all");
  };

  const showCategoryFilter = ["best_seller", "stock", "stock_in", "profit"].includes(activeReport);
  const showStatusFilter = ["sales_daily", "sales_monthly", "customer"].includes(activeReport);
  const showDateFilter = activeReport !== "stock";

  const mobileColumns = useMemo(() => {
    const keysByReport = {
      sales_daily: ["date", "orders", "items", "grossSales", "productDiscounts", "orderDiscounts", "netSales", "onlineSales", "walkInSales", "payments"],
      sales_monthly: ["month", "orders", "items", "grossSales", "productDiscounts", "orderDiscounts", "netSales", "onlineSales", "walkInSales", "payments"],
      best_seller: ["rank", "product", "sku", "category", "quantity", "orders", "revenue"],
      stock: ["product", "variantSku", "color", "size", "stock", "status", "purchaseCost", "stockValue", "active"],
      stock_in: [
        "date",
        "product",
        "variantSku",
        "color",
        "size",
        "quantity",
        "purchaseCost",
        "totalCost",
        "stockBefore",
        "stockAfter",
        "user",
        "note",
      ],
      customer: ["customer", "email", "phone", "orders", "itemsPurchased", "completedOrders", "totalSpent", "lastOrder"],
      profit: ["date", "order", "product", "variantSku", "quantity", "revenue", "cost", "profit", "reliability"],
    };
    const keys = keysByReport[activeReport] || columns.map((column) => column.key);
    return keys.map((key) => columns.find((column) => column.key === key)).filter(Boolean);
  }, [activeReport, columns]);

  if (loading) {
    return (
      <div className="admin-reports-page reports-cleanup">
        <section className="admin-panel admin-dashboard-state">{t.loadingReports}</section>
      </div>
    );
  }

  return (
    <div className="admin-reports-page reports-cleanup">
      <section className="admin-reports-header">
        <div>
          <h1>{t.reports}</h1>
        </div>
        <button type="button" className="btn btn-outline-primary" onClick={fetchReportsData}>
          <i className="bi bi-arrow-clockwise me-2" aria-hidden="true"></i>
          {t.refreshData}
        </button>
      </section>

      {error && <section className="admin-panel admin-dashboard-state">{error}</section>}

      <nav className="admin-reports-nav" aria-label={t.reports}>
        {REPORTS.map((report) => (
          <button
            type="button"
            key={report.key}
            className={`admin-reports-nav-btn ${activeReport === report.key ? "active" : ""}`}
            aria-pressed={activeReport === report.key}
            onClick={() => setActiveReport(report.key)}
          >
            <i className={`bi ${report.icon}`} aria-hidden="true"></i>
            {reportSelectorLabel(report.key, t)}
          </button>
        ))}
      </nav>

      <section className="admin-panel admin-reports-filter-panel">
        <div className="admin-reports-filter-grid">
          <label>
            <span>{t.search}</span>
            <input
              type="search"
              className="form-control"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t.searchReportsPlaceholder}
            />
          </label>

          {showDateFilter && (
            <>
              <label>
                <span>{t.dateFrom}</span>
                <input
                  type="date"
                  className="form-control"
                  value={dateFrom}
                  onChange={(event) => setDateFrom(event.target.value)}
                />
              </label>
              <label>
                <span>{t.dateTo}</span>
                <input
                  type="date"
                  className="form-control"
                  value={dateTo}
                  onChange={(event) => setDateTo(event.target.value)}
                />
              </label>
            </>
          )}

          {showCategoryFilter && (
            <label>
              <span>{t.category}</span>
              <select
                className="form-select"
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
              >
                <option value="all">{t.allCategories}</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {getCategoryDisplayName(category.name, t) || category.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {showStatusFilter && (
            <label>
              <span>{t.status}</span>
              <select
                className="form-select"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option value="all">{t.all}</option>
                <option value="pending">{t.pending}</option>
                <option value="completed">{t.completed}</option>
                <option value="cancelled">{t.cancelled}</option>
              </select>
            </label>
          )}

          <button type="button" className="btn btn-outline-secondary admin-reports-clear" onClick={clearFilters}>
            {t.clearFilters}
          </button>
        </div>
      </section>

      <section className="admin-reports-summary-grid">
        {summaries.map((card) => (
          <article className="admin-reports-summary-card" key={card.label}>
            <i className={`bi ${card.icon}`} aria-hidden="true"></i>
            <span>{card.label}</span>
            <strong>{card.value}</strong>
          </article>
        ))}
      </section>

      <section className="admin-panel admin-reports-table-panel">
        <div className="admin-reports-table-head">
          <div>
            <h2>{reportLabel(activeReport, t)}</h2>
          </div>
          <AdminReportActions
            key={`${activeReport}-${lang}`}
            report={activeReport}
            title={reportLabel(activeReport, t)}
            columns={columns}
            rows={sortedRows}
            summaries={summaries}
            lang={lang}
            t={t}
            dateFrom={showDateFilter ? dateFrom : ""}
            dateTo={showDateFilter ? dateTo : ""}
            filters={[
              ...(showDateFilter && dateFrom ? [{ label: t.dateFrom, value: formatDate(dateFrom, lang) }] : []),
              ...(showDateFilter && dateTo ? [{ label: t.dateTo, value: formatDate(dateTo, lang) }] : []),
              ...(showStatusFilter && statusFilter !== "all" ? [{ label: t.status, value: t[statusFilter] }] : []),
              ...(showCategoryFilter && categoryFilter !== "all" ? [{ label: t.category, value: getCategoryDisplayName(categories.find((category) => String(category.id) === String(categoryFilter))?.name, t) || "-" }] : []),
              ...(search ? [{ label: t.search, value: search }] : []),
            ]}
            note={activeReport === "profit" ? t.profitReliabilityNote :
              ["sales_daily", "sales_monthly"].includes(activeReport) ? t.salesReportSchemaNote : ""}
          />
          <small>
            {t.showingReportsRows
              .replace("{count}", paginatedRows.length)
              .replace("{total}", sortedRows.length)}
          </small>
        </div>

        {activeReport === "profit" && (
          <div className="admin-reports-note">
            <i className="bi bi-info-circle" aria-hidden="true"></i>
            {t.profitReliabilityNote}
          </div>
        )}

        {["sales_daily", "sales_monthly"].includes(activeReport) && (
          <details className="admin-reports-discount-help">
            <summary>
              <i className="bi bi-info-circle" aria-hidden="true"></i>
              {t.adminReportsDiscountHelp}
            </summary>
            <p>{t.salesReportSchemaNote}</p>
          </details>
        )}

        {paginatedRows.length === 0 ? (
          <div className="admin-dashboard-state compact">{t.noReportData}</div>
        ) : (
          <>
            <div className="table-responsive admin-reports-table-wrap">
              <table className="table align-middle admin-reports-table mb-0">
                <thead>
                  <tr>
                    {columns.map((column) => (
                      <th key={column.key} className={columnClassName(column)}>
                        <button type="button" onClick={() => handleSort(column.key)}>
                          {column.label}
                          {sortKey === column.key && (
                            <i
                              className={`bi ${sortDirection === "asc" ? "bi-arrow-up" : "bi-arrow-down"}`}
                              aria-hidden="true"
                            ></i>
                          )}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {paginatedRows.map((row) => (
                    <tr key={row.id}>
                      {columns.map((column) => (
                        <td key={`${row.id}-${column.key}`} className={columnClassName(column)}>
                          {column.render ? column.render(row) : row[column.key] ?? "-"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="admin-reports-mobile-list">
              {paginatedRows.map((row) => (
                <article className="admin-reports-mobile-card" key={`mobile-${row.id}`}>
                  <strong>{row.product || row.customer || row.date || row.month || row.order || reportLabel(activeReport, t)}</strong>
                  {mobileColumns.map((column) => (
                    <div key={`${row.id}-mobile-${column.key}`}>
                      <span>{column.label}</span>
                      <b>{column.render ? column.render(row) : row[column.key] ?? "-"}</b>
                    </div>
                  ))}
                </article>
              ))}
            </div>
          </>
        )}

        <div className="admin-reports-pagination">
          <button
            type="button"
            className="btn btn-sm btn-outline-primary"
            aria-label={t.previous}
            disabled={page <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            <i className="bi bi-chevron-left" aria-hidden="true"></i>
          </button>
          <span>
            {page} / {totalPages}
          </span>
          <button
            type="button"
            className="btn btn-sm btn-outline-primary"
            aria-label={t.next}
            disabled={page >= totalPages}
            onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
          >
            <i className="bi bi-chevron-right" aria-hidden="true"></i>
          </button>
        </div>
      </section>
    </div>
  );
}

export default AdminReports;
