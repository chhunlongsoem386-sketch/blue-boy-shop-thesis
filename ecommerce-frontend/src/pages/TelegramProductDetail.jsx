import { useTelegramProductNavigation } from "../context/telegramProductNavigation";
import { useTelegramTheme } from "../context/telegramTheme";
import { readyTelegram } from "../utils/telegramBridge";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import axios from "axios";
import { resolveBackendMediaUrl } from "../utils/mediaUrl";
import { useTelegramLanguage } from "../context/useTelegramLanguage";
import TelegramAddToCart from "../components/TelegramAddToCart";
import ProductMediaViewer from "../components/ProductMediaViewer";
import { PRODUCT_CONTACT_LINKS } from "../utils/productContactLinks";
import { getVariantColorSwatch, normalizeVariantColorKey, sameVariantColor, variantColorOptions } from "../utils/variantColors";
import { compareVariantSizes } from "../utils/variantSizes";
import "./telegram-mini-app.css";
import "./telegram-shop.css";
import "./telegram-product-detail.css";

function ProductThumbnail({ url }) {
  const [failed, setFailed] = useState(false);
  return failed ? <i className="bi bi-image" aria-hidden="true" />
    : <img src={url} alt="" onError={() => setFailed(true)} />;
}

function ProductContent({ product, theme }) {
  const { t } = useTelegramLanguage();
  const active = (product.variants || []).filter((v) => v.is_active !== false).sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0));
  const variants = active.filter((v) => normalizeVariantColorKey(v.color) || v.size);
  const initial = variants.find((v) => Number(v.stock_quantity || 0) > 0) || variants[0];
  const [color, setColor] = useState(normalizeVariantColorKey(initial?.color));
  const [size, setSize] = useState(initial?.size || "");
  const colors = variantColorOptions(variants);
  const needsSize = variants.some((v) => v.size);
  const sizes = [...new Set(variants.filter((v) => !color || !normalizeVariantColorKey(v.color) || sameVariantColor(v.color, color)).map((v) => v.size).filter(Boolean))].sort(compareVariantSizes);
  const selected = variants.length ? ((colors.length && !color) || (needsSize && !size) ? null : variants.find((v) => (!colors.length || !normalizeVariantColorKey(v.color) || sameVariantColor(v.color, color)) && (!needsSize || !v.size || v.size === size)))
    : active.find((v) => !normalizeVariantColorKey(v.color) && !v.size) || active[0];
  const price = Number(selected?.selling_price ?? product.selling_price ?? 0);
  const original = Number(selected?.original_price ?? product.original_price ?? 0);
  const stock = Number(selected?.stock_quantity ?? product.stock ?? 0);
  const images = [...new Set([product.image_url, product.detail_image_1_url, product.detail_image_2_url, product.detail_image_3_url, ...(product.gallery || []).map((image) => image.image_url)].filter(Boolean).map(resolveBackendMediaUrl))];
  const [image, setImage] = useState(images[0]);
  const [failed, setFailed] = useState(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const mediaItems = images.map((url) => ({ type: "image", url }));
  const currentImageIndex = images.indexOf(image);
  const selectImage = (index) => {
    if (!images.length) return;
    setImage(images[(index + images.length) % images.length]);
  };
  return <article className="telegram-product">
    <div className="telegram-product__gallery">
      <div className="telegram-product__media">
        {image && failed !== image ? <button className="telegram-product__image-open" type="button" aria-label={t.fullScreen} title={t.fullScreen} onClick={() => setViewerOpen(true)}>
          <img className="telegram-product__image" src={image} alt={product.name} onError={() => setFailed(image)} />
          <span className="telegram-product__image-expand" aria-hidden="true"><i className="bi bi-arrows-fullscreen" /></span>
        </button> : <div className="telegram-product__placeholder" role="img" aria-label={t.noProductImage}>{(product.name || "?").charAt(0)}</div>}
      </div>
      {images.length > 1 && <div className="telegram-product__thumbnails" role="group" aria-label={t.productImages}>{images.map((url, index) => <button key={url} type="button" aria-pressed={image === url} aria-label={t.viewProductImage.replace("{number}", index + 1)} onClick={() => setImage(url)}><ProductThumbnail url={url} /></button>)}</div>}
    </div>
    <div className="telegram-product__purchase">
      <h1>{product.name}</h1>
      <p className="telegram-product__price"><strong>${price.toFixed(2)}</strong>{original > price && <> <del>${original.toFixed(2)}</del> <span className="telegram-product__discount">-{Math.round((original - price) / original * 100)}%</span></>}</p>
      {product.product_code && <p className="telegram-product__code">{t.productCodeSku}: {product.product_code}</p>}
      {colors.length > 0 && <fieldset><legend>{t.color}</legend><div className="telegram-product__options">{colors.map(({ key, label }) => <button key={key} type="button" aria-pressed={color === key} disabled={!variants.some((v) => sameVariantColor(v.color, key) && Number(v.stock_quantity || 0) > 0)} onClick={() => { setColor(key); setSize(variants.find((v) => sameVariantColor(v.color, key) && v.size && Number(v.stock_quantity || 0) > 0)?.size || ""); }}>{color === key && <i className="bi bi-check" aria-hidden="true" />}<span className="product-color-dot telegram-product__color-dot" style={{ backgroundColor: getVariantColorSwatch(key) }} aria-hidden="true" />{label}</button>)}</div></fieldset>}
      {sizes.length > 0 && <fieldset><legend>{t.size}</legend><div className="telegram-product__options">{sizes.map((value) => <button key={value} type="button" aria-pressed={size === value} disabled={!variants.some((v) => v.size === value && (!color || !normalizeVariantColorKey(v.color) || sameVariantColor(v.color, color)) && Number(v.stock_quantity || 0) > 0)} onClick={() => setSize(value)}>{size === value && <i className="bi bi-check" aria-hidden="true" />}{value}</button>)}</div></fieldset>}
      <TelegramAddToCart product={product} selectedVariant={selected} stock={stock} />
      <div className="telegram-product__contact">
        <p>{t.productDetailUi.ask}</p>
        <a href={PRODUCT_CONTACT_LINKS.telegram} target="_blank" rel="noreferrer"><i className="bi bi-telegram" aria-hidden="true" />{t.telegram}</a>
        <a href={PRODUCT_CONTACT_LINKS.messenger} target="_blank" rel="noreferrer"><i className="bi bi-messenger" aria-hidden="true" />{t.messenger}</a>
      </div>
    </div>
    <div className="telegram-product__trust">
      <div><span><i className="bi bi-shield-check" aria-hidden="true" /></span><strong>{t.qualityAssurance}</strong><small>{t.qualityAssuranceText}</small></div>
      <div><span><i className="bi bi-truck" aria-hidden="true" /></span><strong>{t.deliveryService}</strong><small>{t.deliveryServiceText}</small></div>
      <div><span><i className="bi bi-headset" aria-hidden="true" /></span><strong>{t.customerSupport}</strong><small>{t.customerSupportText}</small></div>
    </div>
    {product.overview && <section className="telegram-product__details"><h2>{t.description}</h2><p className="telegram-product__description">{product.overview}</p></section>}
    {viewerOpen && image && <ProductMediaViewer
      mediaItems={mediaItems}
      currentMedia={mediaItems[currentImageIndex >= 0 ? currentImageIndex : 0]}
      name={product.name}
      t={t}
      theme={theme}
      onSelect={selectImage}
      onPrevious={() => selectImage((currentImageIndex >= 0 ? currentImageIndex : 0) - 1)}
      onNext={() => selectImage((currentImageIndex >= 0 ? currentImageIndex : 0) + 1)}
      onClose={() => setViewerOpen(false)}
    />}
  </article>;
}

