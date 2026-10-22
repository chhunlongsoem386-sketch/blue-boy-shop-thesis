// Accept only an exact destination token, never a path or authentication data.
export function parseTelegramStartParam(raw) {
  if (typeof raw !== "string" || raw.length > 24) return null;
  if (raw === "shop") return { type: "shop" };
  const match = /^product_([1-9][0-9]*)$/.exec(raw);
  if (!match || match[0] !== raw || !Number.isSafeInteger(Number(match[1]))) return null;
  return { type: "product", productId: match[1] };
}

export function telegramDestinationPath(destination) {
  if (destination?.type === "shop") return "/telegram-app/shop";
  if (destination?.type === "product") return `/telegram-app/product/${destination.productId}`;
  return null;
}

export function telegramDestinationKey(destination) {
  if (destination?.type === "shop") return "shop";
  if (destination?.type === "product") return `product_${destination.productId}`;
  return null;
}
