import { useEffect, useRef } from "react";
import "../styles/symbiote-button.css";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const COARSE_POINTER = "(pointer: coarse)";
const CANVAS_MARGIN = 40;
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
  const spread = (strandIndex - (strandCount - 1) / 2) * 14;
  const side = nearestEdge(rect, point);
  if (side === "left") return { x: rect.x, y: clamp(point.y + spread, rect.y + 2, rect.y + rect.height - 2) };
  if (side === "right") return { x: rect.x + rect.width, y: clamp(point.y + spread, rect.y + 2, rect.y + rect.height - 2) };
  if (side === "top") return { x: clamp(point.x + spread, rect.x + 2, rect.x + rect.width - 2), y: rect.y };
  return { x: clamp(point.x + spread, rect.x + 2, rect.x + rect.width - 2), y: rect.y + rect.height };
}

function makeStrand(anchor, end) {
  return Array.from({ length: SEGMENTS + 1 }, (_, index) => {
    const amount = index / SEGMENTS;
    const x = anchor.x + (end.x - anchor.x) * amount;
    const y = anchor.y + (end.y - anchor.y) * amount + Math.sin(amount * Math.PI) * 8;
    return { x, y, px: x, py: y };
  });
}

function nearestEdge(rect, point) {
  const outside = {
    left: Math.max(0, rect.x - point.x),
    right: Math.max(0, point.x - rect.x - rect.width),
    top: Math.max(0, rect.y - point.y),
    bottom: Math.max(0, point.y - rect.y - rect.height),
  };
  const maxOutside = Math.max(...Object.values(outside));
  if (maxOutside > 0) return Object.keys(outside).find(side => outside[side] === maxOutside);

  const inside = {
    left: point.x - rect.x,
    right: rect.x + rect.width - point.x,
    top: point.y - rect.y,
    bottom: rect.y + rect.height - point.y,
  };
  return Object.keys(inside).reduce((closest, side) => inside[side] < inside[closest] ? side : closest, "left");
}

function drawOrganicBlob(context, centerX, centerY, radiusX, radiusY, phase, opacity = 1) {
  const points = Array.from({ length: 10 }, (_, index) => {
    const angle = (index / 10) * Math.PI * 2;
    const variation = 1 + Math.sin(angle * 2 + phase) * 0.11 + Math.cos(angle * 3 - phase * 0.7) * 0.07;
    return {
      x: centerX + Math.cos(angle) * radiusX * variation,
      y: centerY + Math.sin(angle) * radiusY * variation,
    };
  });
  const midpoint = (first, second) => ({ x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 });
  const gradient = context.createRadialGradient(centerX - radiusX * 0.22, centerY - radiusY * 0.16, 1, centerX, centerY, Math.max(radiusX, radiusY) * 1.08);
  gradient.addColorStop(0, `rgba(3, 8, 18, ${0.96 * opacity})`);
  gradient.addColorStop(0.68, `rgba(7, 17, 31, ${0.91 * opacity})`);
  gradient.addColorStop(1, "rgba(18, 39, 65, 0)");

  context.save();
  context.beginPath();
  const start = midpoint(points.at(-1), points[0]);
  context.moveTo(start.x, start.y);
  for (let index = 0; index < points.length; index += 1) {
    const next = points[(index + 1) % points.length];
    const middle = midpoint(points[index], next);
    context.quadraticCurveTo(points[index].x, points[index].y, middle.x, middle.y);
  }
  context.closePath();
  context.fillStyle = gradient;
  context.shadowColor = `rgba(2, 7, 17, ${0.3 * opacity})`;
  context.shadowBlur = 7;
  context.fill();
  context.restore();
}

function drawTakeover(context, rect, pointer, amount, time) {
  if (amount <= 0.005) return;
  context.save();
  roundedRectPath(context, rect.x, rect.y, rect.width, rect.height, 9);
  context.clip();

  const side = nearestEdge(rect, pointer);
  const horizontal = side === "left" || side === "right";
  const direction = side === "left" || side === "top" ? 1 : -1;
  const edgeX = side === "left" ? rect.x : side === "right" ? rect.x + rect.width : clamp(pointer.x, rect.x, rect.x + rect.width);
  const edgeY = side === "top" ? rect.y : side === "bottom" ? rect.y + rect.height : clamp(pointer.y, rect.y, rect.y + rect.height);
  const span = horizontal ? rect.width : rect.height;
  const crossSpan = horizontal ? rect.height : rect.width;
  const mainRadius = span * (0.1 + amount * 0.22);
  const crossRadius = crossSpan * (0.12 + amount * 0.12);
  const phase = time * 0.0018;
  const centerX = horizontal ? edgeX + direction * mainRadius * 0.72 : edgeX;
  const centerY = horizontal ? edgeY : edgeY + direction * mainRadius * 0.72;
  const mainRx = horizontal ? mainRadius : crossRadius;
  const mainRy = horizontal ? crossRadius : mainRadius;

  drawOrganicBlob(context, centerX, centerY, mainRx, mainRy, phase, 1);
  const lateral = crossRadius * 0.72;
  for (const offset of [-1, 1]) {
    const lobeX = horizontal ? centerX + direction * mainRadius * 0.52 : centerX + offset * lateral;
    const lobeY = horizontal ? centerY + offset * lateral : centerY + direction * mainRadius * 0.52;
    drawOrganicBlob(
      context,
      lobeX,
      lobeY,
      horizontal ? mainRadius * (0.62 + (offset > 0 ? 0.04 : 0)) : crossRadius * 0.76,
      horizontal ? crossRadius * 0.72 : mainRadius * (0.62 + (offset > 0 ? 0.04 : 0)),
      phase + offset * 0.8,
      0.78,
    );
  }

  context.restore();
}

