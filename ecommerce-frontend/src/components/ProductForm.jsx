import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { MoneyField, PricingPreview } from "./ProductPricingFields";
import { formatVariantText } from "../utils/variantText";
import { resolveBackendMediaUrl } from "../utils/mediaUrl";
import "../styles/product-editor.css";

const priceFields = ["selling_price", "original_price", "purchase_cost"];
const priceLabels = ["sellingPrice", "originalPrice", "costPrice"];
const isBlank = value => value === "" || value === null || value === undefined;
function SelectedMediaPreview({ file, video }) {
  const mediaRef = useRef(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    mediaRef.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <figure>
    {video ? <video ref={mediaRef} controls preload="metadata" /> : <img ref={mediaRef} alt={file.name} />}
    <figcaption>{file.name}</figcaption>
  </figure>;
}

function ProductUpload({ name, accept, multiple, files, label, uploadLabel, onChange }) {
  return <div className="product-upload-control">
    <label className="product-upload-picker">
      <i className="bi bi-cloud-arrow-up" aria-hidden="true" />
      <span>{uploadLabel}</span>
      <input type="file" name={name} accept={accept} multiple={multiple} onChange={onChange} aria-label={label} />
    </label>
    <div className="product-upload-previews">
      {files.filter(file => file instanceof File).map((file, index) => <SelectedMediaPreview key={`${name}-${index}`} file={file} video={accept.startsWith("video")} />)}
    </div>
  </div>;
}

export default function ProductForm({ t, editingId, form, handleSubmit, handleChange, usesBlueBoyFashionForm, loadingCategories, categories, displayCategory, editingProductStock, editingProductVariants, existingProductMedia, onCancel }) {
  const rootRef = useRef(null);
  const originalPriceError = !isBlank(form.original_price) && !isBlank(form.selling_price)
    && Number(form.original_price) < Number(form.selling_price) ? t.originalPriceMustBeGreater : "";
  useEffect(() => {
    const topbar = document.querySelector(".admin-topbar");
    if (!topbar) return;
    const observer = new ResizeObserver(() => rootRef.current?.style.setProperty("--product-editor-top", `${topbar.getBoundingClientRect().height}px`));
    observer.observe(topbar);
    return () => observer.disconnect();
  }, []);
  return <div className="admin-products-page admin-product-editor" ref={rootRef}>
    <header className="product-editor-header">
      <div className="product-editor-title">
        <button type="button" className="btn btn-outline-secondary" onClick={onCancel} aria-label={t.back}><i className="bi bi-arrow-left" aria-hidden="true" /></button>
        <h1>{editingId ? t.editProduct : t.addProduct}</h1>
      </div>
      <div className="product-editor-actions">
        <button type="button" className="btn btn-outline-secondary" onClick={onCancel}>{t.cancel}</button>
        <button type="submit" form="admin-product-editor-form" className="btn btn-primary"><i className="bi bi-check2-circle me-2" aria-hidden="true" />{editingId ? t.productEditor.saveChanges : t.productEditor.saveProduct}</button>
      </div>
    </header>
    <form id="admin-product-editor-form" onSubmit={handleSubmit} className="product-editor-columns">
      <div className="product-editor-column">

	              <div className="product-create-section">
	                <div className="product-create-section-title">
	                  <span>{t.basicInformation}</span>
	                </div>
                <div className="row g-3 product-basic-grid">
                  <div className="col-lg-5 col-md-6 product-field-full">
                    <label className="form-label" htmlFor="product-name">{t.productName} *</label>
                    <input
                      id="product-name"
                      required
                      className="form-control"
                      name="name"
                      placeholder={usesBlueBoyFashionForm ? t.mensSneakerExample : t.productName}
                      value={form.name}
                      onChange={handleChange}
                    />
                  </div>

                  <div className="col-lg-3 col-md-6 product-field-full">
                    <label className="form-label" htmlFor="product-code">{t.productCodeSku} ({t.optional})</label>
                    <input
                      id="product-code"
                      maxLength={255}
                      className="form-control"
                      name="product_code"
                      placeholder={t.productCodeSkuPlaceholder}
                      value={form.product_code}
                      onChange={handleChange}
                    />
                  </div>

                  <div className="col-lg-2 col-md-6 product-field-half">
                    <label className="form-label" htmlFor="product-category">{t.category} *</label>
                    <select
                      id="product-category"
                      required
                      className="form-select"
                      name="category_id"
                      value={form.category_id}
                      onChange={handleChange}
                      disabled={loadingCategories}
                    >
                      <option value="">{t.selectCategory}</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {displayCategory(c)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="col-lg-2 col-md-6 product-field-half">
                    <label className="form-label">{t.status}</label>
                    <select
                      className="form-select"
                      name="is_active"
                      value={form.is_active}
                      onChange={handleChange}
                    >
                      <option value="1">{t.activeStatus}</option>
                      <option value="0">{t.hiddenStatus}</option>
                    </select>
                  </div>
                </div>
              </div>

	              <div className="product-create-section product-create-section-pricing">
	                <div className="product-create-section-title">
	                  <span>{t.productParentPricing}</span>
	                </div>
                <div className="row g-3 product-pricing-grid">
                  {priceFields.map((name, index) => <MoneyField key={name} t={t} prefix="product" name={name}
                    label={t.productEditor[priceLabels[index]]} value={form[name]} onChange={handleChange}
                    required={name === "selling_price"}
                    help={t.productEditor[name === "selling_price" ? "sellingHelp" : name === "original_price" ? "originalHelp" : "costHelp"]}
                    error={name === "original_price" ? originalPriceError : undefined} />)}
                </div>
                <PricingPreview t={t} prices={form} />
              </div>

	              <div className="product-create-section">
	                <div className="product-create-section-title">
	                  <span>{t.description}</span>
	                </div>
                <div className="row g-3 product-text-grid">
                  <div className="col-md-5 product-field-full">
                    <label className="form-label">{t.productDescription}</label>
                    <input
                      className="form-control"
                      name="description"
                      placeholder={t.productDescription}
                      value={form.description}
                      onChange={handleChange}
                    />
                  </div>

                  <div className="col-md-7 product-field-full">
                    <label className="form-label">{t.productOverview}</label>
                    <textarea
                      className="form-control"
                      name="overview"
                      rows="3"
                      placeholder={t.productOverview}
                      value={form.overview}
                      onChange={handleChange}
                    />
                  </div>
                </div>
              </div>

      </div>
      <div className="product-editor-column">

	              <div className="product-create-section product-media-section">
	                <div className="product-create-section-title">
	                  <span>{t.productImages}</span>
	                </div>

                {editingId && (
                  <div className="product-current-media-panel">
	                    <div className="product-current-media-heading">
	                      <div>
	                        <span>{t.currentExistingMedia}</span>
	                      </div>
	                    </div>

                    {(existingProductMedia.mainImage || existingProductMedia.detailImages.length > 0 || existingProductMedia.galleryImages.length > 0) ? (
                      <div className="product-current-media-grid">
                        {existingProductMedia.mainImage && (
                          <div className="product-current-media-card is-main">
                            <span className="product-current-media-label">
                              <i className="bi bi-image" aria-hidden="true"></i>
                              {existingProductMedia.mainImage.label}
                            </span>
                            <img
                              src={existingProductMedia.mainImage.url}
                              alt={existingProductMedia.mainImage.label}
                            />
                            <small>{t.currentMediaAlreadySaved}</small>
                          </div>
                        )}

                        {existingProductMedia.detailImages.map((image) => (
                          <div className="product-current-media-card" key={image.url}>
                            <span className="product-current-media-label">
                              <i className="bi bi-card-image" aria-hidden="true"></i>
                              {image.label}
                            </span>
                            <img src={resolveBackendMediaUrl(image.url)} alt={image.label} />
                            <small>{t.currentMediaAlreadySaved}</small>
                          </div>
                        ))}

                        {existingProductMedia.galleryImages.map((image) => (
                          <div className="product-current-media-card" key={image.url}>
                            <span className="product-current-media-label">
                              <i className="bi bi-images" aria-hidden="true"></i>
                              {image.label}
                            </span>
                            <img src={resolveBackendMediaUrl(image.url)} alt={image.label} />
                            <small>{t.currentMediaAlreadySaved}</small>
                          </div>
                        ))}


                      </div>
                    ) : (
                      <div className="product-current-media-empty">
                        <i className="bi bi-inbox" aria-hidden="true"></i>
                        <span>{t.noExistingMedia}</span>
                      </div>
                    )}
                  </div>
                )}

                <details className="product-media-disclosure">
                  <summary>{t.productEditor.addReplaceImages}</summary>
                <div className="row g-3">
                  <div className="col-md-6">
                    <div className="product-media-upload-card is-main">
                      <i className="bi bi-image" aria-hidden="true"></i>
                      <div>
                        <label className="form-label">{t.mainImage}</label>
                        <small>{editingId ? t.mainImageReplacementHelp : t.mainImageHelp}</small>
                        <ProductUpload name="main_image" accept="image/*" files={[form.main_image]} label={t.mainImage} uploadLabel={t.productEditor.upload} onChange={handleChange} />
                      </div>
                    </div>
                  </div>

                  <div className="col-md-6">
                    <div className="product-media-upload-card">
                      <i className="bi bi-images" aria-hidden="true"></i>
                      <div>
                        <label className="form-label">{t.galleryImages}</label>
                        <small>{editingId ? t.galleryImagesReplacementHelp : t.galleryImagesHelp}</small>
                        <ProductUpload name="gallery" accept="image/*" multiple files={form.gallery} label={t.galleryImages} uploadLabel={t.productEditor.upload} onChange={handleChange} />
                      </div>
                    </div>
                  </div>

	                  <div className="col-12">
	                    <div className="product-media-subsection-title">
	                      <span>{t.additionalDetailImages}</span>
	                    </div>
	                  </div>

                  {[
                    ["detail_images_0", t.detailImage1],
                    ["detail_images_1", t.detailImage2],
                    ["detail_images_2", t.detailImage3],
                  ].map(([name, label]) => (
                    <div className="col-md-4" key={name}>
                      <div className="product-media-upload-card compact">
                        <i className="bi bi-card-image" aria-hidden="true"></i>
                        <div>
                          <label className="form-label">{label}</label>
                          <small>{editingId ? t.detailImagesReplacementHelp : t.detailImagesHelp}</small>
                          <ProductUpload name={name} accept="image/*" files={[form.detail_images[Number(name.slice(-1))]]} label={label} uploadLabel={t.productEditor.upload} onChange={handleChange} />
                        </div>
                      </div>
                    </div>
                  ))}
                  <div className="col-md-6 product-video-upload">
                    <div className="product-media-upload-card compact">
                      <div>
                        <label className="form-label"><i className="bi bi-camera-video me-1" aria-hidden="true" />{t.productVideo}</label>
                        <small>{editingId ? t.videoReplacementHelp : t.videoUploadHelp}</small>
                        <ProductUpload name="video" accept="video/mp4,video/webm,video/quicktime" files={[form.video]} label={t.productVideo} uploadLabel={t.productEditor.upload} onChange={handleChange} />
                      </div>
                    </div>
                    {existingProductMedia.video && (
                      <div className="product-current-media-card is-video">
                        <span className="product-current-media-label">
                          <i className="bi bi-camera-video" aria-hidden="true"></i>
                          {existingProductMedia.video.label}
                        </span>
                        <video src={existingProductMedia.video.url} controls preload="metadata" />
                        <small>{t.currentMediaAlreadySaved}</small>
                      </div>
                    )}
                  </div>
                </div>
                </details>
              </div>

      </div>

      {editingId && <section className="product-create-section product-variant-summary">
        <div className="product-create-section-title"><span>{t.productVariants}</span></div>
        <p>{formatVariantText(t.variantGenerator.stockSummary,
          { count: editingProductVariants.length, stock: editingProductStock })}</p>
        <Link className="btn btn-outline-primary" to={`/admin/products/${editingId}/variants`}>
          <i className="bi bi-layers me-2" aria-hidden="true" />{t.manageVariants}
        </Link>
      </section>}
	

    </form>
  </div>;
}
