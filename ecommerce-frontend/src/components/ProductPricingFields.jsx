const isBlank = value => value === "" || value === null || value === undefined;
const optionalNumber = value => isBlank(value) ? null : Number(value);

export function MoneyField({ t, prefix, name, label, value, onChange, required = false, help, error }) {
  const id = `${prefix}-${name}`;
  return <div className="product-money-field">
    <label className="form-label" htmlFor={id}>{label}{required ? " *" : ` (${t.optional})`}</label>
    <div className="product-money-input">
      <span aria-hidden="true">$</span>
      <input id={id} className="form-control" name={name} type="number" min="0" step="0.01" inputMode="decimal"
        placeholder={required ? "0.00" : t.optional} value={value} onChange={onChange} required={required}
        aria-invalid={error ? true : undefined} aria-describedby={help || error ? `${id}-help` : undefined} />
    </div>
    {(help || error) && <small id={`${id}-help`} className={error ? "product-field-error" : "product-field-help"} role={error ? "alert" : undefined}>{error || help}</small>}
  </div>;
}

export function PricingPreview({ t, prices }) {
  const selling = optionalNumber(prices.selling_price);
  const original = optionalNumber(prices.original_price);
  const cost = optionalNumber(prices.purchase_cost);
  if (selling === null || !Number.isFinite(selling) || selling < 0) return null;
  const discount = Number.isFinite(original) && original > selling
    ? Math.round(((original - selling) / original) * 100) : null;
  const margin = cost !== null && Number.isFinite(cost) && cost >= 0 ? selling - cost : null;
  if (discount === null && margin === null) return null;
  return <div className="product-pricing-preview" aria-live="polite">
    {discount !== null && <span>{t.productEditor.discountPreview}: <strong>{discount}% {t.off}</strong></span>}
    {margin !== null && <span title={t.productEditor.marginHelp}>{t.productEditor.unitMargin}: <strong>${margin.toFixed(2)}</strong></span>}
  </div>;
}

