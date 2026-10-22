import { ProductVariantToggle } from "./admin/ProductVariantSummary";

export default function AdminProductCell({
  product,
  t,
  variants,
  variantsExpanded,
  variantsControls,
  onToggleVariants,
}) {

  return (
    <div className="inventory-product-cell">
      <span className="inventory-product-image">
        {product.image_url ? (
          <img src={product.image_url} alt={product.name} />
        ) : (
          <i className="bi bi-image" aria-hidden="true" />
        )}
      </span>
      <div>
        <strong>{product.name}</strong>
        <small title={product.description || undefined}>{product.description || t.noDescription}</small>
        {variants.length > 0 && (
          <ProductVariantToggle
            count={variants.length}
            t={t}
            expanded={variantsExpanded}
            controls={variantsControls}
            onToggle={onToggleVariants}
          />
        )}
      </div>
    </div>
  );
}
