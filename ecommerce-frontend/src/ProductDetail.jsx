import "./product-detail.css";
import "./home-shop.css";
import { ProductDetailDisclosure, ProductMobilePurchase } from "./components/ProductDetailPresentation";
import { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { resolveBackendMediaUrl } from "./utils/mediaUrl";
import { Link, useParams } from "react-router-dom";
import langData, { getCategoryDisplayName } from "./lang";
import { notify } from "./utils/notify";
import ProductMediaViewer from "./components/ProductMediaViewer";
import {
  normalizeVariantColorKey,
  sameVariantColor,
  variantColorOptions as getVariantColorOptions,
} from "./utils/variantColors";
import { compareVariantSizes } from "./utils/variantSizes";
import { PRODUCT_CONTACT_LINKS } from "./utils/productContactLinks";

const getProductFamilyKey = (product) => {
  const category = (product?.category?.name || "").toLowerCase();
  return `category:${product?.category_id || category || "none"}`;
};

const optionSignature = (options = {}) =>
  ["variantId", "color", "size", "storage", "ram", "screenSize"]
    .map((key) => `${key}:${options[key] || ""}`)
    .join("|");

const getColorSwatch = (color = "") => {
  const normalized = normalizeVariantColorKey(color);
  const swatches = {
    black: "#111827",
    brown: "#92400e",
    white: "#f8fafc",
    gray: "#6b7280",
    grey: "#6b7280",
    blue: "#2563eb",
    navy: "#1e3a8a",
    red: "#dc2626",
    green: "#16a34a",
    yellow: "#facc15",
  };

  return swatches[normalized] || "#dbeafe";
};

function ProductDetail({ lang }) {
  const t = langData[lang] || langData.EN;
  const displayCategoryName = (categoryName) =>
    getCategoryDisplayName(categoryName, t) || t.noCategory;
  const { id } = useParams();
  const buyPanel = useRef(null);
  const [product, setProduct] = useState(null);
  const [similarProducts, setSimilarProducts] = useState([]);
  const [mainImage, setMainImage] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [selectedColor, setSelectedColor] = useState("");
  const [selectedStorage, setSelectedStorage] = useState("");
  const [activeTab, setActiveTab] = useState("overview");
  const [actionProcessing, setActionProcessing] = useState(false);
  const [isMediaFullscreen, setIsMediaFullscreen] = useState(false);

  useEffect(() => {
    const fetchProduct = async () => {
      try {
        setProduct(null);
        setSimilarProducts([]);
        setQuantity(1);
        setActiveTab("overview");

        const [productRes, productsRes] = await Promise.all([
          axios.get(`/products/${id}`),
          axios.get("/products"),
        ]);

        const currentProduct = productRes.data;
        const products = Array.isArray(productsRes.data) ? productsRes.data : [];
        const currentFamilyKey = getProductFamilyKey(currentProduct);

        setProduct(currentProduct);
        setMainImage(resolveBackendMediaUrl(currentProduct.image_url || ""));
        const firstRealVariant =
          (currentProduct.variants || []).find(
            (variant) =>
              variant?.is_active !== false &&
              Number(variant?.stock_quantity || 0) > 0 &&
              (normalizeVariantColorKey(variant?.color) || variant?.size)
          ) ||
          (currentProduct.variants || []).find(
            (variant) =>
              variant?.is_active !== false &&
              (normalizeVariantColorKey(variant?.color) || variant?.size)
          );

        setSelectedColor(firstRealVariant?.color || "");
        setSelectedStorage(firstRealVariant?.size || "");
        setSimilarProducts(
          products
            .filter((item) => item.id !== currentProduct.id)
            .filter((item) => getProductFamilyKey(item) === currentFamilyKey)
            .filter((item) => item.is_active !== false)
            .slice(0, 5)
        );
      } catch (error) {
        console.error(error);
      }
    };

    fetchProduct();
  }, [id]);

  const activeVariants = useMemo(
    () =>
      (product?.variants || [])
        .filter((variant) => variant?.is_active !== false)
        .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0)),
    [product]
  );
  const realVariants = useMemo(
    () => activeVariants.filter((variant) => normalizeVariantColorKey(variant?.color) || variant?.size),
    [activeVariants]
  );
  const hasRealVariants = realVariants.length > 0;
  const defaultVariant = useMemo(
    () => activeVariants.find((variant) => !normalizeVariantColorKey(variant?.color) && !variant?.size) || activeVariants[0] || null,
    [activeVariants]
  );
  const variantColorOptions = useMemo(
    () => getVariantColorOptions(realVariants),
    [realVariants]
  );
  const colorRequired = variantColorOptions.length > 0;
  const hasAvailableColor = (color) =>
    realVariants.some(
      (variant) => sameVariantColor(variant.color, color) && Number(variant.stock_quantity || 0) > 0
    );
  const hasAvailableSize = (size, color = selectedColor) =>
    realVariants.some(
      (variant) =>
        variant.size === size &&
        (!color || !normalizeVariantColorKey(variant.color) || sameVariantColor(variant.color, color)) &&
        Number(variant.stock_quantity || 0) > 0
    );
  const variantSizeOptions = useMemo(
    () =>
      Array.from(
        new Set(
          realVariants
            .filter((variant) => !selectedColor || !normalizeVariantColorKey(variant.color) || sameVariantColor(variant.color, selectedColor))
            .map((variant) => variant.size)
            .filter(Boolean)
        )
      ).sort(compareVariantSizes),
    [realVariants, selectedColor]
  );
  const allVariantSizeOptions = useMemo(
    () => Array.from(new Set(realVariants.map((variant) => variant.size).filter(Boolean))),
    [realVariants]
  );
  const sizeRequired = allVariantSizeOptions.length > 0;
  const selectedVariant = useMemo(() => {
    if (!hasRealVariants) return defaultVariant;
    if (colorRequired && !selectedColor) return null;
    if (sizeRequired && !selectedStorage) return null;

    return (
      realVariants.find(
        (variant) =>
          (!colorRequired || !normalizeVariantColorKey(variant.color) || sameVariantColor(variant.color, selectedColor)) &&
          (!sizeRequired || !variant.size || variant.size === selectedStorage)
      ) || null
    );
  }, [
    colorRequired,
    defaultVariant,
    hasRealVariants,
    realVariants,
    selectedColor,
    selectedStorage,
    sizeRequired,
  ]);
  const selectedUnitPrice = Number(selectedVariant?.selling_price ?? product?.selling_price ?? 0);
  const selectedOriginalPrice = Number(selectedVariant?.original_price ?? product?.original_price ?? 0);
  const selectedAvailableStock = Number(selectedVariant?.stock_quantity ?? product?.stock ?? 0);
  const totalPrice = selectedUnitPrice * quantity;
  const rawDiscountPercent =
    selectedOriginalPrice > selectedUnitPrice && selectedOriginalPrice > 0
      ? ((selectedOriginalPrice - selectedUnitPrice) / selectedOriginalPrice) * 100
      : 0;
  const discountPercent =
    rawDiscountPercent >= 29 && rawDiscountPercent <= 33
      ? 30
      : Math.floor(rawDiscountPercent);
  const mediaItems = useMemo(() => {
    if (!product) return [];

    const imageItems = [
      product.image_url,
      product.detail_image_1_url,
      product.detail_image_2_url,
      product.detail_image_3_url,
      ...(product.gallery || []).map((img) => img.image_url),
    ]
      .filter(Boolean)
      .map((url) => ({ type: "image", url: resolveBackendMediaUrl(url) }));

    if (product.video_url) {
      imageItems.push({ type: "video", url: product.video_url });
    }

    return imageItems.filter(
      (item, index, list) => list.findIndex((media) => media.url === item.url) === index
    );
  }, [product]);
  const currentMediaIndex = mediaItems.findIndex((media) => media.url === mainImage);
  const currentMedia = currentMediaIndex >= 0 ? mediaItems[currentMediaIndex] : mediaItems[0] || null;

  const getAddToCartErrorMessage = (error) => {
    const serverMessage = error.response?.data?.message || error.message || "";
    const normalizedMessage = serverMessage.toLowerCase();

    if (normalizedMessage.includes("cannot add more than available stock")) {
      return t.cannotAddMoreThanStock;
    }

    if (normalizedMessage.includes("not enough stock")) {
      return t.notEnoughStock;
    }

    return serverMessage || t.errorAddingToCart;
  };

  useEffect(() => {
    if (!mediaItems.length) {
      setMainImage("");
      return;
    }

    if (!mainImage || !mediaItems.some((media) => media.url === mainImage)) {
      setMainImage(mediaItems[0].url);
    }
  }, [mainImage, mediaItems]);

  useEffect(() => {
    if (quantity > selectedAvailableStock && selectedAvailableStock > 0) {
      setQuantity(selectedAvailableStock);
    }
  }, [quantity, selectedAvailableStock]);

  useEffect(() => {
    if (!hasRealVariants || !selectedColor || !sizeRequired) return;

    const currentSizeStillValid = realVariants.some(
      (variant) =>
        sameVariantColor(variant.color, selectedColor) &&
        variant.size === selectedStorage &&
        Number(variant.stock_quantity || 0) > 0
    );

    if (currentSizeStillValid) return;

    const nextSize = realVariants.find(
      (variant) =>
        sameVariantColor(variant.color, selectedColor) &&
        variant.size &&
        Number(variant.stock_quantity || 0) > 0
    )?.size;

    setSelectedStorage(nextSize || "");
  }, [hasRealVariants, realVariants, selectedColor, selectedStorage, sizeRequired]);

  const specRows = useMemo(() => {
    if (!product) return [];

    return [
      [t.productCodeSku, product.product_code],
      [t.category, displayCategoryName(product.category?.name)],
    ].filter(([, value]) => value);
  }, [product, t]);

  const buildSelectedOptions = (variant = selectedVariant) =>
    hasRealVariants
      ? {
          variantId: variant?.id || "",
          color: variant?.color || selectedColor,
          size: variant?.size || selectedStorage,
          storage: "",
          ram: "",
          screenSize: "",
        }
      : {
          variantId: variant?.id || "",
          color: "",
          size: "",
          storage: "",
          ram: "",
          screenSize: "",
        };

  const handleMainImageError = () => {
    const nextImage = mediaItems.find((media) => media.type === "image" && media.url !== mainImage);
    setMainImage(nextImage?.url || "");
  };

  const showMediaAt = (index) => {
    if (!mediaItems.length) return;
    const nextIndex = (index + mediaItems.length) % mediaItems.length;
    setMainImage(mediaItems[nextIndex].url);
  };

  const showPreviousMedia = () => showMediaAt((currentMediaIndex >= 0 ? currentMediaIndex : 0) - 1);
  const showNextMedia = () => showMediaAt((currentMediaIndex >= 0 ? currentMediaIndex : 0) + 1);

  const addCartLine = async ({ options, quantity: lineQuantity, variant = selectedVariant, unitPrice = selectedUnitPrice }) => {
    const token = localStorage.getItem("token");
    const availableStock = Number(variant?.stock_quantity ?? product.stock);

    if (token) {
      await axios.post("/cart/add", {
        product_id: product.id,
        product_variant_id: variant?.id || null,
        quantity: lineQuantity,
        options,
      });
      return;
    }

    const savedCart = localStorage.getItem("cart");
    const cart = savedCart ? JSON.parse(savedCart) : [];
    const lineSignature = optionSignature(options);
    const existingItem = cart.find(
      (item) =>
        item.id === product.id &&
        String(item.product_variant_id || "") === String(variant?.id || "") &&
        optionSignature(item.options || {}) === lineSignature
    );

    if (existingItem) {
      const newQty = existingItem.quantity + lineQuantity;

      if (newQty > availableStock) {
        throw new Error(t.cannotAddMoreThanStock);
      }

      localStorage.setItem(
        "cart",
        JSON.stringify(
          cart.map((item) =>
            item === existingItem ? { ...item, quantity: newQty, options } : item
          )
        )
      );
      return;
    }

    cart.push({
      id: product.id,
      product_variant_id: variant?.id || null,
      variant: variant || null,
      variant_sku: variant?.variant_sku || "",
      name: product.name,
      product_code: product.product_code || "",
      price: unitPrice,
      stock: availableStock,
      image_url: product.image_url,
      quantity: lineQuantity,
      options,
    });

    localStorage.setItem("cart", JSON.stringify(cart));
  };

  const addToCart = async () => {
    if (!product || actionProcessing) return false;

    if (hasRealVariants && !selectedVariant) {
      notify.error(t.selectVariant);
      return false;
    }

    if (selectedAvailableStock <= 0) {
      notify.error(t.thisProductOutOfStock);
      return false;
    }

    try {
      setActionProcessing(true);
      await addCartLine({
        options: buildSelectedOptions(),
        quantity,
        variant: selectedVariant,
        unitPrice: selectedUnitPrice,
      });
      window.dispatchEvent(new Event("cartUpdated"));
      notify.success(t.addedToCart);
      return true;
    } catch (error) {
      notify.error(getAddToCartErrorMessage(error));
      return false;
    } finally {
      setActionProcessing(false);
    }
  };

  const increaseQty = () => {
    if (quantity >= selectedAvailableStock) {
      notify.error(t.cannotAddMoreThanStock);
      return;
    }
    setQuantity((current) => current + 1);
  };

  const decreaseQty = () => {
    setQuantity((current) => Math.max(1, current - 1));
  };

  if (!product) {
    return <div className="container mt-4">{t.loading}</div>;
  }

  return (
    <main className="product-detail-page product-detail-compact">
      <header className="product-detail-heading">
        <Link to="/home" className="product-detail-back" aria-label={t.back}><i className="bi bi-arrow-left" aria-hidden="true" /></Link>
        <h1>{t.productDetails}</h1>
      </header>

      <section className="product-detail-hero">
        <div>
          <div className="product-detail-image-card">
            {discountPercent > 0 && (
              <span className="product-discount-badge">-{discountPercent}%</span>
            )}
            {mainImage === product.video_url ? (
              <video src={mainImage} controls />
            ) : (
              mainImage && <img src={mainImage} alt={product.name} onError={handleMainImageError} />
            )}
            {mediaItems.length > 1 && (
              <>
                <button
                  type="button"
                  className="product-gallery-nav product-gallery-prev"
                  onClick={showPreviousMedia}
                  aria-label={t.previous}
                >
                  <i className="bi bi-chevron-left" aria-hidden="true"></i>
                </button>
                <button
                  type="button"
                  className="product-gallery-nav product-gallery-next"
                  onClick={showNextMedia}
                  aria-label={t.next}
                >
                  <i className="bi bi-chevron-right" aria-hidden="true"></i>
                </button>
              </>
            )}
            {currentMedia && (
              <button
                type="button"
                className="product-gallery-fullscreen"
                onClick={() => setIsMediaFullscreen(true)}
                aria-label={t.fullScreen}
                title={t.fullScreen}
              >
                <i className="bi bi-arrows-fullscreen" aria-hidden="true"></i>
              </button>
            )}
          </div>

          <div className="product-detail-thumbs">
            {mediaItems
              .map((media) => (
                <button
                  type="button"
                  key={media.url}
                  className={mainImage === media.url ? "active" : ""}
                  aria-pressed={mainImage === media.url}
                  onClick={() => setMainImage(media.url)}
                >
                  {media.type === "video" ? (
                    <span className="product-video-thumb">▶</span>
                  ) : (
                    <img src={media.url} alt={product.name} />
                  )}
                </button>
              ))}
          </div>
        </div>

        <div className="product-detail-info" ref={buyPanel}>
          <h2 className="product-detail-name">{product.name}</h2>

          <div className="product-detail-meta product-rating-meta">
            <span className="product-review-empty">{t.noReviews}</span>
          </div>

          <div className="product-detail-price">
            ${selectedUnitPrice.toFixed(2)}
            {selectedOriginalPrice > selectedUnitPrice && (
                <span>${selectedOriginalPrice.toFixed(2)}</span>
              )}
            {discountPercent > 0 && (
              <strong className="product-price-discount">
                {discountPercent}% {t.off}
              </strong>
            )}
          </div>

          {product.product_code && (
            <p className="product-detail-short">
              <strong>{t.productCodeSku}:</strong> {product.product_code}
            </p>
          )}

          {hasRealVariants && variantColorOptions.length > 0 && (
            <div className="product-option-row">
              <strong>{t.color}:</strong>
              <div className="product-chip-options">
                {variantColorOptions.map(({ key, label }) => {
                  const available = hasAvailableColor(key);

                  return (
                  <button
                    type="button"
                    key={key}
                    className={`product-color-chip ${sameVariantColor(selectedColor, key) ? "active" : ""}`}
                    aria-pressed={sameVariantColor(selectedColor, key)}
                    disabled={!available}
                    onClick={() => {
                      setSelectedColor(realVariants.find((variant) => sameVariantColor(variant.color, key))?.color || "");
                      const firstMatchingSize = realVariants.find(
                        (variant) =>
                          sameVariantColor(variant.color, key) &&
                          variant.size &&
                          Number(variant.stock_quantity || 0) > 0
                      )?.size;
                      setSelectedStorage(firstMatchingSize || "");
                      setQuantity(1);
                    }}
                    title={available ? label : `${label} - ${t.outOfStock}`}
                  >
                    <span
                      className="product-color-dot"
                      style={{ backgroundColor: getColorSwatch(key) }}
                      aria-hidden="true"
                    ></span>
                    <span>{label}</span>
                    {!available && <small>{t.outOfStock}</small>}
                  </button>
                  );
                })}
              </div>
            </div>
          )}

          {hasRealVariants && variantSizeOptions.length > 0 && (
            <div className="product-option-row">
              <strong>{t.size}:</strong>
              <div className="product-chip-options">
                {variantSizeOptions.map((storage) => {
                  const available = hasAvailableSize(storage);

                  return (
                  <button
                    type="button"
                    key={storage}
                    className={selectedStorage === storage ? "active" : ""}
                    aria-pressed={selectedStorage === storage}
                    disabled={!available}
                    onClick={() => {
                      setSelectedStorage(storage);
                      setQuantity(1);
                    }}
                    title={available ? storage : `${storage} - ${t.outOfStock}`}
                  >
                    <span>{storage}</span>
                    {!available && <small>{t.outOfStock}</small>}
                  </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="product-quantity-total">
            <div className="product-option-row product-quantity-row">
              <strong>{t.quantity}:</strong>
              <div className="product-detail-quantity" aria-label={t.quantity}>
                <button
                  type="button"
                  onClick={decreaseQty}
                  disabled={quantity <= 1 || actionProcessing}
                  aria-label={t.decreaseQuantity}
                >
                  -
                </button>
                <span>{quantity}</span>
                <button
                  type="button"
                  onClick={increaseQty}
                  disabled={
                    actionProcessing ||
                    selectedAvailableStock <= 0 ||
                    quantity >= selectedAvailableStock ||
                    (hasRealVariants && !selectedVariant)
                  }
                  aria-label={t.increaseQuantity}
                >
                  +
                </button>
              </div>
            </div>

            <div className="product-total-price">
              <span className="product-total-label">{t.totalPrice}:</span>
              <span className="product-total-amount">${totalPrice.toFixed(2)}</span>
            </div>
          </div>

          <div className="product-detail-actions">
            <button
              type="button"
              className="btn btn-primary product-primary-cta"
              onClick={addToCart}
              disabled={
                actionProcessing ||
                selectedAvailableStock <= 0 ||
                (hasRealVariants && !selectedVariant)
              }
            >
              {actionProcessing
                ? t.saving
                : selectedAvailableStock > 0
                ? (
                  <>
                    <i className="bi bi-cart-plus" aria-hidden="true"></i>
                    {t.addToCart}
                  </>
                )
                : t.outOfStock}
            </button>
            <small className="product-contact-label">{t.productDetailUi.ask}</small>
            <a className="btn btn-outline-info product-contact-cta" href={PRODUCT_CONTACT_LINKS.telegram} target="_blank" rel="noreferrer">
              <i className="bi bi-telegram" aria-hidden="true"></i>
              {t.telegram}
            </a>
            <a
              className="btn btn-outline-primary product-contact-cta"
              href={PRODUCT_CONTACT_LINKS.messenger}
              target="_blank"
              rel="noreferrer"
            >
              <i className="bi bi-messenger" aria-hidden="true"></i>
              {t.messenger}
            </a>
          </div>

          <div className="product-trust-strip">
            <div>
              <span><i className="bi bi-shield-check" aria-hidden="true"></i></span>
              <strong>{t.qualityAssurance}</strong>
              <small>{t.qualityAssuranceText}</small>
            </div>
            <div>
              <span><i className="bi bi-truck" aria-hidden="true"></i></span>
              <strong>{t.deliveryService}</strong>
              <small>{t.deliveryServiceText}</small>
            </div>
            <div>
              <span><i className="bi bi-headset" aria-hidden="true"></i></span>
              <strong>{t.customerSupport}</strong>
              <small>{t.customerSupportText}</small>
            </div>
          </div>
        </div>
      </section>

      {isMediaFullscreen && currentMedia && (
        <ProductMediaViewer
          mediaItems={mediaItems}
          currentMedia={currentMedia}
          name={product.name}
          t={t}
          onSelect={showMediaAt}
          onPrevious={showPreviousMedia}
          onNext={showNextMedia}
          onClose={() => setIsMediaFullscreen(false)}
        />
      )}

      <section className="product-overview-card">
        <div className="product-tabs">
          <button
            type="button"
            className={activeTab === "overview" ? "active" : ""}
            aria-pressed={activeTab === "overview"}
            onClick={() => setActiveTab("overview")}
          >
            {t.overview}
          </button>
          <button
            type="button"
            className={activeTab === "reviews" ? "active" : ""}
            aria-pressed={activeTab === "reviews"}
            onClick={() => setActiveTab("reviews")}
          >
            {t.reviews}
          </button>
        </div>

        {activeTab === "overview" ? (
          <>
            {product.overview && (
              <ProductDetailDisclosure title={t.description}>
                <p className="product-overview-text">{product.overview}</p>
              </ProductDetailDisclosure>
            )}

            {specRows.length > 0 && (
              <ProductDetailDisclosure title={t.specifications}>
              <div className="product-spec-table">
                {specRows.filter(([label]) => label !== t.productCodeSku).map(([label, value]) => (
                  <div className="product-spec-row" key={label}>
                    <strong>{label}</strong>
                    <span>{value}</span>
                  </div>
                ))}
              </div>
              </ProductDetailDisclosure>
            )}
          </>
        ) : (
          <div className="text-center text-muted py-4">
            {t.noReviews}
          </div>
        )}
      </section>

      <section className="product-similar-card home-shop-compact">
        <div className="product-similar-heading">
          <h2>{t.similarProducts}</h2>
          <Link to={`/category/${product.category_id}`}>{t.viewAll} ›</Link>
        </div>

        {similarProducts.length === 0 ? (
          <div className="alert alert-secondary text-center">
            {t.noSimilarProducts}
          </div>
        ) : (
          <div className="product-similar-grid">
            {similarProducts.map((item) => (
              <Link
                to={`/product/${item.id}`}
                className="product-similar-tile shop-product-tile"
                key={item.id}
              >
                <span className="product-similar-image shop-product-image-wrap">
                  {item.image_url && <img src={resolveBackendMediaUrl(item.image_url)} alt={item.name} />}
                </span>
                <span className="product-similar-name shop-product-name">{item.name}</span>
                <span className="product-similar-price shop-product-price">
                  ${Number(item.selling_price || 0).toFixed(2)}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>
      <ProductMobilePurchase key={product.id} productId={product.id} target={buyPanel} price={totalPrice}
        disabled={actionProcessing || selectedAvailableStock <= 0 || (hasRealVariants && !selectedVariant)}
        onAdd={addToCart} label={actionProcessing ? t.saving : selectedAvailableStock > 0 ? t.addToCart : t.outOfStock} />
    </main>
  );
}

export default ProductDetail;
