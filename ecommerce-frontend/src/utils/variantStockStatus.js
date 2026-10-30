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

export function getActiveProductVariants(product) {
  return (Array.isArray(product?.variants) ? product.variants : [])
    .filter((variant) => variant.is_active !== false);
}

export function getProductStockQuantity(product) {
  const activeVariants = getActiveProductVariants(product);

  if (activeVariants.length > 0) {
    return activeVariants.reduce((sum, variant) => sum + Number(variant.stock_quantity || 0), 0);
  }

  return Number(product?.stock || 0);
}

// Mirrors the product-level classification used by Admin Inventory while
// retaining each active variant's own threshold for its alert state.
export function getProductStockStatusKey(product) {
  const activeVariants = getActiveProductVariants(product);
  const productThreshold = Number(product?.low_stock_threshold || DEFAULT_LOW_STOCK_THRESHOLD);
  const productStatus = getVariantStockStatusKey(getProductStockQuantity(product), productThreshold);
  const hasVariantAlert = activeVariants.some((variant) =>
    getVariantStockStatusKey(variant.stock_quantity, variant.low_stock_threshold ?? productThreshold) !== "in"
  );

  return productStatus === "in" && hasVariantAlert ? "low" : productStatus;
}

export function getProductStockAlertItems(product) {
  const activeVariants = getActiveProductVariants(product);
  const variantAlerts = activeVariants
    .map((variant) => ({
      product,
      variant,
      stock: Number(variant.stock_quantity || 0),
      status: getVariantStockStatusKey(variant.stock_quantity, variant.low_stock_threshold ?? product?.low_stock_threshold),
      key: `variant-${product?.id ?? "unknown"}-${variant.id ?? "unknown"}`,
    }))
    .filter((item) => item.status !== "in");

  if (variantAlerts.length > 0) return variantAlerts;

  const status = getProductStockStatusKey(product);
  if (status === "in") return [];

  return [{
    product,
    variant: null,
    stock: getProductStockQuantity(product),
    status,
    key: `product-${product?.id ?? "unknown"}`,
  }];
}
