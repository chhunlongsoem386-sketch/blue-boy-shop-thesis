const VARIANT_COLOR_SWATCHES = {
  black: "#111111",
  white: "#FFFFFF",
  burgundy: "#800020",
  "navy blue": "#0B1F3A",
  navy: "#0B1F3A",
  red: "#DC2626",
  blue: "#2563EB",
  brown: "#92400E",
  gray: "#6B7280",
  grey: "#6B7280",
  beige: "#F5F5DC",
  "taupe brown": "#8B7355",
  "light blue": "#ADD8E6",
  green: "#16A34A",
  yellow: "#FACC15",
};

export const UNKNOWN_VARIANT_COLOR_SWATCH = "#CBD5E1";

export function normalizeVariantColorKey(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function getVariantColorSwatch(value) {
  const key = normalizeVariantColorKey(value);
  if (VARIANT_COLOR_SWATCHES[key]) return VARIANT_COLOR_SWATCHES[key];
  // Keep already-stored, valid hex color values working without passing arbitrary CSS through.
  if (/^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(key)) return key;
  return UNKNOWN_VARIANT_COLOR_SWATCH;
}

export function sameVariantColor(left, right) {
  return normalizeVariantColorKey(left) === normalizeVariantColorKey(right);
}

export function formatVariantColorLabel(value) {
  const label = typeof value === "string" ? value.trim() : "";
  // Format simple Latin color words only; preserve names in other scripts,
  // mixed-script labels, and color codes without guessing their capitalization.
  if (!/^[A-Za-z]+(?:[\s-]+[A-Za-z]+)*$/.test(label)) return label;
  return label.toLowerCase().replace(/(^|[\s-])([a-z])/g,
    (_match, separator, letter) => separator + letter.toUpperCase());
}

export function variantColorOptions(variants) {
  const options = new Map();
  for (const variant of variants) {
    const key = normalizeVariantColorKey(variant.color);
    if (key && !options.has(key)) {
      options.set(key, { key, label: formatVariantColorLabel(variant.color) });
    }
  }
  return [...options.values()];
}
