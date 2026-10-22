export const getOrderShippingMethod = (order = {}) => {
  if (order.order_type === "walk_in") {
    return "";
  }

  return order.shipping_method || "";
};

const hasValue = (value) =>
  value !== undefined && value !== null && String(value).trim() !== "";

export const getOrderCustomerName = (order = {}, t = {}) => {
  const name = String(order.customer_name || "").trim();

  if (order.order_type === "walk_in" && (!name || name.toLowerCase() === "walk-in customer")) {
    return t.walkInCustomer || name || t.unknownCustomer || "Unknown Customer";
  }

  return name || t.unknownCustomer || "Unknown Customer";
};

export const getOrderAddressDetail = (order = {}) => {
  return hasValue(order.address_detail) ? order.address_detail : "";
};

export const getDeliveryDisplayRows = (order = {}, t = {}) => {
  const notProvided = t.notProvided || t.notAvailable || "Not provided";

  if (order.order_type === "walk_in") {
    return [
      [t.orderType || "Order Type", t.walkIn || "Walk-in"],
      [t.delivery || "Delivery", t.noDelivery || "No delivery"],
    ];
  }

  const rows = [
    [t.shippingMethod || "Shipping Method", getOrderShippingMethod(order)],
    [t.deliveryLocation || "Delivery Location", hasValue(order.delivery_location) ? order.delivery_location : notProvided],
    [t.addressDetail || "Address Detail", getOrderAddressDetail(order)],
    [t.province || "Province", order.province],
    [t.districtKhan || "District / Khan", order.district_khan],
    [t.communeSangkat || "Commune / Sangkat", order.commune_sangkat],
    [t.village || "Village", order.village],
  ];

  if (order.delivery_note) {
    rows.push([t.deliveryNote || "Delivery Note", order.delivery_note]);
  }

  return rows.filter(([, value]) => value !== undefined && value !== null && String(value).trim());
};
