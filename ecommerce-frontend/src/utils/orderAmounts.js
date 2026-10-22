// Presentation only: accept persisted decimal values, never infer missing amounts.
export const persistedOrderAmount = value => {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !/^\d+(?:\.\d+)?$/.test(value.trim())) return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
};

export const formatPersistedOrderAmount = (value, t) => {
  const amount = persistedOrderAmount(value);
  return amount === null ? t.notAvailable : `$${amount.toFixed(2)}`;
};

export const formatOrderShipping = (order, t) => {
  if (order.order_type === "walk_in") return t.noDelivery;
  const amount = persistedOrderAmount(order.shipping_fee);
  return amount === 0 ? t.telegramCheckoutFreeShipping : formatPersistedOrderAmount(order.shipping_fee, t);
};
