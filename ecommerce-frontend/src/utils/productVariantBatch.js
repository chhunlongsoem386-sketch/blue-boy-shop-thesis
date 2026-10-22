import { combinationKey, duplicateSkuKeys } from "./productVariantDrafts";

const payloadFields = [
  "client_key", "color", "size", "size_type", "variant_sku",
  "selling_price", "original_price", "purchase_cost", "low_stock_threshold",
  "stock_quantity", "is_active", "sort_order",
];
const priceFields = new Set(["selling_price", "original_price", "purchase_cost"]);
const stockFields = new Set(["stock_quantity", "low_stock_threshold"]);
const textLimits = { color: 100, size: 100, size_type: 50, variant_sku: 255 };
const decimalPattern = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const integerPattern = /^[+-]?(?:0|[1-9]\d*)$/;

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const isOptional = value => value === null || value === undefined;
const hasText = value => typeof value === "string" && value.trim().length > 0;
const textLength = value => Array.from(value).length;

function isNonnegativeNumber(value, integer = false) {
  if (isOptional(value)) return true;
  if (typeof value !== "number" && typeof value !== "string") return false;
  if (typeof value === "string"
    && !(integer ? integerPattern : decimalPattern).test(value.trim())) return false;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && (!integer || Number.isSafeInteger(number));
}

function setRowError(errors, clientKey, field, message) {
  // Define an own key so even a malformed client_key cannot modify object prototypes.
  if (!Object.hasOwn(errors, clientKey)) {
    Object.defineProperty(errors, clientKey, { value: {}, enumerable: true, configurable: true });
  }
  errors[clientKey][field] = message;
}

export function buildVariantBatchPayload(drafts = []) {
  return {
    variants: drafts.map(draft => Object.fromEntries(payloadFields.map(field => [field, draft[field]]))),
  };
}

export function validateVariantDrafts(drafts = [], existingVariants = []) {
  const errors = {};
  const clientKeyCounts = new Map();
  const combinationCounts = new Map();
  const existingCombinations = new Set(existingVariants.map(combinationKey));
  const duplicateSkus = duplicateSkuKeys(drafts, existingVariants);
  for (const draft of drafts) {
    clientKeyCounts.set(draft.client_key, (clientKeyCounts.get(draft.client_key) ?? 0) + 1);
    const key = combinationKey(draft);
    combinationCounts.set(key, (combinationCounts.get(key) ?? 0) + 1);
  }
  for (const draft of drafts) {
    const add = (field, message) => setRowError(errors, draft.client_key, field, message);
    if (!hasText(draft.client_key) || textLength(String(draft.client_key)) > 100
      || clientKeyCounts.get(draft.client_key) > 1) add("client_key", "invalidField");
    for (const [field, limit] of Object.entries(textLimits)) {
      const value = draft[field];
      if (!isOptional(value) && (typeof value !== "string" || textLength(value.trim()) > limit)) {
        add(field, field === "variant_sku" ? "invalidSku" : "invalidField");
      }
    }
    if (!hasText(draft.color) && !hasText(draft.size)) add("color", "invalidField");
    for (const field of priceFields) {
      if (!isNonnegativeNumber(draft[field])) add(field, "invalidPrice");
    }
    for (const field of [...stockFields, "sort_order"]) {
      if (!isNonnegativeNumber(draft[field], true)) {
        add(field, stockFields.has(field) ? "invalidStock" : "invalidField");
      }
    }
    if (!isOptional(draft.is_active) && ![true, false, 0, 1, "0", "1"].includes(draft.is_active)) {
      add("is_active", "invalidField");
    }
    if (duplicateSkus.has(draft.client_key)) add("variant_sku", "duplicateSku");
    const key = combinationKey(draft);
    if (existingCombinations.has(key) || combinationCounts.get(key) > 1) {
      add("color", "combinationConflict");
    }
  }
  return errors;
}

export function isVariantBatchSuccess(response, submittedRows) {
  if (response?.status !== 201 || !Array.isArray(submittedRows) || !submittedRows.length
    || submittedRows.length > 100) return false;
  const data = response.data;
  if (!isObject(data) || data.created !== true || data.count !== submittedRows.length
    || !Array.isArray(data.variants) || data.variants.length !== submittedRows.length) return false;
  const submittedKeys = new Set(submittedRows.map(row => row?.client_key));
  if (submittedKeys.size !== submittedRows.length
    || [...submittedKeys].some(key => !hasText(key))) return false;
  const ids = new Set();
  const returnedKeys = new Set();
  for (const variant of data.variants) {
    if (!isObject(variant) || !Number.isSafeInteger(variant.id) || variant.id <= 0
      || ids.has(variant.id) || !submittedKeys.has(variant.client_key)
      || returnedKeys.has(variant.client_key)) return false;
    ids.add(variant.id);
    returnedKeys.add(variant.client_key);
  }
  return true;
}

export function isVariantProductSnapshot(product, expectedId) {
  if (!isObject(product) || !Number.isSafeInteger(product.id) || product.id <= 0
    || !isNonnegativeNumber(expectedId, true) || Number(expectedId) !== product.id
    || !Object.hasOwn(product, "stock") || isOptional(product.stock) || !isNonnegativeNumber(product.stock)
    || !Array.isArray(product.variants)) return false;
  const ids = new Set();
  for (const variant of product.variants) {
    if (!isObject(variant) || !Number.isSafeInteger(variant.id) || variant.id <= 0 || ids.has(variant.id)) {
      return false;
    }
    if (["color", "size"].some(field => !Object.hasOwn(variant, field)
      || (variant[field] !== null && typeof variant[field] !== "string"))) return false;
    ids.add(variant.id);
  }
  return true;
}

export function mapVariantBatchErrors(errors, submittedRows = [], status = 422) {
  const rowErrors = {};
  if (!isObject(errors) || !Array.isArray(submittedRows)) return rowErrors;
  for (const path of Object.keys(errors)) {
    const match = /^variants\.(0|[1-9]\d*)\.([a-z_]+)$/.exec(path);
    if (!match || !payloadFields.includes(match[2])) continue;
    const draft = submittedRows[Number(match[1])];
    if (!hasText(draft?.client_key)) continue;
    const field = match[2];
    let message = "invalidField";
    if (priceFields.has(field)) message = "invalidPrice";
    else if (stockFields.has(field)) message = "invalidStock";
    else if (field === "variant_sku") message = status === 409 ? "duplicateSku" : "invalidSku";
    else if (status === 409 && ["color", "size"].includes(field)) message = "combinationConflict";
    setRowError(rowErrors, draft.client_key, field, message);
  }
  return rowErrors;
}

export function reconcileVariantDrafts(drafts = [], savedVariants = []) {
  const savedKeys = new Set(savedVariants.map(combinationKey));
  const missing = drafts.filter(draft => !savedKeys.has(combinationKey(draft)));
  return { drafts: missing, found: drafts.length - missing.length };
}
