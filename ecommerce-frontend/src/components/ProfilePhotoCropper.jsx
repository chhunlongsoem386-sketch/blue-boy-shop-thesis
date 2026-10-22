import { useEffect, useId, useRef } from "react";
import { cropBounds, drawProfileCrop } from "../utils/profileCrop";

export default function ProfilePhotoCropper({ src, t, canvasRef, disabled, onReady, onError, compact = false }) {
  const stageRef = useRef(null);
  const sliderRef = useRef(null);
  const zoomLabel = useId();
  const hintId = useId();
  const adjustRef = useRef(null);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const slider = sliderRef.current;
    const image = new Image();
    let disposed = false;
    let ready = false;
    let pointer = null;
    let view;
    const setView = (next) => {
      view = cropBounds(image.naturalWidth, image.naturalHeight, next);
      slider.value = String(view.zoom);
      // Draw synchronously as well before export; the last pointer position is never lost.
      drawProfileCrop(canvas, image, view);
    };
    image.onload = () => {
      if (disposed) return;
      if (image.naturalWidth > 4096 || image.naturalHeight > 4096 || !image.naturalWidth || !image.naturalHeight) {
        onError("profilePhotoDimensions");
        return;
      }
      ready = true;
      setView({ zoom: 1, x: image.naturalWidth / 2, y: image.naturalHeight / 2 });
      onReady(true);
    };
    image.onerror = () => { if (!disposed) onError("profilePhotoInvalidImage"); };
    image.src = src;
    const blocked = () => stage.getAttribute("aria-disabled") === "true";
    const down = (event) => {
      if (!ready || blocked() || pointer || (event.pointerType === "mouse" && event.button !== 0)) return;
      event.preventDefault();
      stage.focus({ preventScroll: true });
      stage.setPointerCapture(event.pointerId);
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    };
    const move = (event) => {
      if (!pointer || pointer.id !== event.pointerId || blocked()) return;
      event.preventDefault();
      const ratio = view.size / stage.getBoundingClientRect().width;
      setView({ ...view, x: view.x - (event.clientX - pointer.x) * ratio, y: view.y - (event.clientY - pointer.y) * ratio });
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    };
    const up = (event) => { if (pointer?.id === event.pointerId) pointer = null; };
    const preventGesture = (event) => event.preventDefault();
    const key = (event) => {
      const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (!ready || blocked() || !directions[event.key]) return;
      event.preventDefault();
      const [x, y] = directions[event.key];
      setView({ ...view, x: view.x - x * view.size / 20, y: view.y - y * view.size / 20 });
    };
    const zoom = () => { if (ready && !blocked()) setView({ ...view, zoom: Number(slider.value) }); };
    adjustRef.current = () => { if (ready && !blocked()) setView({ zoom: 1, x: image.naturalWidth / 2, y: image.naturalHeight / 2 }); };
    const listeners = [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", up], ["lostpointercapture", up], ["keydown", key], ["touchmove", preventGesture], ["gesturestart", preventGesture], ["gesturechange", preventGesture], ["gestureend", preventGesture]];
    listeners.forEach(([type, fn]) => stage.addEventListener(type, fn, { passive: false }));
    slider.addEventListener("input", zoom);
    return () => {
      disposed = true;
      ready = false;
      image.onload = null;
      image.onerror = null;
      image.src = "";
      adjustRef.current = null;
      listeners.forEach(([type, fn]) => stage.removeEventListener(type, fn));
      slider.removeEventListener("input", zoom);
    };
  }, [src, canvasRef, onReady, onError]);

  return <section className="profile-photo-cropper">
    {!compact && <h3>{t.profileCropTitle}</h3>}
    <p id={hintId}>{compact ? t.photoPolish.drag : t.profileCropHint}</p>
    <div ref={stageRef} className="profile-crop-stage" tabIndex={disabled ? -1 : 0} role="group" aria-label={t.profileCropTitle} aria-describedby={hintId} aria-disabled={disabled}>
      <canvas ref={canvasRef} width="800" height="800" aria-label={t.profileCropTitle} />
    </div>
    <label htmlFor={zoomLabel}>{t.profileCropZoom}</label>
    <input ref={sliderRef} id={zoomLabel} type="range" min="1" max="4" step="0.01" defaultValue="1" disabled={disabled} />
    <button type="button" disabled={disabled} onClick={() => adjustRef.current?.()}>{t.profileCropReset}</button>
  </section>;
}
