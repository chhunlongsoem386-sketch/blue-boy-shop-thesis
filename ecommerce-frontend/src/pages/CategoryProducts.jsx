import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import langData, { getCategoryDisplayName } from "../lang";
import { resolveBackendMediaUrl } from "../utils/mediaUrl";

function CategoryProducts({ lang }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const t = langData[lang] || langData.EN;
  const displayCategoryName = (categoryName) =>
    getCategoryDisplayName(categoryName, t) || t.category;

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [sortBy, setSortBy] = useState("newest");
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");

  const handleReturn = () => {
    if (window.history.length > 1) {
      navigate(-1);
      return;
    }

    navigate("/home");
  };

  useEffect(() => {
    const loadCategoryPage = async () => {
      try {
        setLoading(true);
        setPageError("");
        const [productRes, categoryRes] = await Promise.all([
          axios.get("/products"),
          axios.get("/categories"),
        ]);

        setProducts(Array.isArray(productRes.data) ? productRes.data : []);
        setCategories(Array.isArray(categoryRes.data) ? categoryRes.data : []);
      } catch (error) {
        console.error(error);
        setPageError(t.failedToLoadProducts);
      } finally {
        setLoading(false);
      }
    };

    loadCategoryPage();
  }, [t.failedToLoadProducts]);

  const currentCategory = useMemo(() => {
    return categories.find((category) => String(category.id) === String(id));
  }, [categories, id]);

  const categoryProducts = useMemo(() => {
    const filtered = products.filter(
      (product) =>
        String(product.category_id || product.category?.id) === String(id) &&
        product.is_active !== false
    );

    const result = [...filtered];

    if (sortBy === "name-asc") {
      result.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    } else if (sortBy === "price-low") {
      result.sort((a, b) => Number(a.selling_price ?? 0) - Number(b.selling_price ?? 0));
    } else if (sortBy === "price-high") {
      result.sort((a, b) => Number(b.selling_price ?? 0) - Number(a.selling_price ?? 0));
    } else {
      result.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    }

    return result;
  }, [id, products, sortBy]);

  const groupedProducts = useMemo(() => {
    const getProductFamily = (product) => {
      const name = (product.name || "").toLowerCase();
      const categoryName = (currentCategory?.name || "").toLowerCase();
      const isPhoneAccessoryCategory =
        categoryName.includes("phone accessories") ||
        categoryName.includes("phone accessory");

      if (isPhoneAccessoryCategory) {
        if (
          name.includes("adapter") ||
          name.includes("charger") ||
          name.includes("charging") ||
          name.includes("powerbank") ||
          name.includes("power bank") ||
          name.includes("gan") ||
          name.includes(" pd") ||
          name.includes("wall charger") ||
          name.includes("fast charge") ||
          name.includes("fast charging")
        ) {
          return "Adapter";
        }

        if (
          name.includes("case") ||
          name.includes("cover") ||
          name.includes("keyboard")
        ) {
          return "Case";
        }

        if (
          name.includes("cable") ||
          name.includes("usb-c") ||
          name.includes("type-c") ||
          name.includes("type c") ||
          name.includes("lightning") ||
          name.includes("magsafe")
        ) {
          return "Cable";
        }

        if (
          name.includes("earbud") ||
          name.includes("airpod") ||
          name.includes("headphone") ||
          name.includes("pods") ||
          name.includes("headset")
        ) {
          return "Earbuds";
        }

        if (
          name.includes("ipad") ||
          name.includes("tablet") ||
          name.includes(" tab ")
        ) {
          return "iPad Accessories";
        }

        return "Phone Accessories";
      }

      const isTabletCategory =
        categoryName.includes("ipad") ||
        categoryName.includes("tablet") ||
        categoryName.includes("teblet");
      const isTabletProduct =
        isTabletCategory ||
        name.includes("ipad") ||
        name.includes("tablet") ||
        name.includes("matepad") ||
        name.includes(" tab ");

      if (isTabletProduct) {
        if (name.includes("huawei") || name.includes("matepad")) return "HUAWEI Tablet";
        if (name.includes("samsung") || name.includes("galaxy")) return "SAMSUNG Tablet";
        if (name.includes("ipad")) return "iPad";
        return "Tablet";
      }

      if (name.includes("iphone")) return "iPhone";
      if (name.includes("samsung") || name.includes("galaxy")) return "Samsung";
      if (name.includes("watch")) return "Smart Watch";
      if (
        name.includes("earbud") ||
        name.includes("airpod") ||
        name.includes("headphone") ||
        name.includes("pods")
      ) {
        return "Earbuds";
      }
      if (name.includes("computer") || name.includes("laptop") || name.includes("macbook")) {
        return "Computer";
      }
      if (name.includes("fan")) return "Fan";

      return displayCategoryName(currentCategory?.name);
    };

    const familyOrder = [
      "Adapter",
      "Case",
      "Cable",
      "Earbuds",
      "iPad Accessories",
      "Phone Accessories",
      "iPad",
      "SAMSUNG Tablet",
      "HUAWEI Tablet",
      "Tablet",
    ];

    return categoryProducts.reduce((groups, product) => {
      const title = getProductFamily(product);
      const key = title.toLowerCase();
      const existingGroup = groups.find((group) => group.key === key);

      if (existingGroup) {
        existingGroup.products.push(product);
        return groups;
      }

      return [...groups, { key, title, products: [product] }];
    }, []).sort((a, b) => {
      const aIndex = familyOrder.indexOf(a.title);
      const bIndex = familyOrder.indexOf(b.title);

      if (aIndex === -1 && bIndex === -1) return 0;
      if (aIndex === -1) return 1;
      if (bIndex === -1) return -1;
      return aIndex - bIndex;
    });
  }, [categoryProducts, currentCategory?.name, t]);

  return (
    <main className="category-products-page">
      <section className="category-products-header">
        <div>
          <button
            type="button"
            className="category-return-btn"
            onClick={handleReturn}
          >
            <i className="bi bi-arrow-left" aria-hidden="true"></i>
            <span>{t.back}</span>
          </button>
          <h1>
            {t.categoryProductsTitle || t.productsLabel}{" "}
            {currentCategory?.name ? `( ${displayCategoryName(currentCategory.name)} )` : ""}
          </h1>
          <p>
            {t.showingProducts
              .replace("{count}", categoryProducts.length)
              .replace("{plural}", categoryProducts.length !== 1 ? t.pluralSuffix : "")}
          </p>
        </div>

        <select
          className="form-select category-products-sort"
          value={sortBy}
          onChange={(event) => setSortBy(event.target.value)}
        >
          <option value="newest">{t.newest}</option>
          <option value="name-asc">{t.nameAZ}</option>
          <option value="price-low">{t.priceLowToHigh}</option>
          <option value="price-high">{t.priceHighToLow}</option>
        </select>
      </section>

      {pageError && <div className="alert alert-danger text-center">{pageError}</div>}

      {loading ? (
        <div className="text-center py-5">{t.loadingProducts}</div>
      ) : categoryProducts.length === 0 ? (
        <div className="alert alert-secondary text-center">{t.noProductsFound}</div>
      ) : (
        <div className="category-family-stack">
          {groupedProducts.map((group) => (
            <section key={group.key}>
              <div className="category-family-banner">
                <span className="category-family-icon" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                </span>
                <div>
                  <h2>{group.title}</h2>
                  <p>{displayCategoryName(currentCategory?.name)}</p>
                </div>
              </div>

              <div className="row category-products-grid">
                {group.products.map((product) => (
                  <div className="col-6 col-md-4 col-xl-2 mb-4" key={product.id}>
                    <button
                      type="button"
                      className="category-product-tile"
                      onClick={() => navigate(`/product/${product.id}`)}
                    >
                      <span className="category-product-image">
                        {product.image_url ? (
                          <img src={resolveBackendMediaUrl(product.image_url)} alt={product.name} />
                        ) : (
                          <span>{(product.name || "?").charAt(0)}</span>
                        )}
                      </span>
                      <span className="category-product-name">{product.name}</span>
                      <span className="category-product-price">
                        ${Number(product.selling_price ?? 0).toFixed(2)}
                      </span>
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}

export default CategoryProducts;
