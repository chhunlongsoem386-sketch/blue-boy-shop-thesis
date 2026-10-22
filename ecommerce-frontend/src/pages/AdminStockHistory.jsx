import { Fragment, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import langData from "../lang";
import "./admin-stock-history.css";

const movementTypes = [
  "initial_stock",
  "add_stock",
  "sale",
  "restore",
  "manual_adjustment",
];

const movementBadgeClass = {
  initial_stock: "stock-history-type-badge initial",
  add_stock: "stock-history-type-badge add",
  sale: "stock-history-type-badge sale",
  restore: "stock-history-type-badge restore",
  manual_adjustment: "stock-history-type-badge manual",
};

const getMovementTypeLabel = (type, t) => {
  const labels = {
    initial_stock: t.initialStock,
    add_stock: t.addStock,
    sale: t.saleMovement,
    restore: t.restoreMovement,
    manual_adjustment: t.manualAdjustment,
  };

  return labels[type] || type;
};

const getVariantSummary = (movement, t) => {
  if (!movement.variant) {
    return t.productLevelMovement;
  }

  const parts = [
    movement.variant.variant_sku,
    movement.variant.color,
    movement.variant.size,
  ].filter(Boolean);

  return parts.length > 0 ? parts.join(" / ") : t.defaultVariant;
};

const formatDateParts = (value, lang, fallback) => {
  if (!value) {
    return {
      date: fallback,
      time: "",
    };
  }

  const locale = lang === "KH" ? "km-KH" : lang === "CN" ? "zh-CN" : "en-US";
  const date = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(new Date(value));
  const time = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));

  return { date, time };
};

