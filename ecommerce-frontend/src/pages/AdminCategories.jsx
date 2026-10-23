import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import { confirmToast } from "../utils/notify";
import langData, { getCategoryDisplayName } from "../lang";
import { playError, playSuccess } from "../utils/sounds";
import { resolveBackendMediaUrl } from "../utils/mediaUrl";
import "../admin-products-cleanup.css";
import "./admin-categories-cleanup.css";

function AdminCategories({ lang }) {
  const t = langData[lang] || langData.EN;
  const displayCategoryName = (categoryName) =>
    getCategoryDisplayName(categoryName, t) || t.noCategory;
  const displayCategory = (category) =>
    category ? displayCategoryName(category.name) : t.noCategory;
  const navigate = useNavigate();
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryStatusFilter, setCategoryStatusFilter] = useState("all");
  const [categorySort, setCategorySort] = useState("newest");
  const [productSearch, setProductSearch] = useState("");
  const [editingCategoryId, setEditingCategoryId] = useState(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState(null);
  const [isCategoryFormOpen, setIsCategoryFormOpen] = useState(false);
  const [categoryForm, setCategoryForm] = useState({
    name: "",
    description: "",
    image: null,
  });

  const fetchCategoryData = async () => {
    try {
      setLoading(true);

      const [categoriesRes, productsRes] = await Promise.all([
        axios.get("/categories"),
        axios.get("/products"),
      ]);

      setCategories(Array.isArray(categoriesRes.data) ? categoriesRes.data : []);
      setProducts(Array.isArray(productsRes.data) ? productsRes.data : []);
    } catch (error) {
      console.error(t.failedToLoadCategoriesLog, error);
      toast.error(t.failedToLoadCategories);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCategoryData();
  }, []);

  const getStockStatus = (product) => {
    const stock = Number(product.stock || 0);

    if (stock <= 0) {
      return {
        label: t.outOfStock,
        className: "admin-stock-badge is-out",
        rowClassName: "admin-category-product-row-out",
        icon: "bi-x-circle",
      };
    }

    if (stock <= 5) {
      return {
        label: t.lowStock,
        className: "admin-stock-badge is-low",
        rowClassName: "admin-category-product-row-low",
        icon: "bi-exclamation-triangle",
      };
    }

    return {
      label: t.inStock,
      className: "admin-stock-badge is-in",
      rowClassName: "",
      icon: "bi-check-circle",
    };
  };

  const productCountByCategory = useMemo(() => {
    return products.reduce((map, product) => {
      const key = String(product.category_id || "");
      map.set(key, (map.get(key) || 0) + 1);
      return map;
    }, new Map());
  }, [products]);

  const categoriesWithCounts = useMemo(() => {
    return categories.map((category) => ({
      ...category,
      productCount: productCountByCategory.get(String(category.id)) || 0,
    }));
  }, [categories, productCountByCategory]);

  useEffect(() => {
    if (selectedCategoryId || categoriesWithCounts.length === 0) return;
    setSelectedCategoryId(categoriesWithCounts[0].id);
  }, [categoriesWithCounts, selectedCategoryId]);

  const filteredCategories = useMemo(() => {
    const query = search.trim().toLowerCase();

    return categoriesWithCounts
      .filter((category) => {
        const searchableName = `${category.name || ""} ${displayCategory(category)}`.toLowerCase();
        const matchesSearch = query ? searchableName.includes(query) : true;
        const matchesStatus =
          categoryStatusFilter === "all" ||
          (categoryStatusFilter === "has-products" && category.productCount > 0) ||
          (categoryStatusFilter === "empty" && category.productCount === 0);

        return matchesSearch && matchesStatus;
      })
      .sort((a, b) => {
        if (categorySort === "oldest") {
          return Number(a.id || 0) - Number(b.id || 0);
        }

        if (categorySort === "name-asc") {
          return displayCategory(a).localeCompare(displayCategory(b));
        }

        if (categorySort === "name-desc") {
          return displayCategory(b).localeCompare(displayCategory(a));
        }

        return Number(b.id || 0) - Number(a.id || 0);
      });
  }, [categoriesWithCounts, search, categoryStatusFilter, categorySort, t]);

  const selectedCategory = useMemo(() => {
    return categoriesWithCounts.find(
      (category) => String(category.id) === String(selectedCategoryId)
    );
  }, [categoriesWithCounts, selectedCategoryId]);

  const selectedCategoryProducts = useMemo(() => {
    if (!selectedCategory) return [];

    const query = productSearch.trim().toLowerCase();

    return products.filter((product) => {
      const belongsToCategory = String(product.category_id) === String(selectedCategory.id);
      const matchesSearch = query
        ? [
            product.name,
            product.product_code,
            product.category?.name,
            getCategoryDisplayName(product.category?.name, t),
          ]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(query))
        : true;

      return belongsToCategory && matchesSearch;
    });
  }, [products, productSearch, selectedCategory]);

  const selectedProductSummary = useMemo(() => {
    const allSelectedProducts = selectedCategory
      ? products.filter((product) => String(product.category_id) === String(selectedCategory.id))
      : [];

    return {
      total: allSelectedProducts.length,
      lowStock: allSelectedProducts.filter((product) => {
        const stock = Number(product.stock || 0);
        return stock > 0 && stock <= 5;
      }).length,
      outOfStock: allSelectedProducts.filter(
        (product) => Number(product.stock || 0) <= 0
      ).length,
    };
  }, [products, selectedCategory]);

  const summary = useMemo(() => {
    const categoriesWithProducts = categoriesWithCounts.filter(
      (category) => category.productCount > 0
    ).length;

    return {
      totalCategories: categoriesWithCounts.length,
      categoriesWithProducts,
      emptyCategories: categoriesWithCounts.length - categoriesWithProducts,
    };
  }, [categoriesWithCounts]);

  const resetCategoryForm = () => {
    setEditingCategoryId(null);
    setCategoryForm({
      name: "",
      description: "",
      image: null,
    });
  };

  const handleCategoryChange = (event) => {
    const { name, value, files } = event.target;

    setCategoryForm((prev) => ({
      ...prev,
      [name]: files ? files[0] || null : value,
    }));
  };

  const handleCategorySubmit = async (event) => {
    event.preventDefault();

    if (!categoryForm.name.trim()) {
      playError();
      toast.error(t.categoryNameRequired);
      return;
    }

    try {
      setSaving(true);

      const formData = new FormData();
      formData.append("name", categoryForm.name);
      formData.append("description", categoryForm.description || "");

      if (categoryForm.image instanceof File) {
        formData.append("image", categoryForm.image);
      }

      if (editingCategoryId) {
        formData.append("_method", "PUT");
        await axios.post(`/categories/${editingCategoryId}`, formData);
        playSuccess();
        toast.success(t.categoryUpdated);
      } else {
        await axios.post("/categories", formData);
        playSuccess();
        toast.success(t.categoryAdded);
      }

      resetCategoryForm();
      setIsCategoryFormOpen(false);
      await fetchCategoryData();
    } catch (error) {
      console.error(error);
      playError();
      toast.error(error.response?.data?.message || t.categoryError);
    } finally {
      setSaving(false);
    }
  };

  const openCreateCategoryModal = () => {
    resetCategoryForm();
    setIsCategoryFormOpen(true);
  };

  const closeCategoryModal = () => {
    if (saving) return;
    resetCategoryForm();
    setIsCategoryFormOpen(false);
  };

  const editCategory = (category) => {
    setEditingCategoryId(category.id);
    setCategoryForm({
      name: category.name || "",
      description: category.description || "",
      image: null,
    });
    setIsCategoryFormOpen(true);
  };

  const deleteCategory = async (category) => {
    const confirmed = await confirmToast(t.deleteCategoryConfirm, {
      confirmText: t.delete,
      cancelText: t.cancel,
    });

    if (!confirmed) return;

    try {
      await axios.delete(`/categories/${category.id}`);
      playSuccess();
      toast.success(t.categoryDeleted);
      await fetchCategoryData();
    } catch (error) {
      console.error(error);
      playError();
      toast.error(error.response?.data?.message || t.deleteCategoryFailed);
    }
  };

  const openProductEdit = (product) => {
    navigate(`/admin/products?edit=${product.id}`);
  };

  const clearCategoryFilters = () => {
    setSearch("");
    setCategoryStatusFilter("all");
    setCategorySort("newest");
  };

  const hasCategoryFilters =
    search.trim() !== "" ||
    categoryStatusFilter !== "all" ||
    categorySort !== "newest";

  const summaryCards = [
    {
      label: t.totalCategories,
      value: summary.totalCategories,
      icon: "bi-grid-3x3-gap",
      tone: "primary",
    },
    {
      label: t.categoriesWithProducts,
      value: summary.categoriesWithProducts,
      icon: "bi-box-seam",
      tone: "success",
    },
    {
      label: t.emptyCategories,
      value: summary.emptyCategories,
      icon: "bi-inboxes",
      tone: "warning",
    },
  ];

  if (loading) {
    return (
      <div className="admin-categories-page categories-cleanup">
        <section className="admin-panel admin-categories-state">
          <i className="bi bi-arrow-repeat" aria-hidden="true"></i>
          <span>{t.loading}</span>
        </section>
      </div>
    );
  }

  return (
    <div className="admin-categories-page categories-cleanup">
      <section className="admin-categories-header admin-catalog-header">
        <div className="admin-categories-title">
          <span className="admin-categories-title-icon">
            <i className="bi bi-grid-3x3-gap" aria-hidden="true"></i>
          </span>
          <div>
            <h1>{t.categories}</h1>
          </div>
        </div>

        <div className="admin-categories-header-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={openCreateCategoryModal}
          >
            <i className="bi bi-plus-lg me-2" aria-hidden="true"></i>
            {t.createCategoryAction || t.addCategory}
          </button>

          <button
            type="button"
            className="btn btn-outline-primary"
            onClick={fetchCategoryData}
            disabled={loading}
          >
            <i className="bi bi-arrow-clockwise me-2" aria-hidden="true"></i>
            {t.refreshData}
          </button>
        </div>
      </section>

      <section className="admin-categories-summary-grid">
        {summaryCards.map((card) => (
          <div className="admin-stat-card admin-compact-metric card shadow-sm" key={card.label}>
            <i className={`bi ${card.icon}`} aria-hidden="true"></i>
            <div className="text-muted small">{card.label}</div>
            <h3 className="mb-0">{card.value}</h3>
          </div>
        ))}
      </section>

      {isCategoryFormOpen && (
        <div
          className="admin-product-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-category-form-title"
        >
          <section className="admin-panel admin-categories-form-panel admin-product-modal admin-category-modal">
            <div className="admin-panel-header">
              <div className="admin-product-modal-title">
                <span className="admin-panel-kicker">
                  {editingCategoryId ? t.edit : t.createAction}
                </span>
                <h2 id="admin-category-form-title">
                  {editingCategoryId ? t.updateCategory : t.createCategoryAction || t.addCategory}
                </h2>
                <p>{t.categoryFormHelp}</p>
              </div>
              <button
                className="btn btn-outline-secondary admin-product-modal-close"
                type="button"
                onClick={closeCategoryModal}
                disabled={saving}
              >
                <i className="bi bi-x-lg me-2" aria-hidden="true"></i>
                <span className="admin-product-modal-close-text">{t.cancel}</span>
              </button>
            </div>

            <div className="card product-create-card p-3 p-md-4 shadow-sm rounded">
              <form onSubmit={handleCategorySubmit}>
                <div className="product-create-section">
                  <div className="product-create-section-title">
                    <span>{t.categoryManagement}</span>
                  </div>
                  <div className="row g-3">
                    <div className="col-md-6">
                      <label className="form-label">{t.categoryName}</label>
                      <div className="admin-category-input-icon admin-category-textarea-icon">
                        <i className="bi bi-tag" aria-hidden="true"></i>
                        <input
                          className="form-control"
                          name="name"
                          placeholder={t.categoryName}
                          value={categoryForm.name}
                          onChange={handleCategoryChange}
                        />
                      </div>
                    </div>

                    <div className="col-md-6">
                      <label className="form-label">{t.categoryImage}</label>
                      <div className="admin-category-input-icon">
                        <i className="bi bi-image" aria-hidden="true"></i>
                        <input
                          className="form-control"
                          type="file"
                          name="image"
                          accept="image/*"
                          aria-label={t.categoryImage}
                          onChange={handleCategoryChange}
                        />
                      </div>
                    </div>

                    <div className="col-12">
                      <label className="form-label">{t.categoryDescription}</label>
                      <div className="admin-category-input-icon">
                        <i className="bi bi-card-text" aria-hidden="true"></i>
                        <textarea
                          className="form-control"
                          name="description"
                          rows="3"
                          placeholder={t.categoryDescription}
                          value={categoryForm.description}
                          onChange={handleCategoryChange}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="admin-category-modal-actions">
                  <button
                    className="btn btn-outline-secondary"
                    type="button"
                    onClick={closeCategoryModal}
                    disabled={saving}
                  >
                    {t.cancel}
                  </button>
                  <button className="btn btn-primary" type="submit" disabled={saving}>
                    {saving ? t.saving : editingCategoryId ? t.updateCategory : t.createCategoryAction || t.addCategory}
                  </button>
                </div>
              </form>
            </div>
          </section>
        </div>
      )}

      <section className="admin-panel admin-categories-filter-panel admin-catalog-filters">
        <div className="admin-panel-header">
          <div>
            <h2>{t.adminProductsSearchFilters}</h2>
          </div>
        </div>

        <div className="row g-2 align-items-end admin-category-filter-row">
          <div className="col-12 col-xl-4 col-lg-5">
            <label className="form-label">{t.searchCategory}</label>
            <div className="input-group admin-product-search-control admin-category-search-control">
              <span className="input-group-text">
                <i className="bi bi-search" aria-hidden="true"></i>
              </span>
              <input
                className="form-control"
                type="search"
                placeholder={t.searchCategoriesPlaceholder}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </div>

          <div className="col-6 col-xl-2 col-lg-3 col-md-4">
            <label className="form-label">{t.status}</label>
            <select
              className="form-select"
              value={categoryStatusFilter}
              onChange={(event) => setCategoryStatusFilter(event.target.value)}
            >
              <option value="all">{t.all}</option>
              <option value="has-products">{t.hasProducts}</option>
              <option value="empty">{t.emptyCategory}</option>
            </select>
          </div>

          <div className="col-6 col-xl-2 col-lg-3 col-md-4">
            <label className="form-label">{t.sortCategories}</label>
            <select
              className="form-select"
              value={categorySort}
              onChange={(event) => setCategorySort(event.target.value)}
            >
              <option value="newest">{t.newest}</option>
              <option value="oldest">{t.oldest}</option>
              <option value="name-asc">{t.nameAZ}</option>
              <option value="name-desc">{t.nameZA}</option>
            </select>
          </div>

          <div className="col-12 col-xl-2 col-lg-4 col-md-4">
            <div className="admin-filter-end">
              <button
                type="button"
                className="btn btn-outline-secondary admin-clear-filter-btn"
                onClick={clearCategoryFilters}
                disabled={!hasCategoryFilters}
              >
                <i className="bi bi-x-circle me-2" aria-hidden="true"></i>
                {t.clearFilters}
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="admin-panel admin-categories-table-panel">
        {filteredCategories.length === 0 ? (
          <div className="admin-categories-state">
            <i className="bi bi-inboxes" aria-hidden="true"></i>
            <span>{t.noCategoriesFound}</span>
          </div>
        ) : (
          <>
          <div className="table-responsive admin-categories-table-wrap">
            <table className="table align-middle admin-categories-table mb-0">
              <thead>
                <tr>
                  <th>{t.category}</th>
                  <th>{t.description}</th>
                  <th>{t.productsLabel}</th>
                  <th>{t.status}</th>
                  <th>{t.actions}</th>
                </tr>
              </thead>
              <tbody>
                {filteredCategories.map((category) => {
                  const isSelected = String(selectedCategoryId) === String(category.id);

                  return (
                    <tr
                      key={category.id}
                      className={isSelected ? "admin-category-row-selected" : ""}
                    >
                      <td>
                        <button
                          type="button"
                          className="admin-category-select-button"
                          onClick={() => {
                            setSelectedCategoryId(category.id);
                            setProductSearch("");
                          }}
                        >
                          <span className="admin-category-identity">
                            <span className="admin-category-thumb-wrap">
                              {category.image_url ? (
                                <img
                                  src={resolveBackendMediaUrl(category.image_url)}
                                  alt={displayCategory(category)}
                                  className="admin-category-thumb"
                                />
                              ) : (
                                <span className="admin-category-thumb-placeholder">
                                  <i className="bi bi-grid-3x3-gap" aria-hidden="true"></i>
                                </span>
                              )}
                            </span>
                            <span>
                              <strong>{displayCategory(category)}</strong>
                              <small>
                                {t.id} #{category.id}
                              </small>
                            </span>
                          </span>
                        </button>
                      </td>
                      <td>{category.description || t.noDescription}</td>
                      <td>
                        <span className="admin-category-count">{category.productCount}</span>
                      </td>
                      <td>
                        {category.productCount > 0 ? (
                          <span className="badge bg-success">{t.hasProducts}</span>
                        ) : (
                          <span className="badge bg-warning text-dark">{t.emptyCategory}</span>
                        )}
                      </td>
                      <td>
                        <div className="admin-category-actions">
                          <button
                            className="btn btn-sm btn-outline-primary"
                            type="button"
                            onClick={() => {
                              setSelectedCategoryId(category.id);
                              setProductSearch("");
                            }}
                          >
                            <i className="bi bi-eye me-1" aria-hidden="true"></i>
                            {t.viewProducts}
                          </button>
                          <button
                            className="btn btn-sm btn-warning"
                            type="button"
                            onClick={() => editCategory(category)}
                          >
                            <i className="bi bi-pencil-square me-1" aria-hidden="true"></i>
                            {t.edit}
                          </button>
                          <button
                            className="btn btn-sm btn-danger"
                            type="button"
                            onClick={() => deleteCategory(category)}
                          >
                            <i className="bi bi-trash me-1" aria-hidden="true"></i>
                            {t.delete}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="admin-categories-mobile-list">
            {filteredCategories.map((category) => {
              const isSelected = String(selectedCategoryId) === String(category.id);

              return (
                <article
                  className={`admin-category-mobile-card ${isSelected ? "is-selected" : ""}`}
                  key={category.id}
                >
                  <div className="admin-category-mobile-head">
                    <span className="admin-category-thumb-wrap">
                      {category.image_url ? (
                        <img
                          src={resolveBackendMediaUrl(category.image_url)}
                          alt={displayCategory(category)}
                          className="admin-category-thumb"
                        />
                      ) : (
                        <span className="admin-category-thumb-placeholder">
                          <i className="bi bi-grid-3x3-gap" aria-hidden="true"></i>
                        </span>
                      )}
                    </span>
                    <span>
                      <strong>{displayCategory(category)}</strong>
                      <small>{t.id} #{category.id}</small>
                    </span>
                    {category.productCount > 0 ? (
                      <span className="badge bg-success">{t.hasProducts}</span>
                    ) : (
                      <span className="badge bg-warning text-dark">{t.emptyCategory}</span>
                    )}
                  </div>
                  <p>{category.description || t.noDescription}</p>
                  <div className="admin-category-mobile-meta">
                    <span>
                      <i className="bi bi-box-seam" aria-hidden="true"></i>
                      {t.productsLabel}
                    </span>
                    <strong>{category.productCount}</strong>
                  </div>
                  <div className="admin-category-actions">
                    <button
                      className="btn btn-sm btn-outline-primary"
                      type="button"
                      onClick={() => {
                        setSelectedCategoryId(category.id);
                        setProductSearch("");
                      }}
                    >
                      <i className="bi bi-eye me-1" aria-hidden="true"></i>
                      {t.viewProducts}
                    </button>
                    <button
                      className="btn btn-sm btn-warning"
                      type="button"
                      onClick={() => editCategory(category)}
                    >
                      <i className="bi bi-pencil-square me-1" aria-hidden="true"></i>
                      {t.edit}
                    </button>
                    <button
                      className="btn btn-sm btn-danger"
                      type="button"
                      onClick={() => deleteCategory(category)}
                    >
                      <i className="bi bi-trash me-1" aria-hidden="true"></i>
                      {t.delete}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          </>
        )}
      </section>

      <section className="admin-panel admin-category-products-panel">
        <div className="admin-panel-header">
          <div>
            <h2>{selectedCategory ? displayCategory(selectedCategory) : t.selectCategory}</h2>
          </div>

          {selectedCategory && (
            <button
              type="button"
              className="btn btn-outline-secondary"
              onClick={() => {
                setSelectedCategoryId(null);
                setProductSearch("");
              }}
            >
              <i className="bi bi-x-circle me-2" aria-hidden="true"></i>
              {t.clearCategoryFilter}
            </button>
          )}
        </div>

        {selectedCategory ? (
          <>
            <div className="admin-categories-detail-grid">
              <div>
                <span>{t.productsLabel}</span>
                <strong>{selectedProductSummary.total}</strong>
              </div>
              <div>
                <span>{t.lowStock}</span>
                <strong>{selectedProductSummary.lowStock}</strong>
              </div>
              <div>
                <span>{t.outOfStock}</span>
                <strong>{selectedProductSummary.outOfStock}</strong>
              </div>
            </div>

            <div className="admin-category-products-toolbar">
              <label className="form-label">{t.searchProductsInCategory}</label>
              <div className="admin-category-input-icon">
                <i className="bi bi-search" aria-hidden="true"></i>
                <input
                  className="form-control"
                  type="search"
                  placeholder={t.searchProductsInCategoryPlaceholder}
                  value={productSearch}
                  onChange={(event) => setProductSearch(event.target.value)}
                />
              </div>
            </div>

            {selectedCategoryProducts.length === 0 ? (
              <div className="admin-categories-state compact">
                {productSearch ? t.noProductsMatchCategorySearch : t.noProductsInCategory}
              </div>
            ) : (
              <>
              <div className="table-responsive admin-category-products-table-wrap">
                <table className="table align-middle admin-category-products-table mb-0">
                  <thead>
                    <tr>
                      <th>{t.product}</th>
                      <th>{t.productCodeSku}</th>
                      <th>{t.price}</th>
                      <th>{t.stock}</th>
                      <th>{t.stockStatus}</th>
                      <th>{t.visibility}</th>
                      <th>{t.actions}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedCategoryProducts.map((product) => {
                      const stockStatus = getStockStatus(product);

                      return (
                        <tr key={product.id} className={stockStatus.rowClassName}>
                          <td>
                            <div className="admin-category-product-identity">
                              <span className="admin-category-product-image">
                                {product.image_url ? (
                                  <img src={resolveBackendMediaUrl(product.image_url)} alt={product.name} />
                                ) : (
                                  <span>{(product.name || "?").charAt(0)}</span>
                                )}
                              </span>
                              <span>
                                <strong>{product.name}</strong>
                                <small>
                                  {t.id} #{product.id}
                                </small>
                              </span>
                            </div>
                          </td>
                          <td>{product.product_code || t.notAvailable}</td>
                          <td>${Number(product.selling_price ?? 0).toFixed(2)}</td>
                          <td>
                            <strong className="admin-product-table-stock">
                              {Number(product.stock || 0)}
                            </strong>
                          </td>
                          <td>
                            <span className={stockStatus.className}>
                              <i className={`bi ${stockStatus.icon}`} aria-hidden="true"></i>
                              {stockStatus.label}
                            </span>
                          </td>
                          <td>{product.is_active ? t.visible : t.hidden}</td>
                          <td>
                            <div className="admin-category-product-actions">
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                onClick={() => openProductEdit(product)}
                              >
                                <i className="bi bi-pencil-square me-1" aria-hidden="true"></i>
                                {t.editProduct}
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-dark"
                                onClick={() => navigate(`/product/${product.id}`)}
                              >
                                <i className="bi bi-box-arrow-up-right me-1" aria-hidden="true"></i>
                                {t.view}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="admin-category-products-mobile-list">
                {selectedCategoryProducts.map((product) => {
                  const stockStatus = getStockStatus(product);

                  return (
                    <article
                      className={`admin-category-product-mobile-card ${stockStatus.rowClassName}`}
                      key={product.id}
                    >
                      <div className="admin-category-product-mobile-head">
                        <span className="admin-category-product-image">
                          {product.image_url ? (
                            <img src={resolveBackendMediaUrl(product.image_url)} alt={product.name} />
                          ) : (
                            <span>{(product.name || "?").charAt(0)}</span>
                          )}
                        </span>
                        <span>
                          <strong>{product.name}</strong>
                          <small>{t.id} #{product.id} · {product.product_code || t.notAvailable}</small>
                        </span>
                      </div>
                      <div className="admin-category-product-mobile-metrics">
                        <div>
                          <span>{t.price}</span>
                          <strong>${Number(product.selling_price ?? 0).toFixed(2)}</strong>
                        </div>
                        <div>
                          <span>{t.stock}</span>
                          <strong>{Number(product.stock || 0)}</strong>
                        </div>
                      </div>
                      <div className="admin-category-product-mobile-status">
                        <span className={stockStatus.className}>
                          <i className={`bi ${stockStatus.icon}`} aria-hidden="true"></i>
                          {stockStatus.label}
                        </span>
                        <span className="badge text-bg-light">
                          {product.is_active ? t.visible : t.hidden}
                        </span>
                      </div>
                      <div className="admin-category-product-actions">
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => openProductEdit(product)}
                        >
                          <i className="bi bi-pencil-square me-1" aria-hidden="true"></i>
                          {t.editProduct}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-dark"
                          onClick={() => navigate(`/product/${product.id}`)}
                        >
                          <i className="bi bi-box-arrow-up-right me-1" aria-hidden="true"></i>
                          {t.view}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
              </>
            )}
          </>
        ) : (
          <div className="admin-categories-state compact">{t.selectCategoryToViewProducts}</div>
        )}
      </section>
    </div>
  );
}

export default AdminCategories;
