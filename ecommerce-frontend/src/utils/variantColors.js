export function normalizeVariantColorKey(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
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
