import { getVariantStockStatusKey } from "./variantStockStatus";
import { normalizeVariantColorKey } from "./variantColors";
import { compareVariantSizes } from "./variantSizes";

// Display sorting only: preserve variant records and their stored values.
export function getAdminProductDisplayVariants(product) {
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  const colors = new Map();

  for (const variant of variants) {
    const color = normalizeVariantColorKey(variant.color);
    if (!colors.has(color)) colors.set(color, []);
    colors.get(color).push(variant);
  }

  return [...colors.values()].flatMap((group) =>
    group.sort((a, b) => compareVariantSizes(a.size, b.size))
  ).map((variant) => ({
    ...variant,
    stockStatusKey: getVariantStockStatusKey(
      variant.stock_quantity,
      variant.low_stock_threshold ?? product.low_stock_threshold
    ),
  }));
}
