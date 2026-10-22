import { useEffect, useRef, useState } from "react";
import { confirmToast } from "../utils/notify";
import { duplicateSkuKeys, generateVariantDrafts, normalizeOptionValues } from "../utils/productVariantDrafts";
import { validateVariantDrafts } from "../utils/productVariantBatch";
import useVariantBatchSave from "../hooks/useVariantBatchSave";
import { formatVariantText as format } from "../utils/variantText";
import "../styles/product-variant-drafts.css";

const localForm = "product-variant-local-drafts";
const prices = [["selling_price", "sellingPrice", "bi-currency-dollar"], ["original_price", "originalPrice", "bi-tag"], ["purchase_cost", "costPrice", "bi-wallet2"]];
const optionSignature = (colors, sizes) => JSON.stringify([colors, sizes]);

function OptionInput({ name, label, values, onChange, addLabel, removeLabel, placeholder }) {
  const [input, setInput] = useState("");
  const [adding, setAdding] = useState(false);
  const inputRef = useRef(null);
  const addRef = useRef(null);
  const returnFocus = useRef(false);
  useEffect(() => {
    if (adding) inputRef.current?.focus();
    else if (returnFocus.current) {
      addRef.current?.focus();
      returnFocus.current = false;
    }
  }, [adding]);
  const close = (focus) => {
    returnFocus.current = focus;
    setInput("");
    setAdding(false);
  };
  const add = (text = input, focus = true) => {
    onChange(normalizeOptionValues([...values, ...text.split(",")]));
    close(focus);
  };
  const labelId = `draft-option-${name}-label`;
  return <div className="variant-option-field">
    <label id={labelId} className="form-label" htmlFor={adding ? `draft-option-${name}` : undefined}>{label}</label>
    <div className="variant-option-chips">
      {values.map(value => <span className="variant-option-chip" key={value}>
        <span>{value}</span>
        <button type="button" aria-label={format(removeLabel, { value })}
          onClick={() => onChange(values.filter(item => item !== value))}>
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
      </span>)}
      {adding ? <input ref={inputRef} id={`draft-option-${name}`} form={localForm}
        className="form-control variant-option-input" value={input} maxLength={100}
        aria-labelledby={labelId} placeholder={placeholder} enterKeyHint="done"
        onChange={event => setInput(event.target.value)}
        onBlur={() => add(input, false)}
        onPaste={event => {
          const text = event.clipboardData.getData("text");
          if (!text.includes(",")) return;
          event.preventDefault();
          const { selectionStart, selectionEnd } = event.currentTarget;
          add(input.slice(0, selectionStart) + text + input.slice(selectionEnd));
        }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === "Enter" || event.key === ",") {
            event.preventDefault();
            add();
          } else if (event.key === "Escape") {
            event.preventDefault();
            close(true);
          }
        }} /> : <button ref={addRef} type="button" className="variant-option-add"
        onClick={() => setAdding(true)}>
        <i className="bi bi-plus-lg" aria-hidden="true" />{addLabel}
      </button>}
    </div>
  </div>;
}

