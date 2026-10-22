import "./product-variant-summary.css";

const statusLabels = (t) => ({ out: t.outOfStock, low: t.lowStock, in: t.inStock });

export function ProductVariantToggle({ count, t, expanded, controls, onToggle }) {
  return (
    <button
      type="button"
      className="product-variant-toggle"
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={onToggle}
    >
      <i className="bi bi-chevron-down" aria-hidden="true" />
      {t.productVariants}: {count}
    </button>
  );
}

export default function ProductVariantSummary({ variants, t, id }) {
  const labels = statusLabels(t);

  return (
    <table
        id={id}
        className="product-variant-summary__table"
        aria-label={`${t.productVariants}: ${variants.length}`}
      >
        <thead>
          <tr>
            <th scope="col">{t.variantSku}</th>
            <th scope="col">{t.variantColor}</th>
            <th scope="col">{t.variantSize}</th>
            <th scope="col">{t.stock}</th>
            <th scope="col">{t.status}</th>
          </tr>
        </thead>
        <tbody>
          {variants.map((variant) => {
            const status = variant.stockStatusKey || "in";

            return (
              <tr key={variant.id}>
                <td data-label={t.variantSku}>{variant.variant_sku || t.defaultVariant}</td>
                <td data-label={t.variantColor}>{variant.color || "—"}</td>
                <td data-label={t.variantSize}>{variant.size || "—"}</td>
                <td data-label={t.stock}>{Number(variant.stock_quantity || 0)}</td>
                <td data-label={t.status}>
                  <span className={`product-variant-summary__status admin-stock-badge is-${status}`}>
                    {labels[status] || labels.in}
                  </span>
                  {variant.is_active === false && (
                    <span className="product-variant-summary__inactive">{t.inactiveVariant}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
  );
}