function AdminStockHistory({ lang }) {
  const t = langData[lang] || langData.EN;
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [productFilter, setProductFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [expandedRow, setExpandedRow] = useState(null);

  const fetchMovements = async () => {
    try {
      setLoading(true);
      setError("");
      const response = await axios.get("/admin/stock-movements");
      setMovements(Array.isArray(response.data) ? response.data : []);
    } catch (err) {
      console.error(err);
      setError(t.failedToLoadStockHistory);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMovements();
  }, []);

  const productOptions = useMemo(() => {
    const products = new Map();

    movements.forEach((movement) => {
      if (!movement.product_id) return;
      products.set(String(movement.product_id), {
        id: String(movement.product_id),
        name: movement.product_name || t.unknownProduct,
        sku: movement.product_sku || "",
      });
    });

    return Array.from(products.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [movements, t.unknownProduct]);

  const filteredMovements = useMemo(() => {
    const query = search.trim().toLowerCase();

    return movements.filter((movement) => {
      const searchableText = [
        movement.product_name,
        movement.product_sku,
        movement.variant?.variant_sku,
        movement.variant?.color,
        movement.variant?.size,
        movement.note,
        movement.user_name,
        movement.order_id ? String(movement.order_id) : "",
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      const movementDate = movement.created_at ? movement.created_at.slice(0, 10) : "";

      const matchesSearch = query ? searchableText.includes(query) : true;
      const matchesType = typeFilter === "all" ? true : movement.type === typeFilter;
      const matchesProduct =
        productFilter === "all" ? true : String(movement.product_id) === String(productFilter);
      const matchesDateFrom = dateFrom ? movementDate >= dateFrom : true;
      const matchesDateTo = dateTo ? movementDate <= dateTo : true;

      return matchesSearch && matchesType && matchesProduct && matchesDateFrom && matchesDateTo;
    });
  }, [movements, search, typeFilter, productFilter, dateFrom, dateTo]);

  const totals = useMemo(() => {
    return movements.reduce(
      (summary, movement) => {
        summary.totalMovements += 1;

        if (movement.type === "add_stock" || movement.type === "initial_stock") {
          summary.stockAdded += Math.max(0, Number(movement.quantity_change || 0));
        }

        if (movement.type === "sale") {
          summary.stockSold += Math.abs(Number(movement.quantity_change || 0));
        }

        if (movement.type === "restore") {
          summary.stockRestored += Math.max(0, Number(movement.quantity_change || 0));
        }

        return summary;
      },
      {
        totalMovements: 0,
        stockAdded: 0,
        stockSold: 0,
        stockRestored: 0,
      }
    );
  }, [movements]);

  const clearFilters = () => {
    setSearch("");
    setTypeFilter("all");
    setProductFilter("all");
    setDateFrom("");
    setDateTo("");
  };

  const formatPurchaseCost = (value) => {
    if (value === null || value === undefined || value === "") {
      return t.notRecorded;
    }

    return `$${Number(value).toFixed(2)}`;
  };

  const getRemarkText = (movement) => {
    const remark = movement.note;

    if (remark === null || remark === undefined || String(remark).trim() === "") {
      return t.noRemark;
    }

    return String(remark).trim();
  };

  const summaryCards = [
    {
      label: t.totalMovements,
      value: totals.totalMovements,
      icon: "bi-clock-history",
      className: "primary",
    },
    {
      label: t.stockAddedSummary,
      value: totals.stockAdded,
      icon: "bi-plus-circle",
      className: "success",
    },
    {
      label: t.stockSold,
      value: totals.stockSold,
      icon: "bi-cart-check",
      className: "neutral",
    },
    {
      label: t.stockRestored,
      value: totals.stockRestored,
      icon: "bi-arrow-counterclockwise",
      className: "warning",
    },
  ];

  const variantLabel = (movement) => movement.variant
    ? [movement.variant.color, movement.variant.size ? `${t.size} ${movement.variant.size}` : null].filter(Boolean).join(" · ") || t.defaultVariant
    : t.productLevelMovement;
  const stockLevel = (movement) => (
    <span className="stock-history-level" aria-label={`${t.stockBefore} ${movement.stock_before}, ${t.stockAfter} ${movement.stock_after}`}>
      {movement.stock_before} <span aria-hidden="true">→</span> {movement.stock_after}
    </span>
  );
  const reference = (movement) => movement.order_id
    ? <Link to={`/admin/orders/${movement.order_id}`} className="stock-history-order-link">{t.order} #{movement.order_id}</Link>
    : "—";
  const detailsButton = (movement, surface) => {
    const key = `${surface}-${movement.id}`;
    return <button type="button" className="btn btn-sm btn-outline-secondary stock-history-details-toggle"
      aria-expanded={expandedRow === key} aria-controls={expandedRow === key ? `history-details-${key}` : undefined}
      onClick={() => setExpandedRow(current => current === key ? null : key)}>
      <i className={`bi ${expandedRow === key ? "bi-chevron-up" : "bi-chevron-down"}`} aria-hidden="true" />{t.details}
    </button>;
  };
  const detailsPanel = (movement, surface) => (
    <dl className="stock-history-audit-details" id={`history-details-${surface}-${movement.id}`}>
      <div><dt>{t.variant}</dt><dd>{getVariantSummary(movement, t)}</dd></div>
      <div><dt>{t.variantSku}</dt><dd>{movement.variant?.variant_sku || t.notAvailable}</dd></div>
      <div><dt>{t.color}</dt><dd>{movement.variant?.color || t.notAvailable}</dd></div>
      <div><dt>{t.size}</dt><dd>{movement.variant?.size || t.notAvailable}</dd></div>
      <div><dt>{t.purchaseCost}</dt><dd>{formatPurchaseCost(movement.purchase_cost)}</dd></div>
      <div className="stock-history-audit-remark"><dt>{t.remark}</dt><dd>{getRemarkText(movement)}</dd></div>
    </dl>
  );

  return (
    <div className="admin-inventory-page stock-history-page stock-history-cleanup">
      <section className="admin-inventory-header">
        <div>
          <h1>{t.stockHistory}</h1>
        </div>

        <span className="stock-history-read-only"><i className="bi bi-lock" aria-hidden="true" />{t.stockHistoryReadOnly}</span>
        <button
          type="button"
          className="btn btn-outline-secondary inventory-refresh-btn"
          onClick={fetchMovements}
          disabled={loading}
        >
          <i className="bi bi-arrow-clockwise me-2" aria-hidden="true"></i>
          {loading ? t.loading : t.refreshData}
        </button>
      </section>

      <div className="row g-3 stock-history-summary-grid">
        {summaryCards.map((card) => (
          <div className="col-6 col-xl-3" key={card.label}>
            <div className={`inventory-summary-card ${card.className}`}>
              <i className={`bi ${card.icon}`} aria-hidden="true"></i>
              <span>{card.label}</span>
              <strong>{card.value}</strong>
            </div>
          </div>
        ))}
      </div>

      <section className="admin-panel inventory-filter-panel stock-history-filter-panel">
        <div className="admin-panel-header"><h2>{t.stockHistorySearchAndFilters}</h2></div>
        <div className="row g-3 align-items-end stock-history-filter-grid">
          <div className="col-12 col-xl-3 col-lg-6 stock-history-filter-search">
            <label className="form-label" htmlFor="history-search">{t.search}</label>
            <div className="input-group inventory-search-control">
              <span className="input-group-text">
                <i className="bi bi-search" aria-hidden="true"></i>
              </span>
              <input
                id="history-search"
                className="form-control"
                type="search"
                placeholder={t.searchStockHistoryPlaceholder}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </div>

          <div className="col-12 col-xl-2 col-lg-6 stock-history-filter-type">
            <label className="form-label" htmlFor="history-type">{t.movementType}</label>
            <select
              id="history-type"
              className="form-select"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
            >
              <option value="all">{t.allMovementTypes}</option>
              {movementTypes.map((type) => (
                <option key={type} value={type}>
                  {getMovementTypeLabel(type, t)}
                </option>
              ))}
            </select>
          </div>

          <div className="col-12 col-xl-2 col-lg-6 stock-history-filter-product">
            <label className="form-label" htmlFor="history-product">{t.product}</label>
            <select
              id="history-product"
              className="form-select"
              value={productFilter}
              onChange={(event) => setProductFilter(event.target.value)}
            >
              <option value="all">{t.allProducts}</option>
              {productOptions.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.sku ? `${product.name} (${product.sku})` : product.name}
                </option>
              ))}
            </select>
          </div>

          <div className="col-6 col-xl-2 col-lg-3 stock-history-filter-date">
            <label className="form-label" htmlFor="history-from">{t.dateFrom}</label>
            <input
              id="history-from"
              className="form-control"
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
            />
          </div>

          <div className="col-6 col-xl-2 col-lg-3 stock-history-filter-date">
            <label className="form-label" htmlFor="history-to">{t.dateTo}</label>
            <input
              id="history-to"
              className="form-control"
              type="date"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
            />
          </div>

          <div className="col-12 col-xl-1 col-lg-6 stock-history-filter-clear">
            <button
              type="button"
              className="btn btn-outline-secondary inventory-clear-filter-btn stock-history-clear-filter-btn"
              onClick={clearFilters}
            >
              <i className="bi bi-x-lg me-2" aria-hidden="true"></i>
              <span>{t.clearFilters}</span>
            </button>
          </div>
        </div>
      </section>

      <section className="admin-panel inventory-table-panel stock-history-table-panel">
        <div className="inventory-table-heading">
          <div>
            <h2>{t.stockMovementRecords}</h2>
          </div>
          <Link to="/admin/inventory" className="btn btn-outline-primary stock-history-inventory-link">
            <i className="bi bi-boxes me-2" aria-hidden="true"></i>
            {t.inventory}
          </Link>
        </div>

        {loading ? (
          <div className="inventory-state">
            <i className="bi bi-arrow-repeat" aria-hidden="true"></i>
            <span>{t.loadingStockHistory}</span>
          </div>
        ) : error ? (
          <div className="stock-history-error">
            <div className="alert alert-danger mb-0">{error}</div>
            <button type="button" className="btn btn-outline-primary" onClick={fetchMovements}>
              <i className="bi bi-arrow-clockwise me-2" aria-hidden="true"></i>
              {t.retry}
            </button>
          </div>
        ) : filteredMovements.length === 0 ? (
          <div className="inventory-state stock-history-empty">
            <i className="bi bi-clock-history" aria-hidden="true"></i>
            <strong>{t.noStockMovementsFound}</strong>
          </div>
        ) : (
          <>
          <div className="table-responsive stock-history-desktop-table">
            <table className="table align-middle inventory-table stock-history-table mb-0">
              <thead>
                <tr>
                  <th>{t.dateTime}</th><th>{t.product}</th><th>{t.variant}</th>
                  <th>{t.stockHistoryMovement}</th><th>{t.change}</th><th>{t.stockHistoryLevel}</th>
                  <th>{t.user}</th><th>{t.stockHistoryReference}</th><th>{t.details}</th>
                </tr>
              </thead>
              <tbody>
                {filteredMovements.map((movement) => {
                  const quantity = Number(movement.quantity_change || 0);
                  const quantityClass = quantity < 0 ? "negative" : "positive";

                  const dateParts = formatDateParts(movement.created_at, lang, t.notAvailable);
                  return (
                    <Fragment key={movement.id}>
                      <tr>
                        <td className="stock-history-date-cell"><span>{dateParts.date}</span><small>{dateParts.time}</small></td>
                        <td><strong className="stock-history-product-name" title={movement.product_name || t.unknownProduct}>{movement.product_name || t.unknownProduct}</strong>
                          <small className="stock-history-secondary">{movement.product_sku || t.notAvailable}</small></td>
                        <td><span title={getVariantSummary(movement, t)}>{variantLabel(movement)}</span></td>
                        <td><span className={movementBadgeClass[movement.type] || "stock-history-type-badge"}>{getMovementTypeLabel(movement.type, t)}</span></td>
                        <td><span className={`stock-history-quantity ${quantityClass}`}>{quantity > 0 ? `+${quantity}` : quantity}</span></td>
                        <td>{stockLevel(movement)}</td>
                        <td className="stock-history-user-cell"><span title={movement.user_name || t.noUser}>{movement.user_name || t.noUser}</span></td>
                        <td>{reference(movement)}</td>
                        <td>{detailsButton(movement, "desktop")}</td>
                      </tr>
                      {expandedRow === `desktop-${movement.id}` && <tr className="stock-history-expanded-row">
                        <td colSpan={9}>{detailsPanel(movement, "desktop")}</td>
                      </tr>}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="stock-history-mobile-list">
            {filteredMovements.map((movement) => {
              const quantity = Number(movement.quantity_change || 0);
              const quantityClass = quantity < 0 ? "negative" : "positive";
              const dateParts = formatDateParts(movement.created_at, lang, t.notAvailable);

              return (
                <article className="stock-history-mobile-card" key={movement.id}>
                  <div className="stock-history-mobile-main">
                    <div className="stock-history-mobile-product">
                      <strong>{movement.product_name || t.unknownProduct}</strong>
                      <span>{movement.product_sku || t.notAvailable}</span>
                      <em title={getVariantSummary(movement, t)}>{variantLabel(movement)}</em>
                    </div>
                    <div className="stock-history-mobile-movement">
                      <span className={movementBadgeClass[movement.type] || "stock-history-type-badge"}>
                        {getMovementTypeLabel(movement.type, t)}
                      </span>
                      <strong className={`stock-history-quantity ${quantityClass}`}>
                        {quantity > 0 ? `+${quantity}` : quantity}
                      </strong>
                    </div>
                  </div>

                  <div className="stock-history-mobile-stock">
                    <span>{t.stockHistoryLevel}</span><strong>{stockLevel(movement)}</strong>
                  </div>
                  <dl className="stock-history-mobile-details">
                    <div><dt>{t.dateTime}</dt><dd><span>{dateParts.date}</span>{dateParts.time && <small>{dateParts.time}</small>}</dd></div>
                    <div><dt>{t.user}</dt><dd title={movement.user_name || t.noUser}>{movement.user_name || t.noUser}</dd></div>
                    <div><dt>{t.stockHistoryReference}</dt><dd>{reference(movement)}</dd></div>
                  </dl>
                  <div className="stock-history-mobile-expansion">
                    {detailsButton(movement, "mobile")}
                    {expandedRow === `mobile-${movement.id}` && detailsPanel(movement, "mobile")}
                  </div>
                </article>
              );
            })}
          </div>
          </>
        )}
      </section>
    </div>
  );
}

export default AdminStockHistory;
