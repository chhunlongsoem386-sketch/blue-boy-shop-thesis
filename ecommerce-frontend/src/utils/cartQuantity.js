/** Return the total number of units across cart lines. */
export const getCartQuantity = (items) => {
  if (!Array.isArray(items)) return 0;

  return items.reduce((total, item) => {
    let quantity = 0;
    try {
      quantity = Number(item?.quantity || 0);
    } catch {
      return total;
    }
    return total + (Number.isFinite(quantity) ? quantity : 0);
  }, 0);
};
