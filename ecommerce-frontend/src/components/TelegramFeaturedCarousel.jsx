import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getCategoryDisplayName } from "../lang";
import { useTelegramLanguage } from "../context/useTelegramLanguage";
import { resolveBackendMediaUrl } from "../utils/mediaUrl";
import "./telegram-featured-carousel.css";

const AUTO_ADVANCE_MS = 5000;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const hasImage = product => {
  if (typeof product.image_url !== "string" || !product.image_url.trim()) return false;
  try { return ["https:", "http:"].includes(new URL(product.image_url, window.location.origin).protocol); }
  catch { return false; }
};

export default function TelegramFeaturedCarousel({ products = [] }) {
  const { t } = useTelegramLanguage();
  const [selectedId, setSelectedId] = useState(null);
  const [failedImage, setFailedImage] = useState(null);
  const [interactionPaused, setInteractionPaused] = useState(false);
  const [hoverPaused, setHoverPaused] = useState(false);
  const [pageHidden, setPageHidden] = useState(() => document.hidden);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia?.(REDUCED_MOTION_QUERY)?.matches ?? false);
  const gesture = useRef(null);
  const suppressClickUntil = useRef(0);
  const slideId = useId();
  const slides = useMemo(() => products.filter(product => product.is_active && hasImage(product)).slice(0, 8), [products]);
  const index = Math.max(0, slides.findIndex(product => product.id === selectedId));
  const product = slides[index];
  const multiple = slides.length > 1;
  const imageUrl = resolveBackendMediaUrl(product?.image_url);

  useEffect(() => {
    const visibilityChanged = () => setPageHidden(document.hidden);
    document.addEventListener("visibilitychange", visibilityChanged);
    return () => document.removeEventListener("visibilitychange", visibilityChanged);
  }, []);

  useEffect(() => {
    const media = window.matchMedia?.(REDUCED_MOTION_QUERY);
    if (!media) return undefined;
    const preferenceChanged = event => setReducedMotion(event.matches);
    if (media.addEventListener) media.addEventListener("change", preferenceChanged);
    else media.addListener?.(preferenceChanged);
    return () => {
      if (media.removeEventListener) media.removeEventListener("change", preferenceChanged);
      else media.removeListener?.(preferenceChanged);
    };
  }, []);

  useEffect(() => {
    if (!multiple || interactionPaused || hoverPaused || pageHidden || reducedMotion) return undefined;
    const timer = window.setTimeout(() => {
      setSelectedId(slides[(index + 1) % slides.length].id);
    }, AUTO_ADVANCE_MS);
    return () => window.clearTimeout(timer);
  }, [hoverPaused, index, interactionPaused, multiple, pageHidden, reducedMotion, slides]);

  if (!product) return null;

  const change = direction => setSelectedId(slides[(index + direction + slides.length) % slides.length].id);
  const price = Number(product.selling_price ?? 0);
  const validPrice = Number.isFinite(price) && price >= 0;
  const original = Number(product.original_price);
  const discounted = validPrice && Number.isFinite(original) && original > price;
  const category = getCategoryDisplayName(product.category?.name || product.category_name, t);
  const release = event => {
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture?.(event.pointerId);
  };

  return (
    <section className={`telegram-featured${multiple ? "" : " telegram-featured--single"}`} aria-label={t.homeSlideshow}
      onPointerEnter={event => { if (event.pointerType === "mouse") setHoverPaused(true); }}
      onPointerLeave={event => { if (event.pointerType === "mouse") setHoverPaused(false); }}
      onPointerDown={() => setInteractionPaused(true)}
      onPointerUp={() => setInteractionPaused(false)}
      onPointerCancel={() => setInteractionPaused(false)}
      onKeyDown={event => {
      if (!multiple || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      change(event.key === "ArrowRight" ? 1 : -1);
    }}>
      <Link id={slideId} className="telegram-featured__slide" to={`/telegram-app/product/${product.id}`}
        aria-label={`${t.shopNow}: ${product.name}`}
        onDragStart={event => event.preventDefault()}
        onPointerDown={event => {
          if (!multiple || event.isPrimary === false || event.button > 0) return;
          suppressClickUntil.current = 0;
          gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
          event.currentTarget.setPointerCapture?.(event.pointerId);
        }}
        onPointerUp={event => {
          const start = gesture.current;
          if (!start || start.id !== event.pointerId) return;
          gesture.current = null;
          release(event);
          const dx = event.clientX - start.x;
          const dy = event.clientY - start.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) > 12) suppressClickUntil.current = Date.now() + 350;
          if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.25) change(dx < 0 ? 1 : -1);
        }}
        onPointerCancel={event => { gesture.current = null; suppressClickUntil.current = Date.now() + 350; release(event); }}
        onClick={event => {
          if (event.detail !== 0 && Date.now() < suppressClickUntil.current) event.preventDefault();
        }}>
        <div className="telegram-featured__copy">
          {category && <span className="telegram-featured__category" title={category}>{category}</span>}
          <h2 title={product.name}>{product.name}</h2>
          {validPrice && <p className="telegram-featured__price"><strong>${price.toFixed(2)}</strong>{discounted && <del>${original.toFixed(2)}</del>}</p>}
          <span className="telegram-featured__action">{t.shopNow}<i className="bi bi-arrow-right" aria-hidden="true" /></span>
        </div>
        <div className="telegram-featured__image">
          {failedImage !== imageUrl
            ? <img src={imageUrl} alt={product.name} draggable="false" decoding="async" onError={() => setFailedImage(imageUrl)} />
            : <span className="telegram-featured__fallback" role="img" aria-label={t.noProductImage}>{(product.name || "?").charAt(0)}</span>}
          {discounted && <span className="telegram-featured__discount">-{Math.round(((original - price) / original) * 100)}%</span>}
        </div>
      </Link>
      {multiple && <div className="telegram-featured__controls">
        <button type="button" aria-label={t.previous} aria-controls={slideId} onClick={() => change(-1)}><i className="bi bi-chevron-left" aria-hidden="true" /></button>
        <div className="telegram-featured__dots">
          {slides.map((slide, position) => <button key={slide.id} type="button" aria-label={`${t.page} ${position + 1}`}
            aria-current={position === index ? "true" : undefined} aria-controls={slideId} onClick={() => setSelectedId(slide.id)}><span /></button>)}
        </div>
        <button type="button" aria-label={t.next} aria-controls={slideId} onClick={() => change(1)}><i className="bi bi-chevron-right" aria-hidden="true" /></button>
      </div>}
    </section>
  );
}
