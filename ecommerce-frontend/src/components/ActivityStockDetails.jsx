import { useEffect, useState } from "react";

// Historical name/counts stay in the log. Only missing catalog information is resolved.
export default function ActivityStockDetails({ stock, t, loadProduct }) {
  const [catalog, setCatalog] = useState({ loading: true, product: null });
  useEffect(() => {
    let ignore = false;
    loadProduct(stock.productId).then(product => {
      if (!ignore) setCatalog({ loading: false, product });
    });
    return () => { ignore = true; };
  }, [stock.productId, loadProduct]);

  const text = value => typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
  const product = catalog.product;
  const variant = Array.isArray(product?.variants) ? product.variants.find(item =>
    String(item.id) === String(stock.variantId) && (item.product_id == null || String(item.product_id) === String(stock.productId))
  ) : null;
  const summary = variant ? [
    text(variant.color),
    text(variant.size) ? `${t.size} ${text(variant.size)}` : "",
  ].filter(Boolean).join(" · ") : "";
  const missing = catalog.loading ? t.loading : t.activityVariantDetail.unavailable;

  return <div className="activity-stock-details">
    <p className="activity-stock-catalog-note">{t.activityVariantDetail.catalogNote}</p>
    <dl className="activity-stock-identities">
      <div>
        <dt><i className="bi bi-box" aria-hidden="true" /> {t.product}</dt>
        <dd>
          <strong>{stock.productName}</strong>
          <span>{t.productCodeSku}: {text(product?.product_code) || missing}</span>
          <small>{t.productId} #{stock.productId}</small>
        </dd>
      </div>
      {stock.variantId && <div>
        <dt><i className="bi bi-tags" aria-hidden="true" /> {t.variant}</dt>
        <dd>
          <strong>{summary || missing}</strong>
          {text(variant?.variant_sku) && <span>{t.variantSku}: {text(variant.variant_sku)}</span>}
          <small>{t.variantId} #{stock.variantId}</small>
        </dd>
      </div>}
    </dl>
  </div>;
}
