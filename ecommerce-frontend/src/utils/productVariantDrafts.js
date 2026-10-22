import { compareVariantSizes } from "./variantSizes";

function nullableText(value) {
  if (typeof value !== "string") return null;
  return value.trim() || null;
}

function comparisonText(value) {
  return nullableText(value)?.toLowerCase() ?? null;
}

export function normalizeOptionValues(values = []) {
  const seen = new Set();
  return values.reduce((normalized, value) => {
    const displayValue = nullableText(value);
    if (displayValue === null) return normalized;
    const key = comparisonText(displayValue);
    if (!seen.has(key)) {
      seen.add(key);
      normalized.push(displayValue);
    }
    return normalized;
  }, []);
}

export function combinationKey({ color, size } = {}) {
  // Explicit JSON nulls keep missing options distinct from literal text and separators.
  return JSON.stringify([comparisonText(color), comparisonText(size)]);
}

function skuSegment(value) {
  return (nullableText(value) ?? "")
    .toUpperCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

export function suggestVariantSku(productCode, color, size) {
  const code = skuSegment(productCode);
  if (!code) return null;
  const suggestion = [code, skuSegment(color), skuSegment(size)].filter(Boolean).join("-");
  // Count Unicode characters without cutting a surrogate pair at the backend's limit.
  return Array.from(suggestion).slice(0, 255).join("").replace(/-+$/g, "");
}

export function generateVariantDrafts({
  colors = [],
  sizes = [],
  existingVariants = [],
  productCode,
  sizeType,
} = {}) {
  const normalizedColors = normalizeOptionValues(colors);
  const normalizedSizes = normalizeOptionValues(sizes).sort(compareVariantSizes);
  if (normalizedColors.length === 0 && normalizedSizes.length === 0) {
    return { total: 0, existingCount: 0, drafts: [] };
  }

  const colorOptions = normalizedColors.length ? normalizedColors : [null];
  const sizeOptions = normalizedSizes.length ? normalizedSizes : [null];
  const existingKeys = new Set(existingVariants.map(combinationKey));
  const normalizedSizeType = nullableText(sizeType);
  const draftSizeType = ["Shoe", "Clothing"].includes(normalizedSizeType) ? normalizedSizeType : null;
  const drafts = [];
  let existingCount = 0;

  for (const color of colorOptions) {
    for (const size of sizeOptions) {
      if (existingKeys.has(combinationKey({ color, size }))) {
        existingCount += 1;
        continue;
      }
      const index = drafts.length;
      drafts.push({
        client_key: `draft-${index}`,
        color,
        size,
        size_type: draftSizeType,
        variant_sku: suggestVariantSku(productCode, color, size),
        selling_price: null,
        original_price: null,
        purchase_cost: null,
        stock_quantity: 0,
        is_active: true,
        low_stock_threshold: 3,
        sort_order: index,
      });
    }
  }

  return {
    total: colorOptions.length * sizeOptions.length,
    existingCount,
    drafts,
  };
}

export function duplicateSkuKeys(drafts = [], existingVariants = []) {
  const existingSkus = new Set(
    existingVariants.map((variant) => comparisonText(variant.variant_sku)).filter(Boolean),
  );
  const draftSkuCounts = new Map();
  for (const draft of drafts) {
    const sku = comparisonText(draft.variant_sku);
    if (sku !== null) draftSkuCounts.set(sku, (draftSkuCounts.get(sku) ?? 0) + 1);
  }

  return new Set(
    drafts
      .filter((draft) => {
        const sku = comparisonText(draft.variant_sku);
        return sku !== null && (existingSkus.has(sku) || draftSkuCounts.get(sku) > 1);
      })
      .map((draft) => draft.client_key),
  );
}
