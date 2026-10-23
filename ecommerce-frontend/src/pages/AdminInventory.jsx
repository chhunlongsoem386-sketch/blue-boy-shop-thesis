import { Fragment, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import langData, { getCategoryDisplayName } from "../lang";
import { playError, playSuccess } from "../utils/sounds";
import ProductVariantSummary, { ProductVariantToggle } from "../components/admin/ProductVariantSummary";
import { DEFAULT_LOW_STOCK_THRESHOLD, getVariantStockStatusKey } from "../utils/variantStockStatus";
import { resolveBackendMediaUrl } from "../utils/mediaUrl";
import "./admin-inventory.css";

const getVariants = (product) => (Array.isArray(product?.variants) ? product.variants : []);

const getActiveVariants = (product) =>
  getVariants(product).filter((variant) => variant.is_active !== false);

const getProductStock = (product) => {
  const activeVariants = getActiveVariants(product);

  if (activeVariants.length > 0) {
    return activeVariants.reduce((sum, variant) => sum + Number(variant.stock_quantity || 0), 0);
  }

  return Number(product.stock || 0);
};

const getActiveVariantStockTotal = (product) =>
  getActiveVariants(product).reduce(
    (sum, variant) => sum + Number(variant.stock_quantity || 0),
    0
  );

const hasVariantStockMismatch = (product) => {
  const activeVariants = getActiveVariants(product);

  return (
    activeVariants.length > 0 &&
    Number(product.stock || 0) !== getActiveVariantStockTotal(product)
  );
};

const getVariantLabel = (variant, t) => {
  const parts = [variant.variant_sku, variant.color, variant.size]
    .filter(Boolean)
    .map(String);

  return parts.length > 0 ? parts.join(" / ") : t.defaultVariant;
};

const getStockStatusByQuantity = (stock, threshold, t) => {
  const key = getVariantStockStatusKey(stock, threshold);

  if (key === "out") {
    return {
      key: "out",
      label: t.outOfStock,
      badge: "admin-stock-badge is-out",
      icon: "bi-x-circle",
    };
  }

  if (key === "low") {
    return {
      key: "low",
      label: t.lowStock,
      badge: "admin-stock-badge is-low",
      icon: "bi-exclamation-triangle",
    };
  }

  return {
    key: "in",
    label: t.inStock,
    badge: "admin-stock-badge is-in",
    icon: "bi-check-circle",
  };
};

const getStockStatus = (product, t) => {
  const activeVariants = getActiveVariants(product);
  const stock = getProductStock(product);
  const productThreshold = Number(product.low_stock_threshold || DEFAULT_LOW_STOCK_THRESHOLD);
  const hasVariantAlert = activeVariants.some((variant) => {
    const threshold = variant.low_stock_threshold ?? productThreshold;
    return getStockStatusByQuantity(variant.stock_quantity, threshold, t).key !== "in";
  });
  const status = getStockStatusByQuantity(stock, productThreshold, t);

  if (status.key === "in" && hasVariantAlert) {
    return getStockStatusByQuantity(1, DEFAULT_LOW_STOCK_THRESHOLD, t);
  }

  return status;
};

function AdminInventory({ lang }) {
  const t = langData[lang] || langData.EN;
  const displayCategoryName = (categoryName) =>
    getCategoryDisplayName(categoryName, t) || t.noCategory;
  const displayCategory = (category) =>
    category ? displayCategoryName(category.name) : t.noCategory;
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [stockFilter, setStockFilter] = useState("all");
  const [expandedAlertGroup, setExpandedAlertGroup] = useState(null);
  const [expandedVariantProducts, setExpandedVariantProducts] = useState(() => new Set());
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selectedVariantId, setSelectedVariantId] = useState("product");
  const [stockAction, setStockAction] = useState("add");
  const [quantity, setQuantity] = useState("");
  const [adjustmentRemark, setAdjustmentRemark] = useState("");
  const [saving, setSaving] = useState(false);

  const toggleVariantExpansion = (productId) => {
    setExpandedVariantProducts((current) => {
      const next = new Set(current);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const fetchInventory = async () => {
    try {
      setLoading(true);
      setError("");

      const [productsRes, categoriesRes] = await Promise.all([
        axios.get("/products"),
        axios.get("/categories"),
      ]);

      setProducts(Array.isArray(productsRes.data) ? productsRes.data : []);
      setCategories(Array.isArray(categoriesRes.data) ? categoriesRes.data : []);
    } catch (err) {
      console.error(err);
      setError(t.failedToLoadProducts);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInventory();
  }, []);

  const totals = useMemo(() => {
    const totalStock = products.reduce(
      (sum, product) => sum + getProductStock(product),
      0
    );
    const inStock = products.filter(
      (product) => getStockStatus(product, t).key === "in"
    ).length;
    const lowStock = products.filter(
      (product) => getStockStatus(product, t).key === "low"
    ).length;
    const outOfStock = products.filter(
      (product) => getStockStatus(product, t).key === "out"
    ).length;

    return {
      totalProducts: products.length,
      totalStock,
      inStock,
      lowStock,
      outOfStock,
    };
  }, [products, t]);

  const attentionProducts = useMemo(() => {
    return [...products]
      .filter((product) => getStockStatus(product, t).key !== "in")
      .sort((a, b) => getProductStock(a) - getProductStock(b))
      .slice(0, 6);
  }, [products, t]);

  const outOfStockProducts = useMemo(() => {
    return [...products]
      .filter((product) => getStockStatus(product, t).key === "out")
      .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  }, [products, t]);

  const lowStockProducts = useMemo(() => {
    return [...products]
      .filter((product) => getStockStatus(product, t).key === "low")
      .sort((a, b) => getProductStock(a) - getProductStock(b));
  }, [products, t]);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();

    return products.filter((product) => {
      const status = getStockStatus(product, t);
      const searchableText = [
        product.name,
        product.product_code,
        product.category?.name,
        displayCategory(product.category),
        ...getVariants(product).flatMap((variant) => [
          variant.variant_sku,
          variant.color,
          variant.size,
          variant.size_type,
        ]),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const matchesSearch = query ? searchableText.includes(query) : true;
      const matchesCategory =
        categoryFilter === "all"
          ? true
          : String(product.category_id) === String(categoryFilter);
      const matchesStock =
        stockFilter === "all" ? true : status.key === stockFilter;

      return matchesSearch && matchesCategory && matchesStock;
    });
  }, [products, search, categoryFilter, stockFilter, t]);

  const openAddStock = (product) => {
    const variants = getVariants(product);
    const activeVariants = getActiveVariants(product);

    setSelectedProduct(product);
    setSelectedVariantId(
      variants.length > 0
        ? activeVariants.length > 0
          ? String(activeVariants[0].id)
          : ""
        : "product"
    );
    setStockAction("add");
    setQuantity("");
    setAdjustmentRemark("");
  };

  const closeAddStock = () => {
    if (saving) return;
    setSelectedProduct(null);
    setSelectedVariantId("product");
    setStockAction("add");
    setQuantity("");
    setAdjustmentRemark("");
  };

  const parsedQuantity = Number(quantity);
  const isValidQuantity = Number.isInteger(parsedQuantity) && parsedQuantity > 0;
  const selectedVariant =
    selectedProduct && selectedVariantId !== "product"
      ? getVariants(selectedProduct).find((variant) => String(variant.id) === String(selectedVariantId))
      : null;
  const currentTargetStock = selectedVariant
    ? Number(selectedVariant.stock_quantity || 0)
    : selectedProduct
      ? getProductStock(selectedProduct)
      : 0;
  const selectedProductHasVariants = selectedProduct
    ? getVariants(selectedProduct).length > 0
    : false;
  const selectedProductActiveVariants = selectedProduct
    ? getActiveVariants(selectedProduct)
    : [];
  const selectedProductVariantTotal = selectedProduct
    ? getActiveVariantStockTotal(selectedProduct)
    : 0;
  const selectedProductHasMismatch = selectedProduct
    ? hasVariantStockMismatch(selectedProduct)
    : false;
  const isDecreaseAction = stockAction === "decrease";
  const stockThreshold = selectedVariant?.low_stock_threshold ?? selectedProduct?.low_stock_threshold;
  const expectedStock = selectedProduct
    ? isDecreaseAction
      ? currentTargetStock - (isValidQuantity ? parsedQuantity : 0)
      : currentTargetStock + (isValidQuantity ? parsedQuantity : 0)
    : 0;
  const expectedStockStatus = getStockStatusByQuantity(expectedStock, stockThreshold, t);
  const isQuantityWithinStock = !isDecreaseAction || parsedQuantity <= currentTargetStock;
  const isReasonValid = !isDecreaseAction || Boolean(adjustmentRemark.trim());
  const canConfirmStockAdjustment = isValidQuantity && isQuantityWithinStock && isReasonValid &&
    (!selectedProductHasVariants || Boolean(selectedVariant));

  const submitAddStock = async (event) => {
    event.preventDefault();

    if (!selectedProduct) return;

    if (!isValidQuantity) {
      playError();
      toast.error(t.enterValidStockQuantity);
      return;
    }

    if (selectedProductHasVariants && !selectedVariant) {
      playError();
      toast.error(t.selectVariant);
      return;
    }

    if (isDecreaseAction && parsedQuantity > currentTargetStock) {
      playError();
      toast.error(t.cannotDecreaseStockBelowZero);
      return;
    }

    if (isDecreaseAction && !adjustmentRemark.trim()) {
      playError();
      toast.error(t.stockAdjustmentReasonRequired);
      return;
    }

    try {
      setSaving(true);
      const payload = {
        quantity: parsedQuantity,
      };

      if (selectedVariant) {
        payload.product_variant_id = selectedVariant.id;
      }

      if (adjustmentRemark.trim()) {
        payload.reason = adjustmentRemark.trim();
      }

      if (isDecreaseAction) {
        await axios.put(`/products/${selectedProduct.id}/adjust-stock`, {
          ...payload,
          action: "decrease",
          reason: adjustmentRemark.trim(),
        });
        playSuccess();
        toast.success(t.stockDecreased);
      } else {
        await axios.put(`/products/${selectedProduct.id}/add-stock`, payload);
        playSuccess();
        toast.success(t.stockAdded);
      }

      await fetchInventory();
      closeAddStock();
    } catch (err) {
      console.error(err);
      playError();
      toast.error(err.response?.data?.message || (isDecreaseAction ? t.failedToAdjustStock : t.failedToAddStock));
    } finally {
      setSaving(false);
    }
  };

  const summaryCards = [
    {
      label: t.totalProducts,
      value: totals.totalProducts,
      icon: "bi-box-seam",
      className: "primary",
      onClick: () => setStockFilter("all"),
    },
    {
      label: t.inStock,
      value: totals.inStock,
      icon: "bi-check-circle",
      className: "success",
      onClick: () => setStockFilter("in"),
    },
    {
      label: t.lowStock,
      value: totals.lowStock,
      icon: "bi-exclamation-triangle",
      className: "warning",
      onClick: () => setStockFilter("low"),
    },
    {
      label: t.outOfStock,
      value: totals.outOfStock,
      icon: "bi-x-circle",
      className: "danger",
      onClick: () => setStockFilter("out"),
    },
  ];
  const hasActiveFilters = Boolean(search.trim()) || categoryFilter !== "all" || stockFilter !== "all";

  return (
    <div className="admin-inventory-page inventory-cleanup">
      <section className="admin-inventory-header">
        <div>
          <h1>{t.inventory}</h1>
        </div>

        <button
          type="button"
          className="btn btn-outline-secondary inventory-refresh-btn"
          onClick={fetchInventory}
          disabled={loading}
        >
          <i className="bi bi-arrow-clockwise me-2" aria-hidden="true"></i>
          {loading ? t.loading : t.refreshData}
        </button>
      </section>

      <div className="row g-3 inventory-summary-grid">
        {summaryCards.map((card) => {
          const Tag = card.onClick ? "button" : "div";

          return (
            <div className="col-sm-6 col-xl-3 inventory-summary-col" key={card.label}>
              <Tag
                type={card.onClick ? "button" : undefined}
                className={`inventory-summary-card ${card.className}`}
                onClick={card.onClick}
              >
                <i className={`bi ${card.icon}`} aria-hidden="true"></i>
                <span>{card.label}</span>
                <strong>{loading || error ? "—" : card.value}</strong>
              </Tag>
            </div>
          );
        })}
      </div>

      <section className="admin-panel inventory-action-panel">
        <div className="admin-panel-header">
          <div>
            <h2>{t.productsNeedingStock}</h2>
          </div>
        </div>

        {loading ? (
          <div className="inventory-attention-state" role="status">
            <i className="bi bi-arrow-repeat" aria-hidden="true"></i>
            <span>{t.loadingProducts}</span>
          </div>
        ) : error ? (
          <div className="inventory-attention-state" role="status">
            <i className="bi bi-exclamation-circle" aria-hidden="true"></i>
            <span>{t.failedToLoadProducts}</span>
          </div>
        ) : attentionProducts.length === 0 ? (
          <div className="inventory-attention-empty">
            <i className="bi bi-check2-circle" aria-hidden="true"></i>
            <span>{products.length === 0 ? t.noProductsFound : t.allProductsAboveThreshold}</span>
          </div>
        ) : (
          <>
            <div className="inventory-attention-counts" role="group" aria-label={t.productsNeedingStock}>
              <div className="inventory-attention-count out">
                <i className="bi bi-x-circle" aria-hidden="true"></i>
                <span>{t.outOfStockProducts}</span>
                <strong>{totals.outOfStock}</strong>
              </div>
              <div className="inventory-attention-count low">
                <i className="bi bi-exclamation-triangle" aria-hidden="true"></i>
                <span>{t.lowStockProducts}</span>
                <strong>{totals.lowStock}</strong>
              </div>
            </div>
            <div className="inventory-attention-lists">
              {[
              {
                title: t.outOfStockProducts,
                products: outOfStockProducts,
                icon: "bi-x-circle",
                className: "out",
              },
              {
                title: t.lowStockProducts,
                products: lowStockProducts,
                icon: "bi-exclamation-triangle",
                className: "low",
              },
              ].filter((group) => group.products.length > 0).map((group) => {
                const isExpanded = expandedAlertGroup === group.className;
                const visibleProducts = isExpanded ? group.products : group.products.slice(0, 5);

                return <section className={`inventory-attention-group ${group.className}`} key={group.title}>
                <div className="inventory-attention-column-header">
                  <i className={`bi ${group.icon}`} aria-hidden="true"></i>
                  <strong>{group.title}</strong>
                </div>
                <div className="inventory-attention-grid">
                    {visibleProducts.map((product) => {
                      const status = getStockStatus(product, t);

                      return (
                        <button
                          type="button"
                          className={`inventory-attention-card ${status.key}`}
                          key={product.id}
                          onClick={() => openAddStock(product)}
                        >
                          <span className="inventory-attention-image">
                            {product.image_url ? (
                              <img src={resolveBackendMediaUrl(product.image_url)} alt={product.name} />
                            ) : (
                              <i className="bi bi-image" aria-hidden="true"></i>
                            )}
                          </span>
                          <span className="inventory-attention-body">
                            <strong>{product.name}</strong>
                            <small>{product.product_code || displayCategory(product.category)}</small>
                          </span>
                          <span className="inventory-attention-stock">
                            {getProductStock(product)}
                          </span>
                        </button>
                      );
                    })}
                </div>
                {group.products.length > 5 && (
                  <button
                    type="button"
                    className="inventory-attention-toggle"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedAlertGroup(isExpanded ? null : group.className)}
                  >
                    {isExpanded
                      ? t.showFewerInventoryAlerts
                      : t.viewAllInventoryAlerts.replace("{count}", group.products.length)}
                  </button>
                )}
              </section>;
              })}
            </div>
          </>
        )}
      </section>

      <section className="admin-panel inventory-filter-panel">
        <div className="admin-panel-header">
          <div>
            <h2>{t.inventorySearchAndFilters}</h2>
          </div>
        </div>

        <div className="row g-3 align-items-end inventory-filter-grid">
          <div className="col-12 col-xl-4 col-lg-6 inventory-filter-search">
            <label className="form-label" htmlFor="inventory-search">{t.searchProduct}</label>
            <div className="input-group inventory-search-control">
              <span className="input-group-text">
                <i className="bi bi-search" aria-hidden="true"></i>
              </span>
              <input
                id="inventory-search"
                className="form-control"
                type="search"
                placeholder={t.searchInventoryPlaceholder}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </div>

          <div className="col-12 col-xl-3 col-lg-6 inventory-filter-category">
            <label className="form-label" htmlFor="inventory-category">{t.filterCategory}</label>
            <select
              id="inventory-category"
              className="form-select"
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value)}
            >
              <option value="all">{t.allCategories}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {displayCategory(category)}
                </option>
              ))}
            </select>
          </div>

          <div className="col-12 col-xl-3 col-lg-6 inventory-filter-stock">
            <label className="form-label" htmlFor="inventory-status">{t.stockStatus}</label>
            <select
              id="inventory-status"
              className="form-select"
              value={stockFilter}
              onChange={(event) => setStockFilter(event.target.value)}
            >
              <option value="all">{t.all}</option>
              <option value="in">{t.inStock}</option>
              <option value="low">{t.lowStock}</option>
              <option value="out">{t.outOfStock}</option>
            </select>
          </div>

          <div className="col-12 col-xl-2 col-lg-6 inventory-filter-clear">
            <button
              type="button"
              className="btn btn-outline-secondary w-100 inventory-clear-filter-btn"
              onClick={() => {
                setSearch("");
                setCategoryFilter("all");
                setStockFilter("all");
              }}
            >
              <i className="bi bi-x-lg me-1" aria-hidden="true"></i>
              {t.clearFilters}
            </button>
          </div>
        </div>
        <p className="inventory-result-count" role={loading || error ? undefined : "status"}>
          {loading
            ? t.loadingProducts
            : error
              ? t.failedToLoadProducts
              : hasActiveFilters
                ? t.inventoryFilteredProductCount
                    .replace("{filtered}", filteredProducts.length)
                    .replace("{total}", products.length)
                : t.inventoryProductCount.replace("{count}", filteredProducts.length)}
        </p>
      </section>

      <section className="admin-panel inventory-table-panel">
        <div className="inventory-table-heading">
          <div>
            <h2>{t.currentStock}</h2>
          </div>
          <Link to="/admin/products" className="btn btn-outline-primary">
            <i className="bi bi-box-seam me-2" aria-hidden="true"></i>
            {t.manageCatalogInProducts}
          </Link>
        </div>
        {loading ? (
          <div className="inventory-state">
            <i className="bi bi-arrow-repeat" aria-hidden="true"></i>
            <span>{t.loadingProducts}</span>
          </div>
        ) : error ? (
          <div className="alert alert-danger mb-0">{error}</div>
        ) : filteredProducts.length === 0 ? (
          <div className="inventory-state">
            <i className="bi bi-inboxes" aria-hidden="true"></i>
            <span>{t.noProductsFound}</span>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="table align-middle inventory-table mb-0">
              <thead>
                <tr>
                  <th>{t.product}</th>
                  <th>{t.productCodeSku}</th>
                  <th>{t.category}</th>
                  <th>{t.price}</th>
                  <th>{t.currentStock}</th>
                  <th>{t.stockStatus}</th>
                  <th>{t.actions}</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((product) => {
                  const status = getStockStatus(product, t);
                  const variants = getVariants(product);
                  const variantsWithStatus = variants.map((variant) => ({
                    ...variant,
                    stockStatusKey: getStockStatusByQuantity(
                      variant.stock_quantity,
                      variant.low_stock_threshold ?? Number(product.low_stock_threshold || DEFAULT_LOW_STOCK_THRESHOLD),
                      t
                    ).key,
                  }));
                  const productId = String(product.id);
                  const variantsId = `inventory-product-variants-${productId}`;
                  const variantsExpanded = expandedVariantProducts.has(productId);
                  const mismatch = hasVariantStockMismatch(product);

                  return (
                    <Fragment key={product.id}>
                    <tr className={`inventory-row-${status.key} ${mismatch ? "inventory-row-mismatch" : ""}`}>
                      <td>
                        <div className="inventory-product-cell">
                          <span className="inventory-product-image">
                            {product.image_url ? (
                              <img src={resolveBackendMediaUrl(product.image_url)} alt={product.name} />
                            ) : (
                              <i className="bi bi-image" aria-hidden="true"></i>
                            )}
                          </span>
                          <div>
                            <strong>{product.name}</strong>
                            <small>{product.description || t.noDescription}</small>
                            {variants.length > 0 && (
                              <ProductVariantToggle
                                count={variants.length}
                                t={t}
                                expanded={variantsExpanded}
                                controls={variantsId}
                                onToggle={() => toggleVariantExpansion(productId)}
                              />
                            )}
                            {mismatch && (
                              <span className="inventory-mismatch-chip">
                                <i className="bi bi-exclamation-triangle" aria-hidden="true"></i>
                                {t.compatibilityStockMismatch}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>{product.product_code || t.notAvailable}</td>
                      <td>{displayCategory(product.category)}</td>
                      <td>${Number(product.selling_price ?? 0).toFixed(2)}</td>
                      <td>
                        <span className="inventory-stock-number">
                          {getProductStock(product)}
                        </span>
                        <small className="inventory-stock-breakdown">{t.inventoryStockUnits}</small>
                        {mismatch && (
                          <div className="inventory-stock-breakdown">
                            <span>{t.productStockCache}: {Number(product.stock || 0)}</span>
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={status.badge}>
                          <i className={`bi ${status.icon} me-1`} aria-hidden="true"></i>
                          {status.label}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary inventory-add-stock-btn"
                          onClick={() => openAddStock(product)}
                        >
                          <i className="bi bi-plus-lg me-1" aria-hidden="true"></i>
                          {t.addStock}
                        </button>
                      </td>
                    </tr>
                    {variants.length > 0 && (
                      <tr className="product-variant-expanded-row" hidden={!variantsExpanded}>
                        <td colSpan={7}>
                          <div className="product-variant-expanded-panel">
                            <ProductVariantSummary variants={variantsWithStatus} t={t} id={variantsId} />
                          </div>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedProduct && (
        <div className="inventory-modal-backdrop" role="presentation">
          <div
            className="inventory-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="inventory-add-stock-title"
          >
            <div className="inventory-modal-header">
              <div>
                <h2 id="inventory-add-stock-title">{t.adjustStock}</h2>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={closeAddStock}
                disabled={saving}
                aria-label={t.cancel}
              >
                <i className="bi bi-x-lg" aria-hidden="true"></i>
              </button>
            </div>

            <form onSubmit={submitAddStock}>
              <div className="inventory-modal-product">
                <span className="inventory-product-image">
                  {selectedProduct.image_url ? (
                    <img src={resolveBackendMediaUrl(selectedProduct.image_url)} alt={selectedProduct.name} />
                  ) : (
                    <i className="bi bi-image" aria-hidden="true"></i>
                  )}
                </span>
                <div>
                  <strong>{selectedProduct.name}</strong>
                  <small>{selectedProduct.product_code || displayCategory(selectedProduct.category)}</small>
                </div>
              </div>

              {selectedProductHasVariants && (
                <label className="inventory-modal-variant-select">
                  <span>{t.stockTarget}</span>
                  <select
                    className="form-select"
                    value={selectedVariantId}
                    onChange={(event) => setSelectedVariantId(event.target.value)}
                  >
                    {selectedProductActiveVariants.length === 0 && (
                      <option value="">{t.noVariantsFound}</option>
                    )}
                    {selectedProductActiveVariants.map((variant) => (
                      <option key={variant.id} value={variant.id}>
                        {getVariantLabel(variant, t)}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {selectedProductHasVariants && (
                <div className={`inventory-modal-variant-summary ${selectedProductHasMismatch ? "has-warning" : ""}`}>
                  {selectedVariant && (
                    <div className="inventory-modal-selected-variant">
                      <span>{t.selectedVariant}</span>
                      <strong>{[selectedVariant.color, selectedVariant.size].filter(Boolean).join(" · ") || t.defaultVariant}</strong>
                      <small className="inventory-modal-variant-sku">{selectedVariant.variant_sku}</small>
                      <small className="inventory-modal-variant-current-stock">{t.currentStock}: {currentTargetStock}</small>
                    </div>
                  )}
                  <div>
                    <span>{t.totalProductStockLabel}</span>
                    <strong>{Number(selectedProduct.stock || 0)}</strong>
                  </div>
                  <div>
                    <span>{t.activeVariantStockLabel}</span>
                    <strong>{selectedProductVariantTotal}</strong>
                  </div>
                  {selectedProductHasMismatch && (
                    <p>
                      <i className="bi bi-exclamation-triangle" aria-hidden="true"></i>
                      {t.compatibilityStockMismatch}
                    </p>
                  )}
                </div>
              )}

              <div className="inventory-modal-action">
                <span>{t.stockAction}</span>
                <div className="btn-group w-100" role="group" aria-label={t.stockAction}>
                  <button
                    type="button"
                    className={`btn ${!isDecreaseAction ? "btn-primary" : "btn-outline-primary"}`}
                    onClick={() => setStockAction("add")}
                    disabled={saving}
                  >
                    {t.addStock}
                  </button>
                  <button
                    type="button"
                    className={`btn ${isDecreaseAction ? "btn-danger" : "btn-outline-danger"}`}
                    onClick={() => setStockAction("decrease")}
                    disabled={saving}
                  >
                    {t.decreaseStock}
                  </button>
                </div>
              </div>

              <div className="inventory-modal-stock">
                <div>
                  <span>{t.currentStock}</span>
                  <strong>{currentTargetStock}</strong>
                </div>
                <i className="bi bi-arrow-right" aria-hidden="true"></i>
                <div>
                  <span>{t.stockAfterAdjustmentLabel}</span>
                  <strong>{expectedStock}</strong>
                </div>
              </div>

              {isDecreaseAction && (
                <div className="inventory-modal-availability">
                  <span>{t.availableStock}: <strong>{currentTargetStock}</strong></span>
                  {!isQuantityWithinStock && <span className="is-invalid">{t.cannotDecreaseStockBelowZero}</span>}
                  {isValidQuantity && expectedStockStatus.key !== "in" && (
                    <span className={`inventory-modal-stock-warning is-${expectedStockStatus.key}`}>
                      <i className={`bi ${expectedStockStatus.icon}`} aria-hidden="true"></i>
                      {expectedStockStatus.label}: {expectedStock}
                    </span>
                  )}
                </div>
              )}

              <label className="form-label" htmlFor="inventory-stock-quantity">{t.quantity}</label>
              <div className="inventory-modal-quantity">
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  aria-label={t.decreaseQuantity}
                  onClick={() => setQuantity(String(Math.max(1, (isValidQuantity ? parsedQuantity : 1) - 1)))}
                  disabled={saving || (isValidQuantity && parsedQuantity <= 1)}
                >−</button>
                <input
                  id="inventory-stock-quantity"
                  className="form-control"
                  type="number"
                  min="1"
                  step="1"
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                  autoFocus
                />
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  aria-label={t.increaseQuantity}
                  onClick={() => setQuantity(String((isValidQuantity ? parsedQuantity : 0) + 1))}
                  disabled={saving}
                >+</button>
              </div>

              <label className="form-label mt-3" htmlFor="inventory-stock-reason">
                {isDecreaseAction ? t.reason : `${t.remark} (${t.optional})`}{isDecreaseAction && <span className="inventory-modal-required"> *</span>}
              </label>
              <textarea
                id="inventory-stock-reason"
                className="form-control"
                rows={isDecreaseAction ? 3 : 2}
                maxLength="500"
                value={adjustmentRemark}
                onChange={(event) => setAdjustmentRemark(event.target.value)}
                required={isDecreaseAction}
                placeholder={isDecreaseAction ? t.stockDecreaseReasonPlaceholder : t.stockAddRemarkPlaceholder}
              />
              <small className="inventory-modal-help">
                {isDecreaseAction ? t.stockAdjustmentReasonHelp : t.stockAdjustmentRemarkHelp}
              </small>

              <div className="inventory-modal-actions">
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  onClick={closeAddStock}
                  disabled={saving}
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className={`btn ${isDecreaseAction ? "btn-danger" : "btn-primary"}`}
                  disabled={saving || !canConfirmStockAdjustment}
                >
                  {saving ? t.saving : isDecreaseAction ? t.decreaseStock : t.addStock}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminInventory;