export default function TelegramProductDetail() {
  const { t } = useTelegramLanguage();
  const { id } = useParams();
  const productNavigation = useTelegramProductNavigation();
  useEffect(() => { productNavigation.visited(id); }, [id, productNavigation]);
  const [webApp] = useState(() => window.Telegram?.WebApp);
  const { theme } = useTelegramTheme();
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { if (webApp) readyTelegram(webApp); }, [webApp]);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
    api.get(`/products/${encodeURIComponent(id)}`, { signal: controller.signal }).then(({ data }) => {
      if (active) setResult({ id, status: !data?.id || !data.is_active ? "missing" : "ready", product: data });
    }).catch((error) => { if (active) setResult({ id, status: error.response?.status === 404 ? "missing" : "error" }); });
    return () => { active = false; controller.abort(); };
  }, [id, attempt]);
  const status = result?.id === id ? result.status : "loading";
  return <main className="telegram-mini-app telegram-shop telegram-product-page" data-telegram-theme={webApp?.platform && webApp.platform !== "unknown" ? theme : undefined}>
    <div className="telegram-shop__content">
      <Link className="telegram-product__back" to="/telegram-app/shop" onClick={() => productNavigation.consume()}><i className="bi bi-arrow-left" aria-hidden="true" />{t.backToShop}</Link>
      {status === "loading" ? <p role="status">{t.loadingProduct}</p> : status === "missing" ? <p role="status">{t.productNotFound}</p>
        : status === "error" ? <div role="alert"><p>{t.failedToLoadProduct}</p><button type="button" onClick={() => { setResult(null); setAttempt((v) => v + 1); }}>{t.retry}</button></div>
          : <ProductContent key={`${id}-${attempt}`} product={result.product} theme={theme} />}
    </div>
  </main>;
}