function drawStrand(context, points, intensity, index) {
  if (points.length < 2 || intensity < 0.015) return;
  context.save();
  context.globalAlpha = clamp(intensity * 1.5, 0, 1);
  const left = [];
  const right = [];
  const baseWidth = 2.8 + intensity * 1.5 + (index % 2) * 0.45;
  for (let pointIndex = 0; pointIndex < points.length; pointIndex += 1) {
    const previous = points[Math.max(0, pointIndex - 1)];
    const next = points[Math.min(points.length - 1, pointIndex + 1)];
    const tangentX = next.x - previous.x;
    const tangentY = next.y - previous.y;
    const length = Math.hypot(tangentX, tangentY) || 1;
    const halfWidth = (baseWidth * Math.pow(1 - pointIndex / (points.length - 1), 1.2)) / 2;
    const normalX = (-tangentY / length) * halfWidth;
    const normalY = (tangentX / length) * halfWidth;
    left.push({ x: points[pointIndex].x + normalX, y: points[pointIndex].y + normalY });
    right.push({ x: points[pointIndex].x - normalX, y: points[pointIndex].y - normalY });
  }
  const midpoint = (first, second) => ({ x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 });
  context.beginPath();
  context.moveTo(left[0].x, left[0].y);
  for (let index = 1; index < left.length - 1; index += 1) {
    const middle = midpoint(left[index], left[index + 1]);
    context.quadraticCurveTo(left[index].x, left[index].y, middle.x, middle.y);
  }
  context.lineTo(left.at(-1).x, left.at(-1).y);
  context.lineTo(right.at(-1).x, right.at(-1).y);
  for (let index = right.length - 2; index > 0; index -= 1) {
    const middle = midpoint(right[index], right[index - 1]);
    context.quadraticCurveTo(right[index].x, right[index].y, middle.x, middle.y);
  }
  context.closePath();
  const gradient = context.createLinearGradient(points[0].x, points[0].y, points.at(-1).x, points.at(-1).y);
  gradient.addColorStop(0, "rgba(2, 6, 14, 0.98)");
  gradient.addColorStop(0.72, "rgba(7, 16, 29, 0.94)");
  gradient.addColorStop(1, "rgba(18, 40, 68, 0.22)");
  context.fillStyle = gradient;
  context.fill();

  context.beginPath();
  context.moveTo(points[0].x, points[0].y - 0.8);
  const highlightEnd = Math.min(3, points.length - 1);
  for (let index = 1; index <= highlightEnd; index += 1) {
    context.quadraticCurveTo(points[index - 1].x, points[index - 1].y - 0.8, points[index].x, points[index].y - 0.8);
  }
  context.strokeStyle = "rgba(150, 182, 221, 0.2)";
  context.lineWidth = 0.7;
  context.lineCap = "round";
  context.stroke();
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
      strandCount: 0,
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
      const targetTakeover = state.near ? Math.min(0.6, state.intensity * (0.48 + linger * 0.2)) : 0;
      const takeoverEase = state.near ? Math.min(0.14, elapsed * 0.007) : Math.min(0.22, elapsed * 0.011);
      state.takeover += (targetTakeover - state.takeover) * takeoverEase;

      context.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
      context.clearRect(0, 0, canvas.width / state.dpr, canvas.height / state.dpr);
      if (state.takeover > 0.01 && state.pointer) drawTakeover(context, rect, state.pointer, state.takeover, time);

      const pointer = state.pointer || { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      const count = state.near
        ? Math.min(4, 1 + Number(state.intensity > 0.35) + Number(state.intensity > 0.76) + Number(linger > 0.2))
        : state.strandCount;
      if (state.near) state.strandCount = count;
      const fieldPoint = {
        x: clamp(pointer.x, rect.x - 25, rect.x + rect.width + 25),
        y: clamp(pointer.y, rect.y - 25, rect.y + rect.height + 25),
      };
      for (let strandIndex = 0; strandIndex < count; strandIndex += 1) {
        const anchor = edgeAnchor(rect, fieldPoint, strandIndex, Math.max(count, 1));
        const tangent = { x: -(fieldPoint.y - anchor.y), y: fieldPoint.x - anchor.x };
        const magnitude = Math.hypot(tangent.x, tangent.y) || 1;
        const towardX = fieldPoint.x - anchor.x;
        const towardY = fieldPoint.y - anchor.y;
        const towardLength = Math.hypot(towardX, towardY) || 1;
        const fan = (strandIndex - (count - 1) / 2) * 9 + ((strandIndex % 2) ? 3 : -2);
        const attractionGap = 9 + (strandIndex % 3) * 4;
        const target = state.near ? {
          x: clamp(fieldPoint.x - (towardX / towardLength) * attractionGap + (tangent.x / magnitude) * fan, rect.x - 25, rect.x + rect.width + 25),
          y: clamp(fieldPoint.y - (towardY / towardLength) * attractionGap + (tangent.y / magnitude) * fan, rect.y - 25, rect.y + rect.height + 25),
        } : anchor;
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
        for (let pointIndex = 1; pointIndex < last; pointIndex += 1) {
          points[pointIndex].x = clamp(points[pointIndex].x, rect.x - 25, rect.x + rect.width + 25);
          points[pointIndex].y = clamp(points[pointIndex].y, rect.y - 25, rect.y + rect.height + 25);
        }
        drawStrand(context, points, state.intensity, strandIndex);
      }

      if (!state.near && state.intensity < 0.012 && state.takeover < 0.012) {
        state.strands = [];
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
