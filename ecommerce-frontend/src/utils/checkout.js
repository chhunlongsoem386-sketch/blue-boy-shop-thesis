import { resolveBackendMediaUrl } from "./mediaUrl";

export const CHECKOUT_DRAFT_KEY = "checkoutDraft";
export const WALK_IN_CART_HANDOFF_KEY = "walkInCartHandoff";

export const defaultCheckoutForm = {
  customer_name: "",
  customer_email: "",
  customer_phone: "",
  telegram_number: "",
  address_detail: "",
  province: "",
  district_khan: "",
  commune_sangkat: "",
  village: "",
  delivery_location: "",
  delivery_note: "",
  shipping_method: "VET",
  payment_method: "khqr",
};

export const shippingOptions = [
  {
    id: "banteay_meanchey",
    labelKey: "banteayMeancheyDelivery",
    label: "Banteay Meanchey delivery",
    fee: 2,
  },
  {
    id: "outside_banteay_meanchey",
    labelKey: "outsideBanteayMeancheyDelivery",
    label: "Outside Banteay Meanchey",
    fee: 3,
  },
  {
    id: "free_two_pairs_shoes",
    labelKey: "freeDeliveryTwoPairsShoes",
    label: "Free delivery for 2+ pairs of shoes",
    fee: 0,
  },
];

export const normalizeProvince = (value = "") =>
  String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, "");

export const isBanteayMeancheyProvince = (province = "") => {
  const rawProvince = String(province || "");
  const normalized = normalizeProvince(rawProvince);
  return (
    ["banteaymeanchey", "bmc"].includes(normalized) ||
    rawProvince.includes("បន្ទាយមានជ័យ")
  );
};

export const isShoeCartItem = (item = {}) => {
  const categoryName = String(
    item.category?.name || item.category_name || item.category || ""
  ).toLowerCase();

  return (
    categoryName.includes("shoe") ||
    categoryName.includes("ស្បែកជើង") ||
    categoryName.includes("鞋")
  );
};

export const getShoeQuantity = (cart = []) =>
  cart.reduce(
    (total, item) =>
      total + (isShoeCartItem(item) ? Number(item.quantity || 0) : 0),
    0
  );

export const getDeliveryRuleId = (cart = [], province = "") => {
  if (getShoeQuantity(cart) >= 2) return "free_two_pairs_shoes";
  return isBanteayMeancheyProvince(province)
    ? "banteay_meanchey"
    : "outside_banteay_meanchey";
};

export const calculateShippingFee = (cartOrMethod, province = "") => {
  if (Array.isArray(cartOrMethod)) {
    const selected = shippingOptions.find(
      (option) => option.id === getDeliveryRuleId(cartOrMethod, province)
    );
    return selected ? selected.fee : 3;
  }

  const selected = shippingOptions.find((option) => option.id === cartOrMethod);
  return selected ? selected.fee : 0;
};

export const getRepeatCustomerOffer = (purchaseNumber) => {
  if (purchaseNumber <= 1) return 0;
  if (purchaseNumber === 2) return 2;
  if (purchaseNumber === 3) return 3;
  if (purchaseNumber === 4) return 4;
  return 10;
};

export const calculateCheckoutPreview = (cartTotal, repeatOfferPreview, shippingFee) => {
  const repeatOfferAmount =
    repeatOfferPreview === null ? null : Math.min(repeatOfferPreview, cartTotal);
  const appliedRepeatOffer = repeatOfferAmount ?? 0;
  const grandTotal = Math.max(0, cartTotal - appliedRepeatOffer) + shippingFee;

  return { repeatOfferAmount, appliedRepeatOffer, grandTotal };
};

export const getSavedCheckoutForm = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(CHECKOUT_DRAFT_KEY) || "{}");
    return { ...defaultCheckoutForm, ...saved };
  } catch {
    return { ...defaultCheckoutForm };
  }
};

export const applyCustomerCheckoutDefaults = (form, user) => {
  if (user?.role !== "customer") return form;

  const shouldDefaultName = !String(form.customer_name || "").trim();
  const shouldDefaultEmail = !String(form.customer_email || "").trim();

  if (!shouldDefaultName && !shouldDefaultEmail) return form;

  return {
    ...form,
    customer_name: shouldDefaultName ? user.name || "" : form.customer_name,
    customer_email: shouldDefaultEmail ? user.email || "" : form.customer_email,
  };
};

export const saveCheckoutDraft = (form) => {
  localStorage.setItem(
    CHECKOUT_DRAFT_KEY,
    JSON.stringify({ ...defaultCheckoutForm, ...form })
  );
};

export const resolveCartImageUrl = (item) => {
  const image = item?.image_url || item?.image;
  if (image == null || image === "") return "";
  if (typeof image !== "string") return "";
  if (/^(?:https?:|data:|blob:|\/\/)/i.test(image)) {
    return resolveBackendMediaUrl(image);
  }

  const cleanImage = image.replace(/^\/+/, "");
  const storagePath = /^storage\//i.test(cleanImage)
    ? cleanImage
    : `storage/${cleanImage}`;
  return resolveBackendMediaUrl(storagePath);
};

export const formatDbCart = (items = []) =>
  items
    .filter((item) => item?.product)
    .map((item) => ({
      cart_item_id: item.id,
      id: item.product.id,
      product_variant_id: item.product_variant_id || item.variant?.id || null,
      variant: item.variant || null,
      variant_sku: item.variant?.variant_sku || "",
      name: item.product.name,
      product_code: item.product.product_code || "",
      category: item.product.category || null,
      category_name: item.product.category?.name || item.product.category_name || "",
      price: Number(item.variant?.selling_price ?? item.product.selling_price ?? 0),
      image_url: item.product.image_url,
      image: item.product.image,
      quantity: item.quantity,
      stock: item.variant?.stock_quantity ?? item.product.stock,
      options: {
        color: item.selected_color || item.variant?.color || "",
        size: item.selected_size || item.variant?.size || "",
      },
    }));

export const getCartItemOptions = (item = {}) => {
  const options = item.options || {};

  return {
    color: options.color || item.selected_color || item.variant?.color || "",
    size: options.size || item.selected_size || item.variant?.size || "",
    sizeType: options.sizeType || item.variant?.size_type || "",
  };
};

export const getCartLineKey = (item) => {
  if (item?.cart_item_id) return item.cart_item_id;

  const options = getCartItemOptions(item);
  const optionKey = ["color", "size", "sizeType"]
    .map((key) => `${key}:${options[key] || ""}`)
    .join("|");

  return `${item?.id || "item"}-${item?.product_variant_id || "product"}-${optionKey}`;
};

export const getCartOptionRows = (item, labels = {}) => {
  const options = getCartItemOptions(item);
  const rows = [
    labels.variantSku === false
      ? null
      : [labels.variantSku || "Variant SKU", item?.variant_sku || item?.variant?.variant_sku],
    labels.productCode === false
      ? null
      : [labels.productCode || "Product Code", item?.product_code || item?.productCode],
    [labels.color || "Color", options.color],
    [labels.size || "Size", options.size],
    [labels.sizeType || "Size Type", options.sizeType],
  ];

  return rows.filter((row) => {
    if (!row) return false;
    const [, value] = row;
    return value !== undefined && value !== null && String(value).trim();
  });
};

export const getCartOptionText = (item, labels = {}) =>
  getCartOptionRows(item, labels)
    .map(([label, value]) => `${label}: ${value}`)
    .join(" | ");
