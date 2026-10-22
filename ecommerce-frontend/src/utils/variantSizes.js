const clothingRanks = new Map([
  ["xxxs", 0], ["3xs", 0], ["xxs", 1], ["2xs", 1],
  ["xs", 2], ["s", 3], ["m", 4], ["l", 5], ["xl", 6],
  ["xxl", 7], ["2xl", 7], ["xxxl", 8], ["3xl", 8],
  ["4xl", 9], ["5xl", 10],
]);
const naturalText = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

// Comparison keys are for ordering only: keep original labels and variant identity.
export function normalizeVariantSizeKey(value) {
  return String(value ?? "").trim().toLowerCase();
}

function sizeOrder(value) {
  const key = normalizeVariantSizeKey(value);
  if (/^\d+(?:\.\d+)?$/.test(key) && Number.isFinite(Number(key))) {
    return { group: 0, rank: Number(key), key };
  }
  if (clothingRanks.has(key)) return { group: 1, rank: clothingRanks.get(key), key };
  return { group: 2, key };
}

export function compareVariantSizes(left, right) {
  const a = sizeOrder(left);
  const b = sizeOrder(right);
  // A consistent mixed-size order avoids contradictory pairwise comparisons.
  if (a.group !== b.group) return a.group - b.group;
  // Equal numbers/clothing aliases stay in input order; never merge them.
  return a.group < 2 ? a.rank - b.rank : naturalText.compare(a.key, b.key);
}
