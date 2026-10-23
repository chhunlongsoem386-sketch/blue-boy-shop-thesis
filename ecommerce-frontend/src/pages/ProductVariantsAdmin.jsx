import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import langData, { getCategoryDisplayName } from "../lang";
import ProductVariantManager from "../components/ProductVariantManager";
import { isVariantProductSnapshot } from "../utils/productVariantBatch";
import { formatVariantText } from "../utils/variantText";
import { resolveBackendMediaUrl } from "../utils/mediaUrl";
import "../styles/product-editor.css";
import "./product-variants-admin.css";

async function fetchProduct(id) {
  const { data } = await axios.get(`/admin/products/${id}`);
  if (!isVariantProductSnapshot(data, id)) throw new Error("Invalid product refresh");
  return data;
}

function ProductVariantsPage({ id, lang }) {
  const t = langData[lang] || langData.EN;
  const navigate = useNavigate();
  const validId = /^[1-9]\d*$/.test(id || "") && Number.isSafeInteger(Number(id));
  const [state, setState] = useState({ status: validId ? "loading" : "not-found", product: null });
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let ignore = false;
    if (!validId) return undefined;
    fetchProduct(id).then(product => {
      if (!ignore) setState({ status: "ready", product });
    }).catch(error => {
      if (!ignore) setState({ status: error.response?.status === 404 ? "not-found" : "error", product: null });
    });
    return () => { ignore = true; };
  }, [id, retry, validId]);

  const reloadProductVariants = useCallback(async () => {
    const product = await fetchProduct(id);
    setState({ status: "ready", product });
    return product;
  }, [id]);

  const { product, status } = state;
  return <div className="admin-products-page admin-product-editor admin-product-variants-page">
    <header className="admin-panel product-variants-heading">
      <h1>{t.manageVariants}</h1>
      <div className="product-variants-navigation">
        <button type="button" className="btn btn-outline-secondary" disabled={busy} onClick={() => navigate("/admin/products")}>
          <i className="bi bi-arrow-left" aria-hidden="true" />{t.backToProducts}
        </button>
        {product && <button type="button" className="btn btn-outline-primary" disabled={busy} onClick={() => navigate(`/admin/products/${product.id}/edit`)}>
          <i className="bi bi-pencil-square" aria-hidden="true" />{t.editProduct}
        </button>}
      </div>
    </header>
    {status === "ready" ? <>
      <section className="admin-panel product-variants-context" aria-label={t.parentProduct}>
        <span className="inventory-product-image">
          {product.image_url ? <img src={resolveBackendMediaUrl(product.image_url)} alt={product.name} /> : <i className="bi bi-image" aria-hidden="true" />}
        </span>
        <div className="product-variants-context-body">
          <h2>{product.name}</h2>
          <dl>
            <div><dt>{t.productCodeSku}</dt><dd>{product.product_code || t.notAvailable}</dd></div>
            <div><dt>{t.category}</dt><dd>{getCategoryDisplayName(product.category?.name, t) || t.notAvailable}</dd></div>
            <div><dt>{t.productEditor.sellingPrice}</dt><dd>${Number(product.selling_price ?? 0).toFixed(2)}</dd></div>
          </dl>
          <p>{formatVariantText(t.variantGenerator.stockSummary, { count: product.variants.length, stock: Number(product.stock || 0) })}</p>
        </div>
      </section>
      <ProductVariantManager t={t} product={product} onReloadVariants={reloadProductVariants} onBusyChange={setBusy} />
    </> : <section className="admin-panel product-variants-state">
      <p role={status === "error" ? "alert" : "status"}>
        {status === "loading" ? t.loadingProducts : status === "not-found" ? t.productNotFound : t.failedToLoadProducts}
      </p>
      {status === "error" && <button type="button" className="btn btn-outline-primary" onClick={() => {
        setState({ status: "loading", product: null });
        setRetry(value => value + 1);
      }}>{t.retry}</button>}
    </section>}
  </div>;
}

export default function ProductVariantsAdmin({ lang = "EN" }) {
  const { id } = useParams();
  // Changing products discards only this page's local editor/drafts, never another product's data.
  return <ProductVariantsPage key={id} id={id} lang={lang} />;
}
