import { useEffect, useRef } from "react";
import "../styles/symbiote-button.css";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const COARSE_POINTER = "(pointer: coarse)";
const CANVAS_MARGIN = 160;
const NEAR_DISTANCE = 140;
const SEGMENTS = 8;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function roundedRectPath(context, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

function edgeAnchor(rect, point, strandIndex, strandCount) {
  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;
  const dx = point.x - centerX;
  const dy = point.y - centerY;
  const scale = Math.min(
    (rect.width / 2) / Math.max(Math.abs(dx), 0.001),
    (rect.height / 2) / Math.max(Math.abs(dy), 0.001),
  );
  const baseX = centerX + dx * scale;
  const baseY = centerY + dy * scale;
  const spread = (strandIndex - (strandCount - 1) / 2) * 11;

  if (Math.abs(dx) / Math.max(rect.width, 1) > Math.abs(dy) / Math.max(rect.height, 1)) {
    return { x: baseX, y: clamp(baseY + spread, rect.y + 2, rect.y + rect.height - 2) };
  }
  return { x: clamp(baseX + spread, rect.x + 2, rect.x + rect.width - 2), y: baseY };
}

function makeStrand(anchor, end) {
  return Array.from({ length: SEGMENTS + 1 }, (_, index) => {
    const amount = index / SEGMENTS;
    const x = anchor.x + (end.x - anchor.x) * amount;
    const y = anchor.y + (end.y - anchor.y) * amount + Math.sin(amount * Math.PI) * 8;
    return { x, y, px: x, py: y };
  });
}

function drawTakeover(context, rect, direction, amount, time) {
  if (amount <= 0.005) return;
  context.save();
  roundedRectPath(context, rect.x, rect.y, rect.width, rect.height, 9);
  context.clip();

  const horizontal = direction.x >= rect.x && direction.x <= rect.x + rect.width;
  const vertical = direction.y >= rect.y && direction.y <= rect.y + rect.height;
  const fromLeft = direction.x < rect.x + rect.width / 2;
  const fromTop = direction.y < rect.y + rect.height / 2;
  const points = 14;
  context.beginPath();

  if (horizontal && (!vertical || Math.abs(direction.x - (rect.x + rect.width / 2)) > Math.abs(direction.y - (rect.y + rect.height / 2)))) {
    const covered = rect.width * Math.min(amount, 0.73);
    const edge = fromLeft ? rect.x + covered : rect.x + rect.width - covered;
    if (fromLeft) {
      context.moveTo(rect.x, rect.y);
      context.lineTo(edge, rect.y);
      for (let index = 0; index <= points; index += 1) {
        const ratio = index / points;
        context.lineTo(edge + Math.sin(ratio * Math.PI * 4 + time * 0.004) * amount * 8, rect.y + rect.height * ratio);
      }
      context.lineTo(rect.x, rect.y + rect.height);
    } else {
      context.moveTo(rect.x + rect.width, rect.y);
      context.lineTo(edge, rect.y);
      for (let index = 0; index <= points; index += 1) {
        const ratio = index / points;
        context.lineTo(edge + Math.sin(ratio * Math.PI * 4 + time * 0.004) * amount * 8, rect.y + rect.height * ratio);
      }
      context.lineTo(rect.x + rect.width, rect.y + rect.height);
    }
  } else {
    const covered = rect.height * Math.min(amount, 0.73);
    const edge = fromTop ? rect.y + covered : rect.y + rect.height - covered;
    if (fromTop) {
      context.moveTo(rect.x, rect.y);
      context.lineTo(rect.x + rect.width, rect.y);
      context.lineTo(rect.x + rect.width, edge);
      for (let index = points; index >= 0; index -= 1) {
        const ratio = index / points;
        context.lineTo(rect.x + rect.width * ratio, edge + Math.sin(ratio * Math.PI * 4 + time * 0.004) * amount * 6);
      }
      context.lineTo(rect.x, rect.y);
    } else {
      context.moveTo(rect.x, rect.y + rect.height);
      context.lineTo(rect.x + rect.width, rect.y + rect.height);
      context.lineTo(rect.x + rect.width, edge);
      for (let index = points; index >= 0; index -= 1) {
        const ratio = index / points;
        context.lineTo(rect.x + rect.width * ratio, edge + Math.sin(ratio * Math.PI * 4 + time * 0.004) * amount * 6);
      }
    }
  }

  context.closePath();
  const gradient = context.createLinearGradient(rect.x, rect.y, rect.x + rect.width, rect.y + rect.height);
  gradient.addColorStop(0, "rgba(3, 7, 14, 0.98)");
  gradient.addColorStop(0.58, "rgba(10, 16, 27, 0.96)");
  gradient.addColorStop(1, "rgba(18, 29, 48, 0.92)");
  context.fillStyle = gradient;
  context.fill();
  context.restore();
}

function drawStrand(context, points, intensity, index) {
  if (points.length < 2) return;
  context.lineCap = "round";
  context.lineJoin = "round";
  for (let pointIndex = 0; pointIndex < points.length - 1; pointIndex += 1) {
    const start = points[pointIndex];
    const end = points[pointIndex + 1];
    const middleX = (start.x + end.x) / 2;
    const middleY = (start.y + end.y) / 2;
    const taper = 1 - pointIndex / points.length;
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.quadraticCurveTo(start.x, start.y, middleX, middleY);
    context.strokeStyle = `rgba(3, 7, 14, ${0.78 + intensity * 0.2})`;
    context.lineWidth = (1.1 + intensity * 2.3) * taper;
    context.stroke();
    if (pointIndex < 2 && index % 2 === 0) {
      context.beginPath();
      context.moveTo(start.x, start.y - 0.7);
      context.lineTo(middleX, middleY - 0.7);
      context.strokeStyle = `rgba(153, 178, 210, ${0.12 + intensity * 0.12})`;
      context.lineWidth = Math.max(0.5, taper * 0.8);
      context.stroke();
    }
  }
}

export default function SymbioteButton({
  type = "button",
  disabled = false,
  loading = false,
  className = "",
  children,
  ...buttonProps
}) {
  const buttonRef = useRef(null);
  const canvasRef = useRef(null);

  useEffect(() => {
    const button = buttonRef.current;
    const canvas = canvasRef.current;
    if (!button || !canvas) return undefined;

    const state = {
      context: null,
      failed: false,
      initialized: false,
      raf: 0,
      visible: !document.hidden,
      near: false,
      pointer: null,
      nearSince: 0,
      intensity: 0,
      takeover: 0,
      lastFrame: 0,
      strands: [],
      bounds: null,
      dpr: 1,
    };
    let reducedMotion;
    let coarsePointer;
    let resizeObserver = null;

    try {
      reducedMotion = window.matchMedia?.(REDUCED_MOTION);
      coarsePointer = window.matchMedia?.(COARSE_POINTER);
    } catch {
      reducedMotion = { matches: true };
    }

    const stopFrame = () => {
      if (state.raf) window.cancelAnimationFrame(state.raf);
      state.raf = 0;
    };

    const resizeCanvas = () => {
      const buttonRect = button.getBoundingClientRect();
      state.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const width = Math.max(1, buttonRect.width + CANVAS_MARGIN * 2);
      const height = Math.max(1, buttonRect.height + CANVAS_MARGIN * 2);
      canvas.style.left = `${-CANVAS_MARGIN}px`;
      canvas.style.top = `${-CANVAS_MARGIN}px`;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      canvas.width = Math.round(width * state.dpr);
      canvas.height = Math.round(height * state.dpr);
      canvas.style.visibility = "visible";
      state.bounds = { x: buttonRect.left - CANVAS_MARGIN, y: buttonRect.top - CANVAS_MARGIN };
    };

    const initialize = () => {
      if (state.initialized || state.failed || reducedMotion?.matches || coarsePointer?.matches || disabled || loading) return Boolean(state.context);
      try {
        if (typeof window.requestAnimationFrame !== "function") {
          state.failed = true;
          return false;
        }
        state.context = canvas.getContext("2d", { alpha: true });
        if (!state.context) {
          state.failed = true;
          return false;
        }
        state.initialized = true;
        resizeCanvas();
        if (typeof ResizeObserver !== "undefined") {
          resizeObserver = new ResizeObserver(onResize);
          resizeObserver.observe(button);
        }
        return true;
      } catch {
        state.failed = true;
        state.context = null;
        state.initialized = false;
        canvas.style.visibility = "hidden";
        return false;
      }
    };

    const scheduleFrame = () => {
      if (!state.raf && state.visible) state.raf = window.requestAnimationFrame(renderFrame);
    };

    function renderFrame(time) {
      state.raf = 0;
      if (!state.context || !state.visible || reducedMotion?.matches || disabled || loading) return;
      const elapsed = Math.min(32, state.lastFrame ? time - state.lastFrame : 16);
      state.lastFrame = time;
      const context = state.context;
      const buttonRect = button.getBoundingClientRect();
      state.bounds = { x: buttonRect.left - CANVAS_MARGIN, y: buttonRect.top - CANVAS_MARGIN };
      const rect = {
        x: buttonRect.left - state.bounds.x,
        y: buttonRect.top - state.bounds.y,
        width: buttonRect.width,
        height: buttonRect.height,
      };
      const targetIntensity = state.near && state.pointer
        ? clamp(1 - state.distance / NEAR_DISTANCE, 0, 1)
        : 0;
      state.intensity += (targetIntensity - state.intensity) * Math.min(0.22, elapsed * 0.012);
      const linger = state.near && state.nearSince
        ? clamp((time - state.nearSince - 650) / 1100, 0, 1)
        : 0;
      const targetTakeover = state.near ? Math.min(0.73, state.intensity * (0.38 + linger * 0.35)) : 0;
      state.takeover += (targetTakeover - state.takeover) * Math.min(0.14, elapsed * 0.007);

      context.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
      context.clearRect(0, 0, canvas.width / state.dpr, canvas.height / state.dpr);
      if (state.takeover > 0.01 && state.pointer) drawTakeover(context, rect, state.pointer, state.takeover, time);

      const pointer = state.pointer || { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      const count = state.near ? Math.max(1, Math.ceil(1 + state.intensity * 5)) : state.strands.length;
      for (let strandIndex = 0; strandIndex < count; strandIndex += 1) {
        const anchor = edgeAnchor(rect, pointer, strandIndex, Math.max(count, 1));
        const tangent = { x: -(pointer.y - anchor.y), y: pointer.x - anchor.x };
        const magnitude = Math.hypot(tangent.x, tangent.y) || 1;
        const fan = (strandIndex - (count - 1) / 2) * 9;
        const target = state.near
          ? { x: pointer.x + (tangent.x / magnitude) * fan, y: pointer.y + (tangent.y / magnitude) * fan }
          : anchor;
        let points = state.strands[strandIndex];
        if (!points) {
          points = makeStrand(anchor, target);
          state.strands[strandIndex] = points;
        }
        points[0].x = anchor.x;
        points[0].y = anchor.y;
        points[0].px = anchor.x;
        points[0].py = anchor.y;
        const last = points.length - 1;
        points[last].x = target.x;
        points[last].y = target.y;

        for (let pointIndex = 1; pointIndex < last; pointIndex += 1) {
          const point = points[pointIndex];
          const velocityX = (point.x - point.px) * 0.82;
          const velocityY = (point.y - point.py) * 0.82;
          point.px = point.x;
          point.py = point.y;
          const ratio = pointIndex / last;
          const desiredX = anchor.x + (target.x - anchor.x) * ratio;
          const desiredY = anchor.y + (target.y - anchor.y) * ratio;
          point.x += velocityX + (desiredX - point.x) * 0.08;
          point.y += velocityY + (desiredY - point.y) * 0.08 + 0.09;
        }

        const segmentLength = Math.hypot(target.x - anchor.x, target.y - anchor.y) / last;
        for (let iteration = 0; iteration < 3; iteration += 1) {
          for (let pointIndex = 0; pointIndex < last; pointIndex += 1) {
            const first = points[pointIndex];
            const second = points[pointIndex + 1];
            const dx = second.x - first.x;
            const dy = second.y - first.y;
            const distance = Math.hypot(dx, dy) || 1;
            const correction = ((distance - segmentLength) / distance) * 0.5;
            if (pointIndex !== 0) {
              first.x += dx * correction;
              first.y += dy * correction;
            }
            if (pointIndex + 1 !== last) {
              second.x -= dx * correction;
              second.y -= dy * correction;
            }
          }
          points[0].x = anchor.x;
          points[0].y = anchor.y;
          points[last].x = target.x;
          points[last].y = target.y;
        }
        drawStrand(context, points, state.intensity, strandIndex);
      }

      if (!state.near && state.intensity < 0.012 && state.takeover < 0.012) {
        state.strands = [];
        state.lastFrame = 0;
        canvas.style.visibility = "hidden";
        return;
      }
      scheduleFrame();
    }

    const onPointerMove = (event) => {
      if (event.pointerType === "touch" || coarsePointer?.matches || reducedMotion?.matches || disabled || loading) return;
      const rect = button.getBoundingClientRect();
      if (state.initialized) state.bounds = { x: rect.left - CANVAS_MARGIN, y: rect.top - CANVAS_MARGIN };
      const dx = Math.max(rect.left - event.clientX, 0, event.clientX - rect.right);
      const dy = Math.max(rect.top - event.clientY, 0, event.clientY - rect.bottom);
      const distance = Math.hypot(dx, dy);
      if (!state.initialized && distance > NEAR_DISTANCE) return;
      if (!initialize()) return;
      state.distance = distance;
      state.near = distance <= NEAR_DISTANCE;
      if (state.near && !state.nearSince) state.nearSince = performance.now();
      if (!state.near) state.nearSince = 0;
      state.pointer = { x: event.clientX - state.bounds.x, y: event.clientY - state.bounds.y };
      scheduleFrame();
    };

    const onVisibilityChange = () => {
      state.visible = !document.hidden;
      if (!state.visible) {
        stopFrame();
        state.lastFrame = 0;
      } else if (state.near || state.intensity > 0.01 || state.takeover > 0.01) {
        scheduleFrame();
      }
    };

    const onResize = () => {
      if (state.initialized) {
        resizeCanvas();
        scheduleFrame();
      }
    };

    const onPointerOut = (event) => {
      if (event.relatedTarget !== null || !state.initialized) return;
      state.near = false;
      state.nearSince = 0;
      scheduleFrame();
    };

    const onWindowBlur = () => {
      state.near = false;
      state.nearSince = 0;
      if (state.initialized) scheduleFrame();
    };

    const onMotionPreferenceChange = (event) => {
      if (event.matches) {
        state.near = false;
        state.intensity = 0;
        state.takeover = 0;
        stopFrame();
        if (state.context) state.context.clearRect(0, 0, canvas.width, canvas.height);
        canvas.style.visibility = "hidden";
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerout", onPointerOut, { passive: true });
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("resize", onResize, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    reducedMotion?.addEventListener?.("change", onMotionPreferenceChange);
    return () => {
      stopFrame();
      resizeObserver?.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerout", onPointerOut);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      reducedMotion?.removeEventListener?.("change", onMotionPreferenceChange);
      canvas.style.visibility = "hidden";
    };
  }, [disabled, loading]);

  return (
    <button
      {...buttonProps}
      ref={buttonRef}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`symbiote-button ${className}`.trim()}
    >
      <canvas ref={canvasRef} className="symbiote-button__canvas" aria-hidden="true" />
      <span className="symbiote-button__content">{children}</span>
    </button>
  );
}
