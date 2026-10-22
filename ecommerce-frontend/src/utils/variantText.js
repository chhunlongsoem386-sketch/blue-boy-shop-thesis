// Optional count choices live in translations, so languages without plural
// forms retain their existing wording. This formats display text only.
export function formatVariantText(text, values) {
  return text.replace(/\{(\w+)(?::([^{}|]*)\|([^{}|]*))?\}/g, (match, key, singular, plural) => {
    const value = values[key];
    if (value === undefined || value === null) return match;
    if (singular !== undefined) return Number(value) === 1 ? singular : plural;
    return value;
  });
}
