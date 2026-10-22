export const DEFAULT_LOW_STOCK_THRESHOLD = 5;

// Keep the Inventory page's existing fallback semantics: a zero/falsy
// threshold uses the default threshold of five.
export function getVariantStockStatusKey(stock, threshold) {
  const quantity = Number(stock || 0);
  const lowThreshold = Number(threshold || DEFAULT_LOW_STOCK_THRESHOLD);

  if (quantity <= 0) return "out";
  if (quantity <= lowThreshold) return "low";
  return "in";
}
