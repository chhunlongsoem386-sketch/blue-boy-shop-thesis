import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import langData, { getCategoryDisplayName } from "../lang";
import { confirmToast } from "../utils/notify";
import { resolveBackendMediaUrl } from "../utils/mediaUrl";

function RestoreProduct({ lang }) {
  const t = langData[lang] || langData.EN;
  const displayCategoryName = (categoryName) =>
    getCategoryDisplayName(categoryName, t) || t.noCategory;
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [restoringId, setRestoringId] = useState(null);
  const [pageError, setPageError] = useState("");

  const labels = {
    title: t.restoreProducts,
    back: t.backToProducts,
    search: t.searchProduct,
    searchPlaceholder: t.searchDeletedProductsPlaceholder,
    deletedAt: t.deletedAt,
    deletedState: t.deletedState,
    restorableProducts: t.restorableProducts,
    restore: t.restore,
    restoring: t.restoring,
    noDeletedProducts: t.noDeletedProducts,
    noDeletedProductsHelp: t.noDeletedProductsHelp,
    restoreConfirm: t.restoreProductConfirm,
    restored: t.productRestored,
    restoreFailed: t.restoreFailed,
    loadFailed: t.failedToLoadProducts,
    price: t.price,
    stock: t.stock,
    category: t.category,
    actions: t.actions,
    image: t.image,
    product: t.productName,
    sku: t.productCodeSku,
    stockStatus: t.stockStatus,
    currentStock: t.currentStock,
    inStock: t.inStock,
    lowStock: t.lowStock,
    outOfStock: t.outOfStock,
    noDescription: t.noDescription,
    noCategory: t.noCategory,
    notAvailable: t.notAvailable,
    loadingProducts: t.loadingProducts,
    matchingDeletedProducts: t.matchingDeletedProducts,
  };

  const getTrashProducts = async () => {
    try {
      setLoading(true);
      setPageError("");
      const res = await axios.get("/products-trash");
      setProducts(Array.isArray(res.data) ? res.data : []);
    } catch (error) {
      console.error(error);
      setPageError(labels.loadFailed);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    getTrashProducts();
  }, []);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return products;

    return products.filter((product) => {
      const productText = [
        product.name,
        product.product_code,
        product.description,
        product.category?.name,
        product.selling_price,
        product.stock,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return productText.includes(query);
    });
  }, [products, search]);

  const formatDeletedAt = (value) => {
    if (!value) return "-";

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;

    return date.toLocaleString();
  };

  const getStockStatus = (stockValue) => {
    const stock = Number(stockValue || 0);

    if (stock <= 0) {
      return {
        label: labels.outOfStock,
        className: "is-out",
        icon: "bi-x-circle",
      };
    }

    if (stock <= 5) {
      return {
        label: labels.lowStock,
        className: "is-low",
        icon: "bi-exclamation-triangle",
      };
    }

    return {
      label: labels.inStock,
      className: "is-in",
      icon: "bi-check-circle",
    };
  };

  const totalDeleted = products.length;
  const lowStockCount = products.filter((product) => {
    const stock = Number(product.stock || 0);
    return stock > 0 && stock <= 5;
  }).length;
  const outOfStockCount = products.filter((product) => Number(product.stock || 0) <= 0).length;

  const handleRestore = async (product) => {
    const confirmed = await confirmToast(labels.restoreConfirm, {
      confirmText: labels.restore,
      cancelText: t.cancel || "Cancel",
    });

    if (!confirmed) return;

    try {
      setRestoringId(product.id);
      await axios.put(`/products/${product.id}/restore`);
      toast.success(labels.restored);
      setProducts((current) => current.filter((item) => item.id !== product.id));
    } catch (error) {
      console.error(error);
      toast.error(error.response?.data?.message || labels.restoreFailed);
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <main className="admin-restore-page">
      <section className="admin-products-header admin-restore-header">
        <div>
          <h1>{labels.title}</h1>
        </div>

        <Link to="/admin/products" className="btn btn-outline-secondary">
          <i className="bi bi-arrow-left me-2" aria-hidden="true"></i>
          {labels.back}
        </Link>
      </section>

      <section className="row g-3 admin-restore-summary-grid">
        <div className="col-12 col-md-6 col-xl-3 admin-restore-summary-col">
          <div className="inventory-summary-card primary">
            <i className="bi bi-archive" aria-hidden="true"></i>
            <span>{labels.restorableProducts}</span>
            <strong>{totalDeleted}</strong>
          </div>
        </div>
        <div className="col-12 col-md-6 col-xl-3 admin-restore-summary-col">
          <div className="inventory-summary-card neutral">
            <i className="bi bi-filter-circle" aria-hidden="true"></i>
            <span>{labels.matchingDeletedProducts}</span>
            <strong>{filteredProducts.length}</strong>
          </div>
        </div>
        <div className="col-12 col-md-6 col-xl-3 admin-restore-summary-col">
          <div className="inventory-summary-card warning">
            <i className="bi bi-exclamation-triangle" aria-hidden="true"></i>
            <span>{labels.lowStock}</span>
            <strong>{lowStockCount}</strong>
          </div>
        </div>
        <div className="col-12 col-md-6 col-xl-3 admin-restore-summary-col">
          <div className="inventory-summary-card danger">
            <i className="bi bi-x-circle" aria-hidden="true"></i>
            <span>{labels.outOfStock}</span>
            <strong>{outOfStockCount}</strong>
          </div>
        </div>
      </section>

      <section className="admin-panel admin-restore-toolbar">
        <div className="row g-3 align-items-end admin-restore-toolbar-grid">
          <div className="col-12">
            <label className="form-label">{labels.search}</label>
            <div className="input-group">
              <span className="input-group-text">
                <i className="bi bi-search" aria-hidden="true"></i>
              </span>
              <input
                className="form-control"
                type="search"
                placeholder={labels.searchPlaceholder}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </div>
        </div>
      </section>

      <section className="admin-panel admin-restore-table-panel">
        {pageError ? (
          <div className="admin-restore-state">
            <i className="bi bi-exclamation-triangle" aria-hidden="true"></i>
            <strong>{labels.loadFailed}</strong>
          </div>
        ) : loading ? (
          <div className="admin-restore-state">
            <div className="spinner-border text-primary" role="status" aria-hidden="true"></div>
            <strong>{labels.loadingProducts}</strong>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="admin-restore-state">
            <i className="bi bi-inbox" aria-hidden="true"></i>
            <strong>{labels.noDeletedProducts}</strong>
            <span>{labels.noDeletedProductsHelp}</span>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="table align-middle admin-product-table admin-restore-table mb-0">
              <thead>
              <tr>
                <th>{labels.product}</th>
                <th>{labels.sku}</th>
                <th>{labels.category}</th>
                <th>{labels.price}</th>
                <th>{labels.currentStock}</th>
                <th>{labels.stockStatus}</th>
                <th>{labels.deletedAt}</th>
                <th>{labels.deletedState}</th>
                <th>{labels.actions}</th>
              </tr>
            </thead>

            <tbody>
              {filteredProducts.map((product) => {
                const stockStatus = getStockStatus(product.stock);

                return (
                  <tr key={product.id} className={Number(product.stock || 0) <= 0 ? "admin-product-row-out" : Number(product.stock || 0) <= 5 ? "admin-product-row-low" : ""}>
                    <td>
                      <div className="admin-product-table-product">
                        <span className="admin-product-table-image">
                      {product.image_url ? (
                        <img
                          src={resolveBackendMediaUrl(product.image_url)}
                          alt={product.name}
                        />
                      ) : (
                            <i className="bi bi-image" aria-hidden="true"></i>
                      )}
                        </span>
                        <span>
                          <strong>{product.name}</strong>
                          <small>{product.description || labels.noDescription}</small>
                        </span>
                      </div>
                    </td>
                    <td className="text-muted">{product.product_code || labels.notAvailable}</td>
                    <td>{displayCategoryName(product.category?.name)}</td>
                    <td>
                      <div className="admin-product-table-price">
                        <strong>${Number(product.selling_price ?? 0).toFixed(2)}</strong>
                      </div>
                    </td>
                    <td>
                      <span className="admin-product-table-stock">{Number(product.stock || 0)}</span>
                    </td>
                    <td>
                      <span className={`admin-stock-badge ${stockStatus.className}`}>
                        <i className={`bi ${stockStatus.icon}`} aria-hidden="true"></i>
                        {stockStatus.label}
                      </span>
                    </td>
                    <td>{formatDeletedAt(product.deleted_at)}</td>
                    <td>
                      <span className="admin-restore-deleted-badge">
                        <i className="bi bi-trash3" aria-hidden="true"></i>
                        {t.deleted}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-success btn-sm admin-restore-action"
                        onClick={() => handleRestore(product)}
                        disabled={restoringId === product.id}
                      >
                        <i className="bi bi-arrow-counterclockwise me-1" aria-hidden="true"></i>
                        {restoringId === product.id ? labels.restoring : labels.restore}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}
      </section>
    </main>
  );
}

export default RestoreProduct;
