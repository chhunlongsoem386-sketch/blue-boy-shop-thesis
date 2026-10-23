import { useState } from "react";
import { useTelegramLanguage } from "../context/useTelegramLanguage";
import { resolveBackendMediaUrl } from "../utils/mediaUrl";

export default function ShopProductCard({ product }) {
  const { t } = useTelegramLanguage();
  const [failedImage, setFailedImage] = useState(null);
  const imageUrl = resolveBackendMediaUrl(product.image_url);
  const price = Number(product.selling_price ?? 0);
  const original = Number(product.original_price || 0);
  const discounted = original > price;
  return (
    <article className="telegram-shop__card">
      <div className="telegram-shop__card-media">
        {imageUrl && failedImage !== imageUrl ? (
          <img src={imageUrl} alt={product.name} loading="lazy" onError={() => setFailedImage(imageUrl)} />
        ) : <div className="telegram-shop__placeholder" role="img" aria-label={t.noProductImage}>{(product.name || "?").charAt(0)}</div>}
      </div>
      <div className="telegram-shop__card-body">
        <h2 title={product.name}>{product.name}</h2>
        <p className="telegram-shop__card-price"><strong>${price.toFixed(2)}</strong>{discounted && <del>${original.toFixed(2)}</del>}</p>
        <div className="telegram-shop__card-meta">
          {discounted && <span className="telegram-shop__discount">-{Math.round(((original - price) / original) * 100)}%</span>}
        </div>
      </div>
    </article>
  );
}
