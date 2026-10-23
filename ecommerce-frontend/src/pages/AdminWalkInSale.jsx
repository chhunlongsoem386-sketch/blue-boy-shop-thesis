import "./admin-walk-in-sale.css";
import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { Link, Navigate, useNavigate } from "react-router-dom";
import langData from "../lang";
import { notify } from "../utils/notify";
import { WALK_IN_CART_HANDOFF_KEY } from "../utils/checkout";
import { resolveBackendMediaUrl } from "../utils/mediaUrl";

const getStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user") || "null");
  } catch {
    return null;
  }
};

const money = (value) => `$${Number(value || 0).toFixed(2)}`;

const getProductPrice = (product, variant) =>
  Number(variant?.selling_price ?? product?.selling_price ?? 0);

const getAvailableStock = (product, variant) =>
  Number(variant ? variant.stock_quantity : product?.stock || 0);

const getVariantLabel = (variant, t) => {
  if (!variant) return t.productLevelStock || t.product;

  return [variant.variant_sku, variant.color, variant.size].filter(Boolean).join(" / ") || t.variant;
};

function WalkInProductThumbnail({ product, variant }) {
  const [failedSources, setFailedSources] = useState([]);
  const source = [variant?.image_url, product.image_url].find(
    (url) => typeof url === "string" && url.trim() && !failedSources.includes(url)
  );
  const description = [product.name, variant?.color, variant?.size].filter(Boolean).join(" / ");

  return (
    <span className="walk-in-item-thumbnail">
      {source ? (
        <img key={source} src={resolveBackendMediaUrl(source)} alt={description}
          onError={() => setFailedSources((current) => [...current, source])} />
      ) : <i className="bi bi-box-seam" aria-hidden="true" />}
    </span>
  );
}

