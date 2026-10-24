import { useEffect, useRef } from "react";
import { nearestEdge } from "../utils/symbioteGeometry";
import "../styles/symbiote-button.css";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const COARSE_POINTER = "(pointer: coarse)";
const CANVAS_MARGIN = 24;
const MAX_EXTERNAL_REACH = 16;
const NEAR_DISTANCE = 140;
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

function edgePoint(rect, point, side, strandIndex, strandCount) {
  const cross = (strandIndex - (strandCount - 1) / 2) * 7;
  if (side === "left" || side === "right") {
    return {
      x: side === "left" ? rect.x : rect.x + rect.width,
      y: clamp(point.y + cross, rect.y + 3, rect.y + rect.height - 3),
    };
  }
  return {
    x: clamp(point.x + cross, rect.x + 3, rect.x + rect.width - 3),
    y: side === "top" ? rect.y : rect.y + rect.height,
  };
}

function localPoint(rect, side, crossCenter, depth, cross) {
  if (side === "left") return { x: rect.x + depth, y: crossCenter + cross };
  if (side === "right") return { x: rect.x + rect.width - depth, y: crossCenter + cross };
  if (side === "top") return { x: crossCenter + cross, y: rect.y + depth };
  return { x: crossCenter + cross, y: rect.y + rect.height - depth };
}

function drawEdgeCoating(context, rect, pointer, amount, linger, time) {
  if (amount <= 0.005) return;
  const side = nearestEdge(rect, pointer);
  const horizontalEdge = side === "left" || side === "right";
  const crossSize = horizontalEdge ? rect.height : rect.width;
  const mainSize = horizontalEdge ? rect.width : rect.height;
  const center = horizontalEdge ? clamp(pointer.y, rect.y, rect.y + rect.height) : clamp(pointer.x, rect.x, rect.x + rect.width);
  const progress = clamp(amount / 0.6, 0, 1);
  const depthRatio = Math.min(0.55, 0.12 + progress * (linger > 0.15 ? 0.43 : 0.31));
  const depth = Math.min(mainSize * depthRatio, mainSize * (linger > 0.15 ? 0.55 : 0.43));
  const halfSpan = Math.min(crossSize * (0.19 + progress * 0.1), crossSize * 0.31);
  const wobble = Math.sin(time * 0.0017 + 0.4) * 0.035 + Math.sin(time * 0.0011 + 1.8) * 0.025;
  const d1 = depth * clamp(0.54 + wobble, 0.48, 0.61);
  const d2 = depth * clamp(0.82 - wobble * 0.7, 0.75, 0.88);
  const d3 = depth * clamp(0.68 + wobble * 0.5, 0.62, 0.75);
  const p = (u, v) => localPoint(rect, side, center, u, v);

  context.save();
  roundedRectPath(context, rect.x, rect.y, rect.width, rect.height, 9);
  context.clip();
  const start = p(0, -halfSpan);
  const edgeEnd = p(0, halfSpan);
  const lowerShoulder = p(d1, halfSpan * 0.73);
  const lowerFinger = p(d2, halfSpan * 0.23);
  const centerLobe = p(depth * (0.91 + wobble * 0.2), -halfSpan * 0.08);
  const upperFinger = p(d3, -halfSpan * 0.63);
  const edgeGradient = horizontalEdge
    ? context.createLinearGradient(side === "left" ? rect.x : rect.x + rect.width, 0, side === "left" ? rect.x + depth : rect.x + rect.width - depth, 0)
    : context.createLinearGradient(0, side === "top" ? rect.y : rect.y + rect.height, 0, side === "top" ? rect.y + depth : rect.y + rect.height - depth);
  edgeGradient.addColorStop(0, `rgba(3, 8, 18, ${0.94 * progress})`);
  edgeGradient.addColorStop(0.68, `rgba(7, 17, 31, ${0.9 * progress})`);
  edgeGradient.addColorStop(1, `rgba(18, 39, 62, ${0.56 * progress})`);

  context.beginPath();
  context.moveTo(start.x, start.y);
  context.lineTo(edgeEnd.x, edgeEnd.y);
  context.bezierCurveTo(p(d1 * 0.24, halfSpan * 1.04).x, p(d1 * 0.24, halfSpan * 1.04).y, p(d1 * 0.58, halfSpan * 1.04).x, p(d1 * 0.58, halfSpan * 1.04).y, lowerShoulder.x, lowerShoulder.y);
  context.bezierCurveTo(p(d2 * 0.92, halfSpan * 0.58).x, p(d2 * 0.92, halfSpan * 0.58).y, p(d2 * 0.72, halfSpan * 0.29).x, p(d2 * 0.72, halfSpan * 0.29).y, lowerFinger.x, lowerFinger.y);
  context.bezierCurveTo(p(depth * 0.95, halfSpan * 0.13).x, p(depth * 0.95, halfSpan * 0.13).y, p(depth * 0.95, -halfSpan * 0.06).x, p(depth * 0.95, -halfSpan * 0.06).y, centerLobe.x, centerLobe.y);
  context.bezierCurveTo(p(depth * 0.93, -halfSpan * 0.41).x, p(depth * 0.93, -halfSpan * 0.41).y, p(d3 * 1.13, -halfSpan * 0.52).x, p(d3 * 1.13, -halfSpan * 0.52).y, upperFinger.x, upperFinger.y);
  context.bezierCurveTo(p(d3 * 0.7, -halfSpan * 0.91).x, p(d3 * 0.7, -halfSpan * 0.91).y, p(d1 * 0.23, -halfSpan * 1.04).x, p(d1 * 0.23, -halfSpan * 1.04).y, start.x, start.y);
  context.closePath();
  context.fillStyle = edgeGradient;
  context.shadowColor = "rgba(2, 7, 17, 0.25)";
  context.shadowBlur = 5;
  context.fill();

  // A muted reflection follows the connected edge contour; it is not a separate blob.
  const shineStart = p(1, -halfSpan * 0.74);
  const shineEnd = p(Math.min(depth * 0.52, depth - 1), -halfSpan * 0.28);
  context.beginPath();
  context.moveTo(shineStart.x, shineStart.y);
  context.bezierCurveTo(p(depth * 0.2, -halfSpan * 0.78).x, p(depth * 0.2, -halfSpan * 0.78).y, p(depth * 0.34, -halfSpan * 0.45).x, p(depth * 0.34, -halfSpan * 0.45).y, shineEnd.x, shineEnd.y);
  context.strokeStyle = `rgba(116, 157, 205, ${0.13 * progress})`;
  context.lineWidth = 1;
  context.lineCap = "round";
  context.stroke();
  context.restore();
}

