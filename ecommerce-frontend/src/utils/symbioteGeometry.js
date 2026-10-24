const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** Return the button edge closest to a point, including points outside corners. */
export function nearestEdge(rect, point) {
  if (point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height) {
    const insideDistances = {
      left: point.x - rect.x,
      right: rect.x + rect.width - point.x,
      top: point.y - rect.y,
      bottom: rect.y + rect.height - point.y,
    };
    return Object.keys(insideDistances).reduce((closest, side) => insideDistances[side] < insideDistances[closest] ? side : closest, "left");
  }
  const clampX = value => clamp(value, rect.x, rect.x + rect.width);
  const clampY = value => clamp(value, rect.y, rect.y + rect.height);
  const distances = {
    left: Math.hypot(point.x - rect.x, point.y - clampY(point.y)),
    right: Math.hypot(point.x - rect.x - rect.width, point.y - clampY(point.y)),
    top: Math.hypot(point.x - clampX(point.x), point.y - rect.y),
    bottom: Math.hypot(point.x - clampX(point.x), point.y - rect.y - rect.height),
  };
  return Object.keys(distances).reduce((closest, side) => distances[side] < distances[closest] ? side : closest, "left");
}
