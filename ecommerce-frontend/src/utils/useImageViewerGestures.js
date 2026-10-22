import { useEffect, useRef } from "react";

// The same image-only gesture algorithm as the device-verified ProfilePhotoViewer.
// Kept separate so adding product-gallery controls does not change that viewer.
export default function useImageViewerGestures({ dialogRef, stageRef, imageRef, source, onBackdrop }) {
  const onBackdropRef = useRef(onBackdrop);
  useEffect(() => { onBackdropRef.current = onBackdrop; }, [onBackdrop]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const stage = stageRef.current;
    const image = imageRef.current;
    if (!image) return;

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
      if (event.target.closest("button, video") || (!stage.contains(event.target) && event.target !== dialog) || (event.pointerType === "mouse" && event.button !== 0)) return;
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
      if (startedOnBackdrop && !moved && (event.target === dialog || event.target === stage)) onBackdropRef.current();
    };
    const preventGesture = (event) => {
      if ((stage.contains(event.target) || event.target === dialog) && event.cancelable) event.preventDefault();
    };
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
    ];
    listeners.forEach(([target, type, handler]) => target.addEventListener(type, handler, { passive: false }));
    paint();


    return () => {
      listeners.forEach(([target, type, handler]) => target.removeEventListener(type, handler));
      resize.disconnect();
      cancelAnimationFrame(frame);
      pointers.forEach((_, id) => {
        if (dialog.hasPointerCapture(id)) dialog.releasePointerCapture(id);
      });
      pointers.clear();
      image.style.transform = "";
      delete stage.dataset.zoomed;
    };
  }, [dialogRef, stageRef, imageRef, source]);
}
