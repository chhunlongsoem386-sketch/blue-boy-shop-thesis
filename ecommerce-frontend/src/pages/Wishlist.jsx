import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import langData from "../lang";
import { resolveBackendMediaUrl } from "../utils/mediaUrl";
import "./wishlist.css";

function Wishlist({ lang }) {
  const t = langData[lang] || langData.EN;
  const labelsRef = useRef(t);
  labelsRef.current = t;
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [removingIds, setRemovingIds] = useState(() => new Set());
  const removingRef = useRef(new Set());

  useEffect(() => {
    let ignore = false;

    axios.get("/me/wishlist")
      .then((response) => {
        if (ignore) return;
        const data = Array.isArray(response.data) ? response.data : response.data?.data;
        setProducts(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (ignore) return;
        setLoadFailed(true);
        toast.error(labelsRef.current.wishlistLoadFailed);
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => { ignore = true; };
  }, []);

  const removeProduct = async (product) => {
    const productId = String(product.id);
    if (removingRef.current.has(productId)) return;
    removingRef.current.add(productId);
    const previousIndex = products.findIndex((item) => String(item.id) === productId);
    setRemovingIds((current) => new Set(current).add(productId));
    setProducts((current) => current.filter((item) => String(item.id) !== productId));

    try {
      await axios.delete(`/me/wishlist/${product.id}`);
      toast.success(t.removedFromWishlist);
    } catch {
      setProducts((current) => {
        if (current.some((item) => String(item.id) === productId)) return current;
        const restored = [...current];
        restored.splice(Math.min(Math.max(previousIndex, 0), restored.length), 0, product);
        return restored;
      });
      toast.error(t.wishlistUpdateFailed);
    } finally {
      removingRef.current.delete(productId);
      setRemovingIds((current) => {
        const next = new Set(current);
        next.delete(productId);
        return next;
      });
    }
  };

  const continueShoppingLabel = t.cartUi?.continueShopping || t.backToShop;

  return (
    <main className="customer-wishlist-page">
      <div className="customer-wishlist-content">
        <header className="customer-wishlist-header">
          <Link className="customer-wishlist-back" to="/home">
            <i className="bi bi-arrow-left" aria-hidden="true" />
            <span>{t.back}</span>
          </Link>
          <div>
            <h1>{t.myWishlist}</h1>
            <p>{t.savedProducts}</p>
          </div>
        </header>

        <section aria-labelledby="customer-wishlist-products-title">
          <h2 id="customer-wishlist-products-title" className="customer-wishlist-section-title">
            {t.savedProducts}
          </h2>

          {loading && <p className="customer-wishlist-state" role="status">{t.wishlistLoading}</p>}

          {!loading && loadFailed && (
            <p className="customer-wishlist-state customer-wishlist-error" role="alert">
              {t.wishlistLoadFailed}
            </p>
          )}

          {!loading && !loadFailed && products.length === 0 && (
            <div className="customer-wishlist-empty">
              <i className="bi bi-heart" aria-hidden="true" />
              <h3>{t.wishlistEmptyTitle}</h3>
              <p>{t.wishlistEmptyMessage}</p>
              <Link className="customer-wishlist-continue" to="/home">
                {continueShoppingLabel}
              </Link>
            </div>
          )}

          {!loading && !loadFailed && products.length > 0 && (
            <div className="customer-wishlist-grid">
              {products.map((product) => {
                const price = Number(product.selling_price || 0);
                const originalPrice = Number(product.original_price || 0);
                const hasDiscount = originalPrice > price;

                return (
                  <article className="customer-wishlist-card" key={product.id}>
                    <Link className="customer-wishlist-card-link" to={`/product/${product.id}`}>
                      <span className="customer-wishlist-image-wrap">
                        {product.image_url ? (
                          <img src={resolveBackendMediaUrl(product.image_url)} alt={product.name || ""} />
                        ) : (
                          <span className="customer-wishlist-image-fallback" aria-hidden="true">
                            <i className="bi bi-image" />
                          </span>
                        )}
                        {hasDiscount && (
                          <span className="customer-wishlist-discount">
                            -{Math.round(((originalPrice - price) / originalPrice) * 100)}%
                          </span>
                        )}
                      </span>
                      <span className="customer-wishlist-product-name">{product.name}</span>
                      {product.product_code && <span className="customer-wishlist-product-code">{product.product_code}</span>}
                      <span className="customer-wishlist-price">
                        <strong>${price.toFixed(2)}</strong>
                        {hasDiscount && <del>${originalPrice.toFixed(2)}</del>}
                      </span>
                    </Link>
                    <button
                      type="button"
                      className="customer-wishlist-remove"
                      aria-label={t.removeFromWishlist}
                      aria-pressed="true"
                      disabled={removingIds.has(String(product.id))}
                      onClick={() => removeProduct(product)}
                    >
                      <i className="bi bi-heart-fill" aria-hidden="true" />
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

export default Wishlist;
