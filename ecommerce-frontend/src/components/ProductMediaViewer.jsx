import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import useImageViewerGestures from "../utils/useImageViewerGestures";

export default function ProductMediaViewer({ mediaItems, currentMedia, name, t, onSelect, onPrevious, onNext, onClose, theme }) {
  const dialogRef = useRef(null);
  const stageRef = useRef(null);
  const imageRef = useRef(null);
  const index = mediaItems.findIndex((item) => item.url === currentMedia.url);

  // Keep the modal and scroll lock alive while moving between gallery items.
  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;
    const body = document.body;
    const root = document.documentElement;
    const savedStyles = [
      ...["position", "top", "left", "width", "overflow"].map((property) => [body, property]),
      [root, "overflow"], [root, "scroll-behavior"],
    ].map(([element, property]) => [element, property, element.style.getPropertyValue(property), element.style.getPropertyPriority(property)]);
    const bodyWidth = body.getBoundingClientRect().width;
    body.style.position = "fixed";
    body.style.top = `${-scrollY}px`;
    body.style.left = `${-scrollX}px`;
    body.style.width = `${bodyWidth}px`;
    body.style.overflow = "hidden";
    root.style.overflow = "hidden";
    dialog.showModal();

    const preventGesture = (event) => { if (event.cancelable) event.preventDefault(); };
    const preventPinchStart = (event) => {
      if (event.touches.length > 1) preventGesture(event);
    };
    const gestures = ["gesturestart", "gesturechange", "gestureend"];
    gestures.forEach((type) => document.addEventListener(type, preventGesture, { passive: false }));
    dialog.addEventListener("touchstart", preventPinchStart, { passive: false });

    return () => {
      gestures.forEach((type) => document.removeEventListener(type, preventGesture));
      dialog.removeEventListener("touchstart", preventPinchStart);
      dialog.close();
      savedStyles.forEach(([element, property, value, priority]) => element.style.setProperty(property, value, priority));
      root.style.scrollBehavior = "auto";
      window.scrollTo(scrollX, scrollY);
      const savedScrollBehavior = savedStyles.find(([, property]) => property === "scroll-behavior");
      root.style.setProperty("scroll-behavior", savedScrollBehavior[2], savedScrollBehavior[3]);
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, []);

  useImageViewerGestures({ dialogRef, stageRef, imageRef, source: currentMedia.url, onBackdrop: onClose });

  useEffect(() => {
    const selected = dialogRef.current.querySelector('[aria-pressed="true"]');
    if (selected) {
      // Scroll only the thumbnail strip, never the locked page or image stage.
      const strip = selected.parentElement;
      strip.scrollLeft = selected.offsetLeft - strip.offsetLeft - (strip.clientWidth - selected.offsetWidth) / 2;
    }
  }, [currentMedia.url]);

  return createPortal(
    <dialog
      ref={dialogRef}
      className={`product-media-modal${theme ? " telegram-product-image-viewer" : ""}`}
      data-viewer-theme={theme || undefined}
      aria-label={name}
      onClick={(event) => {
        if (currentMedia.type === "video" && (event.target === event.currentTarget || event.target === stageRef.current)) onClose();
      }}
      onCancel={(event) => { event.preventDefault(); event.stopPropagation(); onClose(); }}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
        if (event.target.tagName !== "VIDEO" && ["ArrowLeft", "ArrowRight"].includes(event.key)) {
          event.preventDefault();
          event.stopPropagation();
          if (event.key === "ArrowLeft") onPrevious(); else onNext();
        }
        if (event.key === "Tab") {
          const controls = [...event.currentTarget.querySelectorAll("button:not(:disabled), video[controls]")];
          const focused = controls.indexOf(document.activeElement);
          const next = event.shiftKey
            ? controls[focused <= 0 ? controls.length - 1 : focused - 1]
            : controls[(focused + 1) % controls.length];
          event.preventDefault();
          next?.focus();
        }
      }}
    >
      <button type="button" className="product-media-close" onClick={onClose} aria-label={t.close} title={t.close}>
        <i className="bi bi-x-lg" aria-hidden="true"></i>
      </button>
      <div ref={stageRef} className="product-media-stage">
        {currentMedia.type === "video" ? (
          <video key={currentMedia.url} src={currentMedia.url} controls autoPlay playsInline />
        ) : (
          <img
            key={currentMedia.url}
            ref={imageRef}
            src={currentMedia.url}
            alt={name}
            draggable={false}
            onLoad={(event) => {
              const image = event.currentTarget;
              image.style.setProperty("--product-media-ratio", image.naturalWidth / image.naturalHeight);
            }}
          />
        )}
      </div>
      {mediaItems.length > 1 && (
        <div className="product-media-gallery">
          <button type="button" onClick={onPrevious} aria-label={t.previous} title={t.previous}>
            <i className="bi bi-chevron-left" aria-hidden="true"></i>
          </button>
          <div className="product-media-thumbnails" role="group" aria-label={name}>
            {mediaItems.map((item, itemIndex) => (
              <button key={item.url} type="button" aria-label={`${name} ${itemIndex + 1}`} aria-pressed={itemIndex === index} onClick={() => onSelect(itemIndex)}>
                {item.type === "video" ? <i className="bi bi-play-circle" aria-hidden="true"></i> : <img src={item.url} alt="" draggable={false} />}
              </button>
            ))}
          </div>
          <button type="button" onClick={onNext} aria-label={t.next} title={t.next}>
            <i className="bi bi-chevron-right" aria-hidden="true"></i>
          </button>
        </div>
      )}
    </dialog>,
    document.body
  );
}