function AdminWalkInSale({ lang }) {
  const t = langData[lang] || langData.EN;
  const navigate = useNavigate();
  const user = getStoredUser();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [productId, setProductId] = useState("");
  const [variantId, setVariantId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [items, setItems] = useState([]);

  useEffect(() => {
    let ignore = false;

    const fetchProducts = async () => {
      try {
        setLoading(true);
        const res = await axios.get("/products");
        if (!ignore) {
          setProducts(Array.isArray(res.data) ? res.data : []);
        }
      } catch (error) {
        console.error(error);
        notify.error(t.failedToLoadProducts || t.failedToFetchOrders);
      } finally {
        if (!ignore) setLoading(false);
      }
    };

    fetchProducts();

    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    if (loading || products.length === 0 || !["admin", "staff"].includes(user?.role)) {
      return;
    }

    let handoff = null;

    try {
      handoff = JSON.parse(localStorage.getItem(WALK_IN_CART_HANDOFF_KEY) || "null");
    } catch {
      handoff = null;
    }

    if (!handoff || !Array.isArray(handoff.items) || handoff.items.length === 0) {
      return;
    }

    const preloadedItems = handoff.items
      .map((handoffItem) => {
        const product = products.find((candidate) => String(candidate.id) === String(handoffItem.product_id));
        if (!product) return null;

        const activeVariants = (product.variants || []).filter((variant) => variant.is_active !== false);
        const variant = handoffItem.product_variant_id
          ? activeVariants.find((candidate) => String(candidate.id) === String(handoffItem.product_variant_id))
          : null;

        if (activeVariants.length > 0 && !variant) return null;

        const quantity = Math.max(1, Number(handoffItem.quantity || 1));

        return {
          key: `${product.id}-${variant?.id || "product"}`,
          product,
          variant,
          quantity,
          price: getProductPrice(product, variant),
          stock: getAvailableStock(product, variant),
        };
      })
      .filter(Boolean);

    localStorage.removeItem(WALK_IN_CART_HANDOFF_KEY);

    if (preloadedItems.length === 0) {
      notify.warning(t.walkInCartHandoffEmpty || t.noItemsSelected);
      return;
    }

    setItems((current) => {
      const merged = new Map(current.map((item) => [item.key, item]));

      preloadedItems.forEach((item) => {
        const existing = merged.get(item.key);
        merged.set(
          item.key,
          existing
            ? { ...existing, quantity: existing.quantity + item.quantity }
            : item
        );
      });

      return Array.from(merged.values());
    });

    notify.info(t.cartTransferredToWalkInSale);
  }, [loading, products, t, user?.role]);

  const selectedProduct = useMemo(
    () => products.find((product) => String(product.id) === String(productId)) || null,
    [products, productId]
  );
  const activeVariants = useMemo(
    () => (selectedProduct?.variants || []).filter((variant) => variant.is_active !== false),
    [selectedProduct]
  );
  const selectedVariant = useMemo(
    () => activeVariants.find((variant) => String(variant.id) === String(variantId)) || null,
    [activeVariants, variantId]
  );
  const selectedStock = getAvailableStock(selectedProduct, selectedVariant);
  const selectedPrice = getProductPrice(selectedProduct, selectedVariant);
  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  if (!["admin", "staff"].includes(user?.role)) {
    return <Navigate to="/home" replace />;
  }

  const resetSelection = () => {
    setProductId("");
    setVariantId("");
    setQuantity(1);
  };

  const addItem = () => {
    if (!selectedProduct) {
      notify.error(t.selectProduct || t.product);
      return;
    }

    if (activeVariants.length > 0 && !selectedVariant) {
      notify.error(t.selectVariant);
      return;
    }

    const qty = Math.max(1, Number(quantity || 1));

    if (qty > selectedStock) {
        notify.error(t.cannotAddMoreThanAvailableStock || t.insufficientStock);
      return;
    }

    const key = `${selectedProduct.id}-${selectedVariant?.id || "product"}`;

    setItems((current) => {
      const existing = current.find((item) => item.key === key);

      if (existing) {
        return current.map((item) => {
          if (item.key !== key) return item;
          const nextQuantity = item.quantity + qty;

          if (nextQuantity > item.stock) {
            notify.error(t.cannotAddMoreThanAvailableStock || t.insufficientStock);
            return item;
          }

          return { ...item, quantity: nextQuantity };
        });
      }

      return [
        ...current,
        {
          key,
          product: selectedProduct,
          variant: selectedVariant,
          quantity: qty,
          price: selectedPrice,
          stock: selectedStock,
        },
      ];
    });

    resetSelection();
  };

  const removeItem = (key) => {
    setItems((current) => current.filter((item) => item.key !== key));
  };

  const submitSale = async () => {
    if (items.length === 0) {
      notify.error(t.noItemsSelected || t.noOrderItems || t.noReportData);
      return;
    }

    try {
      setSubmitting(true);
      const payload = {
        customer_name: customerName.trim() || undefined,
        customer_phone: customerPhone.trim() || undefined,
        locale: lang,
        payment_method: paymentMethod,
        cart: items.map((item) => ({
          id: item.product.id,
          product_variant_id: item.variant?.id || null,
          quantity: item.quantity,
          options: {
            color: item.variant?.color || null,
            size: item.variant?.size || null,
          },
        })),
      };
      const res = await axios.post("/orders/walk-in", payload);
      localStorage.removeItem(WALK_IN_CART_HANDOFF_KEY);
      notify.success(t.walkInSaleCreatedSuccessfully);
      navigate(`/admin/orders/${res.data?.order?.id}/detail`);
    } catch (error) {
      console.error(error.response?.data || error);
      const stockError = error.response?.data?.stock_error;

      if (error.response?.data?.error_code === "insufficient_stock" && stockError) {
        notify.error(
          (t.insufficientStockOrderStatus || t.failedToUpdateStatus)
            .replace("{item}", stockError.variant_sku || stockError.product_code || stockError.product_name || t.product)
            .replace(
              "{options}",
              stockError.selected_color || stockError.selected_size
                ? ` (${[stockError.selected_color, stockError.selected_size].filter(Boolean).join(" / ")})`
                : ""
            )
            .replace("{required}", stockError.required_quantity)
            .replace("{available}", stockError.available_stock)
        );
      } else {
        notify.error(error.response?.data?.message || t.walkInSaleFailed);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="admin-walk-in-sale-page walk-in-cleanup">
      <section className="admin-orders-header">
        <div>
          <h1>{t.createWalkInSale}</h1>
        </div>
        <Link to="/admin/orders" className="btn btn-outline-secondary btn-sm">
          <i className="bi bi-arrow-left me-1" aria-hidden="true"></i>
          {t.backToOrders}
        </Link>
      </section>

      <div className="admin-walk-in-sale-grid">
        <section className="admin-panel walk-in-sale-form">
          <h2>{t.walkInSaleDetails}</h2>

          <div className="walk-in-customer-section">
            <h3>{t.customer}</h3>
            <div className="walk-in-customer-fields">
              <label>
                <span>{t.walkInCustomerNameOptional}</span>
                <input
                  className="form-control"
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                  placeholder={t.walkInCustomer}
                />
              </label>

              <label>
                <span>{t.walkInPhoneOptional}</span>
                <input
                  className="form-control"
                  value={customerPhone}
                  onChange={(event) => setCustomerPhone(event.target.value)}
                  placeholder={t.phoneNumber}
                />
              </label>
            </div>
          </div>

          <div className="walk-in-product-section">
            <h3>{t.addProduct}</h3>
            <label>
              <span>{t.product}</span>
              <select
                className="form-select"
                value={productId}
                onChange={(event) => {
                  setProductId(event.target.value);
                  setVariantId("");
                }}
              >
                <option value="">{t.selectProduct}</option>
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.product_code ? `${product.product_code} - ` : ""}
                    {product.name}
                  </option>
                ))}
              </select>
            </label>

            {selectedProduct && activeVariants.length > 0 && (
              <label>
                <span>{t.variant}</span>
                <select
                  className="form-select"
                  value={variantId}
                  onChange={(event) => setVariantId(event.target.value)}
                >
                  <option value="">{t.selectVariant}</option>
                  {activeVariants.map((variant) => (
                    <option key={variant.id} value={variant.id}>
                      {getVariantLabel(variant, t)}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {selectedProduct && (activeVariants.length === 0 || selectedVariant) && (
              <div className="walk-in-selected-preview">
                <WalkInProductThumbnail product={selectedProduct} variant={selectedVariant} />
                <div className="walk-in-preview-info">
                  <strong className="walk-in-preview-name">{selectedProduct.name}</strong>
                  <dl className="walk-in-preview-attributes">
                    <div><dt>{t.sku}</dt><dd>{selectedVariant?.variant_sku || selectedProduct.product_code || t.notAvailable}</dd></div>
                    {selectedVariant?.color && <div><dt>{t.color}</dt><dd>{selectedVariant.color}</dd></div>}
                    {selectedVariant?.size && <div><dt>{t.size}</dt><dd>{selectedVariant.size}</dd></div>}
                  </dl>
                  <div className="walk-in-sale-stock-row">
                    <span>{t.availableStock}</span>
                    <strong>{selectedStock}</strong>
                    <span>{t.unitPrice}</span>
                    <strong>{money(selectedPrice)}</strong>
                  </div>
                </div>
              </div>
            )}

            <div className="walk-in-add-row">
              <label>
                <span>{t.quantity}</span>
                <input
                  className="form-control"
                  type="number"
                  min="1"
                  max={Math.max(1, selectedStock)}
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                />
              </label>

              <button
                type="button"
                className="btn btn-primary walk-in-add-button"
                onClick={addItem}
                disabled={loading}
              >
                <i className="bi bi-plus-lg me-1" aria-hidden="true"></i>
                {t.addSaleItem}
              </button>
            </div>
          </div>
        </section>

        <section className="admin-panel walk-in-sale-summary">
          <h2>{t.orderSummary}</h2>

          <div className="walk-in-sale-items">
            {items.length === 0 ? (
              <div className="walk-in-empty">
                <i className="bi bi-bag" aria-hidden="true" />
                <div><strong>{t.walkInNoItemsAdded}</strong><p>{t.walkInAddProductHint}</p></div>
              </div>
            ) : (
              items.map((item) => (
                <article key={item.key}>
                  <WalkInProductThumbnail product={item.product} variant={item.variant} />
                  <div className="walk-in-item-info">
                    <strong>{item.product.name}</strong>
                    <small>{getVariantLabel(item.variant, t)}</small>
                    <small>
                      {item.quantity} × {money(item.price)}
                    </small>
                  </div>
                  <strong className="walk-in-line-total">{money(item.price * item.quantity)}</strong>
                  <button
                    type="button"
                    className="btn btn-outline-danger btn-sm walk-in-remove"
                    aria-label={`${t.remove}: ${item.product.name}`}
                    title={t.remove}
                    onClick={() => removeItem(item.key)}
                  >
                    <i className="bi bi-trash" aria-hidden="true" />
                  </button>
                </article>
              ))
            )}
          </div>

          <fieldset className="walk-in-sale-payment">
            <legend>{t.paymentMethod}</legend>
            <div>
              {["Cash", "ABA", "ACLEDA", "KHQR"].map((method) => (
                <label key={method} className={paymentMethod === method ? "is-selected" : ""}>
                  <input
                    type="radio"
                    name="walk_in_payment_method"
                    checked={paymentMethod === method}
                    onChange={() => setPaymentMethod(method)}
                  />
                  {method === "Cash" ? <i className="bi bi-cash-stack walk-in-payment-icon" aria-hidden="true" /> : (
                    <img className="walk-in-payment-logo" src={`/assets/brands/${method.toLowerCase()}.png`} alt="" />
                  )}
                  <span>{method === "Cash" ? t.paymentCash : method}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="walk-in-sale-total">
            <span>{t.total}</span>
            <strong>{money(total)}</strong>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            disabled={submitting || items.length === 0}
            onClick={submitSale}
          >
            <i className="bi bi-cash-coin me-1" aria-hidden="true"></i>
            {submitting ? t.loading : t.createSale}
          </button>
        </section>
      </div>
    </div>
  );
}

export default AdminWalkInSale;