// Draft controls have no parent form owner: only the explicit Save Variants action
// submits them. Product metadata and manual variants retain their own save paths.
export default function ProductVariantDrafts({ t, product, existingVariants, onAddManually,
  onReloadVariants, onBusyChange, onSaved, externalBusy = false }) {
  const copy = t.variantGenerator;
  const [colors, setColors] = useState([]);
  const [sizes, setSizes] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [generation, setGeneration] = useState(null);
  const [expanded, setExpanded] = useState(null);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const confirmationInFlight = useRef(false);
  const total = colors.length || sizes.length ? Math.max(1, colors.length) * Math.max(1, sizes.length) : 0;
  const duplicateSkus = duplicateSkuKeys(drafts, existingVariants);
  const clientErrors = validateVariantDrafts(drafts, existingVariants);
  const stockBlocked = existingVariants.length === 0 && Number(product.stock) > 0;
  const compatibilityBlocked = existingVariants.some(variant => !String(variant.color ?? "").trim() && !String(variant.size ?? "").trim());
  const batch = useVariantBatchSave({
    t, product, drafts, setDrafts, onReloadVariants, onBusyChange,
    invalid: Object.keys(clientErrors).length > 0 || duplicateSkus.size > 0 || drafts.length > 100
      || stockBlocked || compatibilityBlocked || confirming || externalBusy,
    onSaved: () => { setGeneration(null); setExpanded(null); setError(""); onSaved?.(); },
  });
  const controlsLocked = batch.locked || confirming || externalBusy;
  const inheritedCount = drafts.filter(draft => prices.every(([field]) => draft[field] === null)).length;
  const openingStock = drafts.reduce((sum, draft) => sum + Number(draft.stock_quantity ?? 0), 0);
  const optionsChanged = generation && generation.signature !== optionSignature(colors, sizes);
  const labelFor = draft => draft.color
    ? [draft.color, draft.size].filter(Boolean).join(" / ")
    : `${t.variantSize} ${draft.size}`;
  const update = (key, field, value) => {
    if (batch.isLocked() || confirming || externalBusy) return;
    if (drafts.find(draft => draft.client_key === key)?.[field] !== value) batch.clearFieldError(key, field);
    setDrafts(current => current.map(draft => draft.client_key === key ? { ...draft, [field]: value } : draft));
  };
  const updateInteger = (key, field, text, fallback) => {
    if (text === "") update(key, field, fallback);
    else if (/^\d+$/.test(text) && Number.isSafeInteger(Number(text))) update(key, field, Number(text));
  };
  const updatePrice = (key, field, text) => {
    if (text === "") update(key, field, null);
    else if (Number.isFinite(Number(text)) && Number(text) >= 0) update(key, field, Number(text));
  };
  const generate = async () => {
    if (confirmationInFlight.current || batch.isLocked() || externalBusy) return;
    if (!total || total > 100) {
      setError(!total ? copy.emptyOptions : copy.tooMany);
      return;
    }
    if (drafts.length) {
      confirmationInFlight.current = true;
      setConfirming(true);
      try {
        const confirmed = await confirmToast(copy.regenerateWarning, {
          title: copy.regenerate, confirmText: copy.regenerateConfirm, cancelText: t.cancel,
        });
        if (!confirmed) return;
      } finally {
        confirmationInFlight.current = false;
        setConfirming(false);
      }
    }
    const result = generateVariantDrafts({
      colors, sizes, sizeType: null, existingVariants, productCode: product.product_code,
    });
    setDrafts(result.drafts);
    setGeneration({ total: result.total, existingCount: result.existingCount, count: result.drafts.length,
      signature: optionSignature(colors, sizes) });
    setExpanded(null);
    setError("");
    batch.resetErrors();
  };

  return <section className="product-variant-drafts" aria-labelledby="variant-options-heading"
    onKeyDown={event => {
      if (!event.nativeEvent.isComposing && event.keyCode !== 229 && event.key === "Enter"
        && event.target.tagName === "INPUT") event.preventDefault();
    }}>
    <div className="variant-drafts-heading">
      <h3 id="variant-options-heading">{copy.addNew}</h3>
      <button type="button" className="variant-manual-add" disabled={controlsLocked}
        onClick={onAddManually}>{copy.addManually}</button>
    </div>
    <p className="variant-drafts-intro">{copy.intro}</p>
    {stockBlocked
      && <p className="variant-draft-warning" role="note">{copy.stockWarning}</p>}
    {compatibilityBlocked
      && <p className="variant-draft-warning" role="note">{copy.compatibilityWarning}</p>}
    <fieldset className="variant-drafts-controls" disabled={controlsLocked}>
      <legend className="visually-hidden">{copy.options}</legend>
      <div className="variant-options-grid">
        <OptionInput name="color" label={t.variantColor} values={colors} onChange={setColors}
          addLabel={copy.addColor} removeLabel={copy.removeColor} placeholder={copy.typeColor} />
        <OptionInput name="size" label={t.variantSize} values={sizes} onChange={setSizes}
          addLabel={copy.addSize} removeLabel={copy.removeSize} placeholder={copy.typeSize} />
      </div>
      {total > 0 && <p className="variant-combination-preview" aria-live="polite">
        {format(copy.createCount, { count: total })}
      </p>}
      {total > 100 && <p className="product-field-error" role="alert">{copy.tooMany}</p>}
      {optionsChanged && <p className="product-field-help">{copy.optionsChanged}</p>}
      {error && total <= 100 && <p className="product-field-error" role="alert">{error}</p>}
      <div className="variant-draft-actions">
        <button type="button" className="btn btn-primary variant-generate" onClick={generate} disabled={!total}>
          <i className="bi bi-grid-3x3-gap me-2" aria-hidden="true" />{total ? format(copy.generateCount, { count: total }) : copy.generate}
        </button>
      </div>
    </fieldset>

    {generation && drafts.length > 0 && <fieldset className="variant-draft-review" disabled={controlsLocked}>
      <div className="variant-draft-review-heading">
        <h3><i className="bi bi-layers variant-field-icon" aria-hidden="true" />{copy.generated}</h3>
        <span className="variant-unsaved-count" role="status">{format(copy.unsaved, { count: drafts.length })}</span>
      </div>
      <p className="product-field-help">{format(copy.generationSummary,
        { total: generation.total, existing: generation.existingCount, count: generation.count })}</p>
      {!String(product.product_code ?? "").trim() && <p className="product-field-help">{copy.noSku}</p>}
      {drafts.length > 0 && <div className="variant-draft-table-scroll" role="region" aria-label={copy.generated} tabIndex={0}>
        <table className="variant-draft-table" role="table">
          <thead className="visually-hidden" role="rowgroup"><tr role="row">
            {[copy.variant, copy.pricing, copy.openingStock, t.status, t.actions].map(heading =>
              <th scope="col" role="columnheader" key={heading}>{heading}</th>)}
          </tr></thead>
          {drafts.map(draft => {
            const label = labelFor(draft);
            const editing = expanded === draft.client_key;
            const duplicate = duplicateSkus.has(draft.client_key);
            const rowErrors = { ...clientErrors[draft.client_key], ...batch.rowErrors[draft.client_key] };
            const otherErrors = Object.entries(rowErrors).filter(([field]) => field !== "variant_sku");
            const skuError = rowErrors.variant_sku || (duplicate ? "duplicateSku" : null);
            const errorId = `errors-${draft.client_key}`;
            const fieldError = field => ({
              "aria-invalid": rowErrors[field] ? true : undefined,
              "aria-describedby": rowErrors[field] ? errorId : undefined,
            });
            const stockControl = <input form={localForm} className="form-control variant-opening-stock" type="number" min="0" step="1"
              inputMode="numeric" aria-label={`${copy.openingStock}: ${label}`} value={draft.stock_quantity}
              {...fieldError("stock_quantity")}
              onChange={event => updateInteger(draft.client_key, "stock_quantity", event.target.value, 0)} />;
            return <tbody key={draft.client_key} className="variant-draft-card" role="rowgroup">
              <tr className="variant-draft-card-header" role="row">
                <th scope="row" className="variant-draft-identity" role="rowheader"><span className="variant-draft-combination">{label}</span>
                  <span className="variant-draft-sku" title={draft.variant_sku || undefined}>{draft.variant_sku || "—"}</span>
                  {skuError && <small id={`sku-error-${draft.client_key}`} className="product-field-error">{copy[skuError]}</small>}
                  {otherErrors.length > 0 && <ul id={errorId} className="variant-row-errors" role="alert">
                    {[...new Set(otherErrors.map(([, key]) => key))].map(key => <li key={key}>{copy[key]}</li>)}
                  </ul>}</th>
                <td className="variant-draft-price" role="cell"><span className="variant-draft-meta-label">{copy.pricing}</span><span className="variant-pricing-state">
                  {draft.selling_price === null ? copy.inherited : `$${Number(draft.selling_price).toFixed(2)}`}
                </span></td>
                <td className="variant-draft-stock" role="cell"><span className="variant-draft-meta-label">{copy.openingStock}</span>
                  {editing ? <span className="variant-draft-stock-value">{draft.stock_quantity}</span> : stockControl}</td>
                <td className="variant-draft-status" role="cell"><span className="variant-draft-meta-label">{t.status}</span>
                  <span className={`variant-draft-status-badge${draft.is_active ? " is-active" : ""}`}>
                    {draft.is_active ? t.activeVariant : t.inactiveVariant}
                  </span></td>
                <td className="variant-draft-action-cell" role="cell"><div className="variant-draft-row-actions">
                  <button type="button" className="btn btn-outline-primary btn-sm" aria-expanded={editing}
                    aria-controls={`editor-${draft.client_key}`} aria-label={format(copy.editDraft, { variant: label })}
                    onClick={() => setExpanded(editing ? null : draft.client_key)}>
                    <i className={`bi ${editing ? "bi-chevron-up" : "bi-pencil-square"}`} aria-hidden="true" />
                    {editing ? copy.closeEditor : t.edit}</button>
                  <button type="button" className="btn btn-sm variant-draft-delete" aria-label={format(copy.removeDraft, { variant: label })}
                    onClick={() => {
                      if (batch.isLocked() || confirming || externalBusy) return;
                      setDrafts(current => current.filter(item => item.client_key !== draft.client_key));
                      if (editing) setExpanded(null);
                    }}><i className="bi bi-trash" aria-hidden="true" /></button>
                </div></td>
              </tr>
              {editing && <tr className="variant-draft-editor-row" role="row"><td colSpan={5} role="cell">
                <div id={`editor-${draft.client_key}`} className="variant-draft-editor" role="group"
                  aria-label={format(copy.editDraft, { variant: label })}>
                  <div className="variant-draft-pricing-grid">
                  {prices.map(([field, priceLabel, icon]) => <label key={field} className="form-label">
                    <span className="variant-field-label"><i className={`bi ${icon} variant-field-icon`} aria-hidden="true" />
                      <span>{t.productEditor[priceLabel]} <span className="variant-optional">({t.optional})</span></span></span>
                    <input form={localForm} className="form-control" type="number" min="0" step="0.01" inputMode="decimal"
                      aria-label={`${t.productEditor[priceLabel]}: ${label}`} placeholder={copy.inheritedPlaceholder}
                      {...fieldError(field)}
                      value={draft[field] ?? ""} onChange={event => updatePrice(draft.client_key, field, event.target.value)} />
                  </label>)}
                  </div>
                  <div className="variant-draft-inventory-grid">
                  <label className="form-label">
                    <span className="variant-field-label"><i className="bi bi-box-seam variant-field-icon" aria-hidden="true" /><span>{copy.openingStock}</span></span>
                    {stockControl}
                  </label>
                  <label className="form-label">
                    <span className="variant-field-label"><i className="bi bi-bell variant-field-icon" aria-hidden="true" /><span>{t.lowStockThreshold}</span></span>
                    <input form={localForm} className="form-control" type="number" min="0" step="1" inputMode="numeric"
                      aria-label={`${t.lowStockThreshold}: ${label}`} value={draft.low_stock_threshold ?? ""}
                      {...fieldError("low_stock_threshold")}
                      onChange={event => updateInteger(draft.client_key, "low_stock_threshold", event.target.value, null)} />
                  </label>
                  <label className="form-label">
                    <span className="variant-field-label"><i className="bi bi-check-circle variant-field-icon" aria-hidden="true" /><span>{t.status}</span></span>
                    <select form={localForm} className="form-select" aria-label={`${t.status}: ${label}`} {...fieldError("is_active")}
                      value={draft.is_active ? "1" : "0"} onChange={event => update(draft.client_key, "is_active", event.target.value === "1")}>
                      <option value="1">{t.activeVariant}</option><option value="0">{t.inactiveVariant}</option>
                    </select>
                  </label>
                  </div>
                  <label className="form-label variant-full-sku">
                    <span className="variant-field-label"><i className="bi bi-hash variant-field-icon" aria-hidden="true" /><span>{t.variantSku}</span></span>
                    <input form={localForm} className="form-control" maxLength={255} aria-label={`${t.variantSku}: ${label}`}
                      value={draft.variant_sku ?? ""} aria-invalid={Boolean(skuError) || undefined}
                      aria-describedby={skuError ? `sku-error-${draft.client_key}` : undefined}
                      onChange={event => update(draft.client_key, "variant_sku", event.target.value || null)} />
                  </label>
                </div>
              </td></tr>}
            </tbody>;
          })}
        </table>
      </div>}
    </fieldset>}
    {batch.feedback && <p className={batch.feedback.key === "reconciled" ? "product-field-help" : "variant-draft-warning"}
      role={batch.feedback.key === "reconciled" ? "status" : "alert"}>
      {format(copy[batch.feedback.key], batch.feedback.values || {})}
    </p>}
    {batch.needsReload && <button type="button" className="btn btn-outline-primary variant-reload"
      disabled={batch.phase !== "idle"} onClick={batch.reload}>
      <i className="bi bi-arrow-clockwise me-1" aria-hidden="true" />
      {batch.phase === "reloading" ? copy.reloading : copy.reload}
    </button>}
    {drafts.length > 0 && <div className="variant-save-actions">
      <p className="product-field-help">{format(copy.saveSummary,
        { inherited: inheritedCount, custom: drafts.length - inheritedCount, stock: openingStock })}</p>
      <button type="button" className="btn btn-primary" onClick={batch.save}
        disabled={Boolean(batch.disabled) || !onReloadVariants} aria-busy={batch.phase === "saving"}>
        <i className="bi bi-check2-circle me-2" aria-hidden="true" />
        {batch.phase === "saving" ? copy.saving : format(copy.saveCount, { count: drafts.length })}
      </button>
    </div>}
    {batch.phase === "reloading" && <p className="product-field-help" role="status">{copy.reloading}</p>}
  </section>;
}
