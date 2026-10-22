import { useCallback, useMemo, useRef, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import ProductVariantDrafts from "./ProductVariantDrafts";
import { MoneyField, PricingPreview } from "./ProductPricingFields";
import { formatVariantText } from "../utils/variantText";
import { confirmToast } from "../utils/notify";
import { playError, playSuccess } from "../utils/sounds";
import "../styles/product-editor.css";

const priceFields = ["selling_price", "original_price", "purchase_cost"];
const priceLabels = ["sellingPrice", "originalPrice", "costPrice"];
const isBlank = value => value === "" || value === null || value === undefined;
const variantKey = variant => [variant.color, variant.size, variant.size_type]
  .map(value => String(value || "").trim().toLowerCase()).join("|");
const emptyVariantForm = {
  variant_sku: "",
  color: "",
  size: "",
  size_type: "",
  purchase_cost: "",
  selling_price: "",
  original_price: "",
  stock_quantity: "0",
  low_stock_threshold: "3",
  is_active: "1",
  sort_order: "0",
};

export default function ProductVariantManager({ t, product, onReloadVariants, onBusyChange }) {
  const editingId = product.id;
  const editingProduct = product;
  const reloadProductVariants = onReloadVariants;
  const [variantForm, setVariantForm] = useState(emptyVariantForm);
  const [editingVariantId, setEditingVariantId] = useState(null);
  const [savingVariant, setSavingVariant] = useState(false);
  const editingProductVariants = useMemo(
    () => [...(product.variants || [])].sort(
      (a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0)
    ),
    [product]
  );
  const editingProductStock = Number(product.stock || 0);
  const editingVariantStockTotal = editingProductVariants
    .filter(variant => variant.is_active !== false)
    .reduce((sum, variant) => sum + Number(variant.stock_quantity || 0), 0);
  const hasVariantStockMismatch = editingProductVariants.length > 0
    && editingProductStock !== editingVariantStockTotal;
  const [variantEditorOpen, setVariantEditorOpen] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const [variantDeletePending, setVariantDeletePending] = useState(false);
  const existingVariantsRef = useRef(null);
  const useProductPricing = priceFields.every(field => isBlank(variantForm[field]));
  const effectiveVariantPrices = Object.fromEntries(priceFields.map(field => [
    field, isBlank(variantForm[field]) ? editingProduct?.[field] : variantForm[field],
  ]));
  const duplicateCombination = editingProductVariants.some(variant =>
    String(variant.id) !== String(editingVariantId || "") && variantKey(variant) === variantKey(variantForm));
  const draftSku = String(variantForm.variant_sku || "").trim().toLowerCase();
  const duplicateSku = draftSku && editingProductVariants.some(variant =>
    String(variant.id) !== String(editingVariantId || "") && String(variant.variant_sku || "").trim().toLowerCase() === draftSku);
  const suggestions = field => [...new Set(editingProductVariants.map(variant => variant[field]).filter(Boolean))];
  const changePricingMode = event => {
    priceFields.forEach(name => handleVariantChange({ target: {
      name, value: event.target.checked ? "" : String(editingProduct?.[name] ?? ""),
    } }));
  };
  const handleBatchBusy = useCallback(busy => {
    setBatchBusy(busy);
    onBusyChange?.(busy);
  }, [onBusyChange]);

  const resetVariantForm = () => {
    setEditingVariantId(null);
    setVariantForm(emptyVariantForm);
  };

  const handleVariantChange = (e) => {
    const { name, value } = e.target;
    setVariantForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const startEditVariant = (variant) => {
    setEditingVariantId(variant.id);
    setVariantForm({
      variant_sku: variant.variant_sku || "",
      color: variant.color || "",
      size: variant.size || "",
      size_type: variant.size_type || "",
      purchase_cost: variant.purchase_cost ?? "",
      selling_price: variant.selling_price ?? "",
      original_price: variant.original_price ?? "",
      stock_quantity: variant.stock_quantity ?? "0",
      low_stock_threshold: variant.low_stock_threshold ?? "",
      is_active: variant.is_active ? "1" : "0",
      sort_order: variant.sort_order ?? "0",
    });
  };

  const saveVariant = async (e) => {
    e?.preventDefault?.();

    if (!editingId) return;

    const numericFields = [
      "purchase_cost",
      "selling_price",
      "original_price",
      "low_stock_threshold",
      "sort_order",
    ];

    if (!editingVariantId) {
      numericFields.push("stock_quantity");
    }

    if (
      numericFields.some(
        (field) => variantForm[field] !== "" && Number(variantForm[field]) < 0
      )
    ) {
      toast.error(t.priceStockCostCannotNegative);
      return;
    }

    const draftVariantKey = variantKey({
      color: variantForm.color,
      size: variantForm.size,
      size_type: variantForm.size_type,
    });
    const hasDuplicateCombination = editingProductVariants.some(
      (variant) =>
        String(variant.id) !== String(editingVariantId || "") &&
        variantKey(variant) === draftVariantKey
    );

    if (hasDuplicateCombination) {
      toast.error(t.duplicateVariantCombination);
      return;
    }

    const draftVariantSku = String(variantForm.variant_sku || "").trim().toLowerCase();
    const hasDuplicateSku =
      draftVariantSku !== "" &&
      editingProductVariants.some(
        (variant) =>
          String(variant.id) !== String(editingVariantId || "") &&
          String(variant.variant_sku || "").trim().toLowerCase() === draftVariantSku
      );

    if (hasDuplicateSku) {
      toast.error(t.duplicateVariantSku);
      return;
    }

    const payload = {
      variant_sku: variantForm.variant_sku || null,
      color: variantForm.color || null,
      size: variantForm.size || null,
      size_type: variantForm.size_type || null,
      purchase_cost: variantForm.purchase_cost === "" ? null : Number(variantForm.purchase_cost),
      selling_price: variantForm.selling_price === "" ? null : Number(variantForm.selling_price),
      original_price: variantForm.original_price === "" ? null : Number(variantForm.original_price),
      low_stock_threshold: variantForm.low_stock_threshold === "" ? null : Number(variantForm.low_stock_threshold),
      is_active: variantForm.is_active === "1",
      sort_order: variantForm.sort_order === "" ? 0 : Number(variantForm.sort_order),
    };

    if (!editingVariantId) {
      payload.stock_quantity = variantForm.stock_quantity === "" ? 0 : Number(variantForm.stock_quantity);
    }

    try {
      setSavingVariant(true);

      if (editingVariantId) {
        await axios.put(`/products/${editingId}/variants/${editingVariantId}`, payload);
        playSuccess();
        toast.success(t.variantSaved);
      } else {
        await axios.post(`/products/${editingId}/variants`, payload);
        playSuccess();
        toast.success(t.variantSaved);
      }

      resetVariantForm();
      setVariantEditorOpen(false);
      await reloadProductVariants();
    } catch (error) {
      const errorData = error.response?.data;
      const validationMessage = errorData?.errors
        ? Object.values(errorData.errors).flat().find(Boolean)
        : "";
      playError();
      toast.error(validationMessage || errorData?.message || t.somethingWentWrong);
    } finally {
      setSavingVariant(false);
    }
  };

  const deleteVariant = async (variant) => {
    if (!editingId) return;

    const confirmed = await confirmToast(t.variantDeleteConfirm, {
      confirmText: t.delete,
      cancelText: t.cancel,
    });

    if (!confirmed) return;

    try {
      await axios.delete(`/products/${editingId}/variants/${variant.id}`);
      playSuccess();
      toast.success(t.variantDeleted);
      resetVariantForm();
      setVariantEditorOpen(false);
      await reloadProductVariants();
    } catch (error) {
      playError();
      toast.error(error.response?.data?.message || t.somethingWentWrong);
    }
  };

  return <div className="product-create-section admin-variant-management">
                      <div className="admin-variant-stock-summary">
                        <strong>{formatVariantText(t.variantGenerator.stockSummary,
                          { count: editingProductVariants.length, stock: editingVariantStockTotal })}</strong>
                        <small>{t.stockManagedInInventory}</small>
                      </div>
                      {hasVariantStockMismatch && <div className="variant-stock-warning" role="note">
                        <p><i className="bi bi-exclamation-triangle" aria-hidden="true" />{t.variantStockMismatchWarning}</p>
                        <div>
                          <span>{t.productStock}: {editingProductStock}</span>
                          <span>{t.totalVariantStock}: {editingVariantStockTotal}</span>
                        </div>
                      </div>}


	                  <details className="product-variant-disclosure" ref={existingVariantsRef}><summary>{t.variantGenerator.existing.replace("{count}", editingProductVariants.length)}</summary>
<div className="admin-variant-list">
	                    {editingProductVariants.length === 0 ? (
	                      <div className="admin-variant-empty">{t.noVariantsFound}</div>
	                    ) : (
	                      editingProductVariants.map((variant) => {
	                        const isDefaultVariant = !variant.color && !variant.size;

	                        return (
	                          <div className="admin-variant-row" key={variant.id}>
	                            <div className="admin-variant-main">
                                  <strong>
                                    {[variant.color, variant.size].filter(Boolean).join(" / ") || t.noVariantOptions}
                                    {isDefaultVariant && <span className="admin-variant-type is-default">{t.noVariantCompatibility}</span>}
                                  </strong>
                                  <small className="admin-variant-sku" title={variant.variant_sku || undefined}>
                                    {variant.variant_sku || t.notAvailable}
                                  </small>
	                            </div>
	                            <div className="admin-variant-metrics">
                                  <span className="admin-variant-price" aria-label={t.sellPrice}>${Number(variant.selling_price ?? editingProduct?.selling_price ?? 0).toFixed(2)}</span>
                                  <span>{t.stock}: {Number(variant.stock_quantity || 0)}</span>
	                              <span>{variant.is_active ? t.activeVariant : t.inactiveVariant}</span>
	                            </div>
		                            <div className="admin-variant-actions">
		                              <button
		                                type="button"
		                                className="btn btn-outline-primary btn-sm"
                                    disabled={batchBusy}
	                                onClick={() => { startEditVariant(variant); setVariantEditorOpen(true); }}
	                              >
	                                <i className="bi bi-pencil-square me-1" aria-hidden="true"></i>
	                                {t.edit}
	                              </button>
	                              <button
	                                type="button"
	                                className="btn btn-sm admin-variant-delete"
	                                onClick={async () => {
                                      setVariantDeletePending(true);
                                      try { await deleteVariant(variant); }
                                      finally { setVariantDeletePending(false); }
                                    }}
	                                disabled={batchBusy || variantDeletePending || editingProductVariants.length <= 1}
	                              >
	                                <i className="bi bi-trash me-1" aria-hidden="true"></i>
	                                {t.delete}
	                              </button>
	                            </div>
	                          </div>
	                        );
	                      })
	                    )}
	                  </div>

                      </details>
                      <ProductVariantDrafts key={editingId} t={t} product={editingProduct} existingVariants={editingProductVariants}
                        onReloadVariants={reloadProductVariants} onBusyChange={handleBatchBusy} externalBusy={savingVariant || variantDeletePending}
                        onSaved={() => { if (existingVariantsRef.current) existingVariantsRef.current.open = true; }}
                        onAddManually={() => { resetVariantForm(); setVariantEditorOpen(true); }} />

                      {variantEditorOpen && <fieldset className="admin-variant-form" disabled={batchBusy}>
	                    <div className="admin-variant-form-heading">
		                      <div>
		                        <strong>{editingVariantId ? t.editVariant : t.addVariant}</strong>
		                      </div>
                          <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => { resetVariantForm(); setVariantEditorOpen(false); }}>
                            {t.cancel}
                          </button>
	                    </div>
                        <fieldset className="product-variant-group">
                          <legend>{t.productEditor.variantDetails}</legend>
                          <div className="row g-2">
                            {[["color", t.variantColor, 100], ["size", t.variantSize, 100]].map(([name, label, maxLength]) => <div key={name}>
                              <label className="form-label" htmlFor={`variant-${name}`}>{label} ({t.optional})</label>
                              <input id={`variant-${name}`} className="form-control" name={name} value={variantForm[name]}
                                maxLength={maxLength} onChange={handleVariantChange}
                                list={`variant-${name}-suggestions`} />
                              <datalist id={`variant-${name}-suggestions`}>
                                {suggestions(name).map(value => <option key={value} value={value} />)}
                              </datalist>
                            </div>)}
                            <div>
                              <label className="form-label" htmlFor="variant-sku">{t.variantSku} ({t.optional})</label>
                              <input id="variant-sku" className="form-control" name="variant_sku" maxLength={255}
                                value={variantForm.variant_sku} onChange={handleVariantChange} aria-describedby="variant-sku-help" />
                              <small id="variant-sku-help" className="product-field-help">{t.productEditor.skuHelp}</small>
                            </div>
                          </div>
                          {duplicateCombination && <p role="alert" className="product-field-error">{t.duplicateVariantCombination}</p>}
                          {duplicateSku && <p role="alert" className="product-field-error">{t.duplicateVariantSku}</p>}
                        </fieldset>
                        <fieldset className="product-variant-group">
                          <legend>{t.productParentPricing}</legend>
                          <label className="product-pricing-toggle">
                            <input type="checkbox" checked={useProductPricing} onChange={changePricingMode} />
                            <span>{t.productEditor.useProductPricing}</span>
                          </label>
                          <p className="product-field-help">{t.productEditor.inheritHelp}</p>
                          {!useProductPricing && <div className="row g-3 product-pricing-grid">
                            {priceFields.map((name, index) => <MoneyField key={name} t={t} prefix="variant" name={name}
                              label={t.productEditor[priceLabels[index]]} value={variantForm[name]} onChange={handleVariantChange}
                              help={name === "purchase_cost" ? t.productEditor.costHelp : undefined} />)}
                          </div>}
                          <PricingPreview t={t} prices={effectiveVariantPrices} />
                        </fieldset>
                        <fieldset className="product-variant-group">
                          <legend>{t.inventory}</legend>
                          <div className="row g-2 admin-variant-form-grid">
                            {[["stock_quantity", editingVariantId ? t.variantStockQuantity : t.initialStock, Boolean(editingVariantId)],
                              ["low_stock_threshold", t.lowStockThreshold, false]].map(([name, label, readOnly]) => <div key={name}>
                              <label className="form-label" htmlFor={`variant-${name}`}>{label}</label>
                              <input id={`variant-${name}`} className="form-control" name={name} type="number" min="0" step="1" inputMode="numeric"
                                value={variantForm[name]} disabled={readOnly} onChange={handleVariantChange}
                                aria-describedby={readOnly ? `variant-${name}-help` : undefined} />
                              {readOnly && <small id={`variant-${name}-help`} className="product-field-help">{t.stockManagedInInventory}</small>}
                            </div>)}
                            <div>
                              <label className="form-label" htmlFor="variant-status">{t.status}</label>
                              <select id="variant-status" className="form-select" name="is_active" value={variantForm.is_active} onChange={handleVariantChange}>
                                <option value="1">{t.activeVariant}</option>
                                <option value="0">{t.inactiveVariant}</option>
                              </select>
                            </div>
                          </div>
                        </fieldset>
                        <div className="product-variant-review">
                          <div>
                            <strong>{[variantForm.color, variantForm.size].filter(Boolean).join(" · ") || t.noVariantOptions}</strong>
                            {variantForm.variant_sku && <span>{t.variantSku}: {variantForm.variant_sku}</span>}
                            <span>{t.productEditor.sellingPrice}: ${Number(effectiveVariantPrices.selling_price ?? 0).toFixed(2)} · {t.stock}: {variantForm.stock_quantity || "0"}</span>
                          </div>
                          <button className="btn btn-primary" type="button" onClick={saveVariant} disabled={savingVariant || batchBusy}>
                            {savingVariant ? t.saving : editingVariantId ? t.updateVariant : t.addVariant}
                          </button>
                        </div>
	                  </fieldset>}
</div>;
}