function drawCurvedTendril(context, anchor, target, strength, index) {
  if (strength < 0.015) return;
  const dx = target.x - anchor.x;
  const dy = target.y - anchor.y;
  const length = Math.hypot(dx, dy);
  if (length < 4) return;
  const ux = dx / length;
  const uy = dy / length;
  const nx = -uy;
  const ny = ux;
  const curve = (index - 1) * 3 + (index % 2 ? 1.3 : -0.7);
  const bend = Math.min(6, length * 0.14) * (index === 1 ? -0.55 : 1);
  const control1 = { x: anchor.x + ux * length * 0.32 + nx * (bend + curve), y: anchor.y + uy * length * 0.32 + ny * (bend + curve) };
  const control2 = { x: anchor.x + ux * length * 0.74 + nx * (bend * 0.35 - curve * 0.35), y: anchor.y + uy * length * 0.74 + ny * (bend * 0.35 - curve * 0.35) };
  const baseHalf = 2.1 + strength * 1.1;
  const middleHalf = 1.05 + strength * 0.45;
  const tipHalf = 0.85;
  const offset = (point, amount, sign) => ({ x: point.x + nx * amount * sign, y: point.y + ny * amount * sign });
  const baseA = offset(anchor, baseHalf, 1);
  const baseB = offset(anchor, baseHalf, -1);
  const c1a = offset(control1, middleHalf, 1);
  const c2a = offset(control2, tipHalf, 1);
  const endA = offset(target, tipHalf, 1);
  const endB = offset(target, tipHalf, -1);
  const c2b = offset(control2, tipHalf, -1);
  const c1b = offset(control1, middleHalf, -1);

  context.save();
  context.globalAlpha = clamp(strength * 1.35, 0, 0.92);
  context.beginPath();
  context.moveTo(baseA.x, baseA.y);
  context.bezierCurveTo(c1a.x, c1a.y, c2a.x, c2a.y, endA.x, endA.y);
  context.quadraticCurveTo(target.x + ux * 0.65, target.y + uy * 0.65, endB.x, endB.y);
  context.bezierCurveTo(c2b.x, c2b.y, c1b.x, c1b.y, baseB.x, baseB.y);
  context.closePath();
  const gradient = context.createLinearGradient(anchor.x, anchor.y, target.x, target.y);
  gradient.addColorStop(0, "rgba(3, 8, 18, 0.94)");
  gradient.addColorStop(0.76, "rgba(8, 20, 35, 0.9)");
  gradient.addColorStop(1, "rgba(25, 52, 82, 0.72)");
  context.fillStyle = gradient;
  context.fill();
  context.restore();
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
      context: null, failed: false, initialized: false, raf: 0, visible: !document.hidden,
      near: false, pointer: null, distance: Infinity, nearSince: 0, intensity: 0,
      takeover: 0, strandPower: 0, lastFrame: 0, strandCount: 0, bounds: null, dpr: 1,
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
      const targetIntensity = state.near && state.pointer ? clamp(1 - state.distance / NEAR_DISTANCE, 0, 1) : 0;
      if (state.near) {
        state.intensity += (targetIntensity - state.intensity) * Math.min(0.28, elapsed * 0.014);
      } else {
        state.intensity = Math.max(0, state.intensity - elapsed / 105);
      }
      const linger = state.near && state.nearSince ? clamp((time - state.nearSince - 650) / 1100, 0, 1) : 0;
      const strandsTarget = state.near ? state.intensity : 0;
      if (state.near) {
        state.strandPower += (strandsTarget - state.strandPower) * Math.min(1, elapsed / 120);
        const targetTakeover = Math.min(0.6, state.intensity * (0.48 + linger * 0.2));
        state.takeover += (targetTakeover - state.takeover) * Math.min(1, elapsed / 190);
      } else {
        state.strandPower = Math.max(0, state.strandPower - elapsed / 105);
        if (state.strandPower < 0.025) state.takeover = Math.max(0, state.takeover - elapsed * (0.6 / 270));
      }

      context.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
      context.clearRect(0, 0, canvas.width / state.dpr, canvas.height / state.dpr);
      const pointer = state.pointer || { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      if (state.takeover > 0.01) drawEdgeCoating(context, rect, pointer, state.takeover, linger, time);

      const side = nearestEdge(rect, pointer);
      const count = state.near
        ? Math.min(3, 1 + Number(state.intensity > 0.32) + Number(state.intensity > 0.72))
        : state.strandCount;
      if (state.near) state.strandCount = count;
      const fieldPoint = {
        x: clamp(pointer.x, rect.x - MAX_EXTERNAL_REACH, rect.x + rect.width + MAX_EXTERNAL_REACH),
        y: clamp(pointer.y, rect.y - MAX_EXTERNAL_REACH, rect.y + rect.height + MAX_EXTERNAL_REACH),
      };
      for (let strandIndex = 0; strandIndex < count; strandIndex += 1) {
        const anchor = edgePoint(rect, fieldPoint, side, strandIndex, Math.max(count, 1));
        const towardX = fieldPoint.x - anchor.x;
        const towardY = fieldPoint.y - anchor.y;
        const towardLength = Math.hypot(towardX, towardY) || 1;
        const gap = Math.min(15, 9 + strandIndex * 2);
        const spread = (strandIndex - (count - 1) / 2) * 3.5;
        const target = {
          x: clamp(fieldPoint.x - (towardX / towardLength) * gap - (towardY / towardLength) * spread, rect.x - MAX_EXTERNAL_REACH, rect.x + rect.width + MAX_EXTERNAL_REACH),
          y: clamp(fieldPoint.y - (towardY / towardLength) * gap + (towardX / towardLength) * spread, rect.y - MAX_EXTERNAL_REACH, rect.y + rect.height + MAX_EXTERNAL_REACH),
        };
        drawCurvedTendril(context, anchor, target, state.strandPower, strandIndex);
      }

      if (!state.near && state.strandPower < 0.012 && state.intensity < 0.012 && state.takeover < 0.012) {
        state.strandCount = 0;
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
        state.strandPower = 0;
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
      <canvas ref={canvasRef} className="symbiote-button__canvas" aria-hidden="true" style={{ pointerEvents: "none" }} />
      <span className="symbiote-button__content">{children}</span>
    </button>
  );
}
