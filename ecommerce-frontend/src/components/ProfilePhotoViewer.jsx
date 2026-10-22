import { useEffect, useRef, useState } from "react";

export default function ProfilePhotoViewer({ src, t, onClose }) {
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const stageRef = useRef(null);
  const imageRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const [aspectRatio, setAspectRatio] = useState(1);

  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const stage = stageRef.current;
    const image = imageRef.current;
    const previousFocus = document.activeElement;
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;
    const body = document.body;
    const root = document.documentElement;
    const savedStyles = [
      ...["position", "top", "left", "width", "overflow"].map((property) => [body, property]),
      [root, "overflow"],
      [root, "scroll-behavior"],
    ].map(([element, property]) => [element, property, element.style.getPropertyValue(property), element.style.getPropertyPriority(property)]);
    const bodyWidth = body.getBoundingClientRect().width;

    // Fixed-body locking also prevents rubber-band scrolling in iOS Safari.
    body.style.position = "fixed";
    body.style.top = `${-scrollY}px`;
    body.style.left = `${-scrollX}px`;
    body.style.width = `${bodyWidth}px`;
    body.style.overflow = "hidden";
    root.style.overflow = "hidden";
    dialog.showModal();

    const pointers = new Map();
    let view = { scale: 1, x: 0, y: 0 };
    let start = null;
    let moved = false;
    let startedOnBackdrop = false;
    let frame = 0;
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

    const constrain = () => {
      const maxX = Math.max(0, (image.offsetWidth * view.scale - stage.clientWidth) / 2);
      const maxY = Math.max(0, (image.offsetHeight * view.scale - stage.clientHeight) / 2);
      view.x = clamp(view.x, -maxX, maxX);
      view.y = clamp(view.y, -maxY, maxY);
    };

    const paint = () => {
      constrain();
      if (frame) return;
      frame = requestAnimationFrame(() => {
        image.style.transform = `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})`;
        stage.dataset.zoomed = String(view.scale > 1);
        frame = 0;
      });
    };

    const measure = () => {
      const [first, second] = [...pointers.values()];
      if (!first) return null;
      const bounds = stage.getBoundingClientRect();
      return {
        x: (second ? (first.x + second.x) / 2 : first.x) - bounds.left - bounds.width / 2,
        y: (second ? (first.y + second.y) / 2 : first.y) - bounds.top - bounds.height / 2,
        distance: second ? Math.hypot(second.x - first.x, second.y - first.y) : 0,
      };
    };
    const rebase = () => {
      const point = measure();
      start = point ? { pointX: point.x, pointY: point.y, distance: point.distance, ...view } : null;
    };

    const pointerDown = (event) => {
      if (closeRef.current?.contains(event.target) || (event.pointerType === "mouse" && event.button !== 0)) return;
      if (!pointers.size) {
        moved = false;
        startedOnBackdrop = event.target === stage || event.target === dialog;
      } else {
        moved = true;
      }
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      dialog.setPointerCapture(event.pointerId);
      rebase();
    };
    const pointerMove = (event) => {
      if (!pointers.has(event.pointerId) || !start) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const current = measure();
      const scale = pointers.size > 1 && start.distance > 0
        ? clamp(start.scale * current.distance / start.distance, 1, 4)
        : start.scale;
      const ratio = scale / start.scale;
      if (Math.hypot(current.x - start.pointX, current.y - start.pointY) > 5) moved = true;
      view = {
        scale,
        x: current.x - (start.pointX - start.x) * ratio,
        y: current.y - (start.pointY - start.y) * ratio,
      };
      paint();
    };
    const pointerEnd = (event) => {
      if (!pointers.has(event.pointerId)) return;
      if (event.type !== "pointerup") moved = true;
      pointers.delete(event.pointerId);
      rebase();
    };
    const click = (event) => {
      if (startedOnBackdrop && !moved && (event.target === dialog || event.target === stage)) onCloseRef.current();
    };
    const preventGesture = (event) => { if (event.cancelable) event.preventDefault(); };
    const preventPinchStart = (event) => {
      if (event.touches.length > 1) preventGesture(event);
    };
    const resize = new ResizeObserver(() => { paint(); rebase(); });
    resize.observe(stage);
    resize.observe(image);

    const listeners = [
      [dialog, "pointerdown", pointerDown], [dialog, "pointermove", pointerMove],
      [dialog, "pointerup", pointerEnd], [dialog, "pointercancel", pointerEnd],
      [dialog, "lostpointercapture", pointerEnd], [dialog, "click", click],
      [dialog, "touchstart", preventPinchStart], [dialog, "touchmove", preventGesture],
      [dialog, "wheel", preventGesture],
      // Safari's legacy gesture events need non-passive cancellation as well.
      ...["gesturestart", "gesturechange", "gestureend"].map((type) => [document, type, preventGesture]),
    ];
    listeners.forEach(([target, type, handler]) => target.addEventListener(type, handler, { passive: false }));
    paint();

    return () => {
      listeners.forEach(([target, type, handler]) => target.removeEventListener(type, handler));
      resize.disconnect();
      cancelAnimationFrame(frame);
      pointers.clear();
      image.style.transform = "";
      dialog.close();
      savedStyles.forEach(([element, property, value, priority]) => element.style.setProperty(property, value, priority));
      // Avoid a site's smooth-scroll setting animating the scroll restoration.
      root.style.scrollBehavior = "auto";
      window.scrollTo(scrollX, scrollY);
      const savedScrollBehavior = savedStyles.find(([, property]) => property === "scroll-behavior");
      root.style.setProperty("scroll-behavior", savedScrollBehavior[2], savedScrollBehavior[3]);
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [src]);

  return (
    <dialog
      ref={dialogRef}
      className="profile-photo-viewer"
      aria-label={t.profilePhotoView}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
        if (event.key === "Tab") {
          event.preventDefault();
          closeRef.current.focus();
        }
      }}
    >
      <button ref={closeRef} type="button" className="profile-photo-viewer-close" onClick={onClose} aria-label={t.close} title={t.close}>
        <i className="bi bi-x-lg" aria-hidden="true"></i>
      </button>
      <div ref={stageRef} className="profile-photo-viewer-stage">
        <img
          ref={imageRef}
          src={src}
          alt={t.profilePhoto}
          draggable={false}
          style={{ "--profile-photo-ratio": aspectRatio }}
          onLoad={(event) => {
            const image = event.currentTarget;
            setAspectRatio(image.naturalWidth / image.naturalHeight);
          }}
          onError={onClose}
        />
      </div>
    </dialog>
  );
}
