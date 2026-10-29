import "./home-shop.css";
import "./admin-products-cleanup.css";
import AdminProductMoreMenu from "./components/AdminProductMoreMenu";
import AdminProductCell from "./components/AdminProductCell";
import ProductVariantSummary from "./components/admin/ProductVariantSummary";
import ProductForm from "./components/ProductForm";
﻿import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { useRef } from "react";
import axios from "axios";
import { resolveBackendMediaUrl } from "./utils/mediaUrl";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from 'react-toastify';
import langData, { getCategoryDisplayName } from "./lang";
import { confirmToast } from "./utils/notify";
import { playAddToCart, playError, playSuccess } from "./utils/sounds";
import { getAdminProductDisplayVariants } from "./utils/adminProductVariants";

const IMAGE_MAX_BYTES = 2 * 1024 * 1024;
const VIDEO_MAX_BYTES = 20 * 1024 * 1024;
const UPLOAD_MAX_BYTES = 35 * 1024 * 1024;
const ALLOWED_VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"];
const ALLOWED_VIDEO_EXTENSIONS = [".mp4", ".mov", ".webm"];
const carouselAnimationFrames = new WeakMap();
const getProductCode = (product = {}) => product.product_code || "";
const getSellingPrice = (product = {}) => Number(product.selling_price ?? 0);
const getProductCategoryId = (product = {}, categoryList = []) => {
  const directId = product.category_id ?? product.categoryId ?? product.category?.id;

  if (directId !== undefined && directId !== null && directId !== "") {
    return String(directId);
  }

  const categoryName = product.category?.name || product.category_name || "";
  const matchedCategory = categoryList.find(
    (category) => categoryName && category.name === categoryName
  );

  return matchedCategory ? String(matchedCategory.id) : "";
};
const cancelCarouselAnimation = (carousel) => {
  const currentAnimation = carouselAnimationFrames.get(carousel);

  if (currentAnimation) {
    window.cancelAnimationFrame(currentAnimation);
    carouselAnimationFrames.delete(carousel);
  }
};

const markShopTileMascotEdge = (event) => {
  if (event.pointerType && event.pointerType !== "mouse") return;
  const tile = event.currentTarget;
  const carousel = tile.closest(".shop-products-carousel");
  if (!carousel) return;

  const tileLeft = tile.getBoundingClientRect().left;
  const carouselLeft = carousel.getBoundingClientRect().left;
  tile.classList.toggle("shop-product-tile--mascot-left-edge", tileLeft <= carouselLeft + 64);
};

const clearShopTileMascotEdge = (event) => {
  event.currentTarget.classList.remove("shop-product-tile--mascot-left-edge");
};

const animateCarouselScroll = (carousel, targetLeft, duration = 3000, onComplete) => {
  const startLeft = carousel.scrollLeft;
  const maxScrollLeft = carousel.scrollWidth - carousel.clientWidth;
  const clampedTarget = Math.max(0, Math.min(targetLeft, maxScrollLeft));
  const distance = clampedTarget - startLeft;

  if (Math.abs(distance) < 1) return;

  cancelCarouselAnimation(carousel);

  const startTime = performance.now();
  const easeInOutCubic = (progress) => {
    return progress < 0.5
      ? 4 * progress * progress * progress
      : 1 - Math.pow(-2 * progress + 2, 3) / 2;
  };

  const step = (timestamp) => {
    const progress = Math.min((timestamp - startTime) / duration, 1);
    carousel.scrollLeft = startLeft + distance * easeInOutCubic(progress);

    if (progress < 1) {
      carouselAnimationFrames.set(carousel, window.requestAnimationFrame(step));
      return;
    }

    carousel.scrollLeft = clampedTarget;
    carouselAnimationFrames.delete(carousel);
    onComplete?.();
  };

  carouselAnimationFrames.set(carousel, window.requestAnimationFrame(step));
};

function ProductAdmin({ mode = "shop", lang, formPage = false }) {

  const t = langData[lang] || langData.EN;
  const displayCategoryName = (categoryName) =>
    getCategoryDisplayName(categoryName, t) || t.noCategory;
  const displayCategory = (category) =>
    category ? displayCategoryName(category.name) : t.noCategory;
  const navigate = useNavigate();
  const location = useLocation();
  const { id: routeProductId } = useParams();
  const initializedFormRoute = useRef(null);
  const shopCarouselRefs = useRef({});
  const heroDragRef = useRef({
    pointerId: null,
    startX: 0,
    startY: 0,
    dragging: false,
    suppressClick: false,
  });

  const user = JSON.parse(localStorage.getItem("user"));
  const isShopMode = mode === "shop";
  const isAdminMode = mode === "admin";
  const isWishlistCustomer = user?.role === "customer" && Boolean(localStorage.getItem("token"));
  const wishlistSessionKey = isWishlistCustomer ? `${user.id || "customer"}:${localStorage.getItem("token")}` : "";
  const showWishlistControl = isShopMode && (!user || user.role === "customer");
  const wishlistLabelsRef = useRef(t);
  wishlistLabelsRef.current = t;
  const openedEditFromQueryRef = useRef(null);
  const sharingIds = useRef(new Set());
  const [sharing, setSharing] = useState({});
  const [sendingShopLaunch, setSendingShopLaunch] = useState(false);
  const sendingShopLaunchRef = useRef(false);
  const [openProductMenu, setOpenProductMenu] = useState(null);
  const closeProductMenu = useCallback(() => setOpenProductMenu(null), []);
  const shareToTelegram = async (product) => {
    if (!isAdminMode || user?.role !== "admin" || !product.is_active || sharingIds.current.has(product.id)) return;
    sharingIds.current.add(product.id);
    setSharing(current => ({ ...current, [product.id]: true }));
    try {
      await axios.post(`/admin/products/${product.id}/share-telegram`);
      toast.success(t.productSharedTelegram);
    } catch (error) {
      const status = error.response?.status;
      toast.error(status === 401 || status === 403
        ? t.productShareTelegramUnauthorized
        : [404, 409, 422].includes(status)
          ? t.productShareTelegramUnavailable
          : t.productShareTelegramFailed);
    } finally {
      sharingIds.current.delete(product.id);
      setSharing(current => ({ ...current, [product.id]: false }));
    }
  };
  const telegramShareButton = (product) => isAdminMode && user?.role === "admin" && (
    <button type="button" className="btn btn-outline-primary btn-sm admin-product-share-action"
      disabled={!product.is_active || Boolean(sharing[product.id])}
      onClick={() => shareToTelegram(product)}>
      <i className="bi bi-telegram" aria-hidden="true" />
      {sharing[product.id] ? t.productSharingTelegram : t.productShareTelegram}
    </button>
  );
  const sendShopLaunchMessage = async () => {
    if (!isAdminMode || user?.role !== "admin" || sendingShopLaunchRef.current) return;
    sendingShopLaunchRef.current = true;
    try {
      const confirmed = await confirmToast(t.telegramShopLaunchConfirm, {
        title: t.telegramShopLaunchConfirmTitle,
        confirmText: t.telegramShopLaunchSend,
        cancelText: t.cancel,
      });
      if (!confirmed) return;

      setSendingShopLaunch(true);
      await axios.post("/admin/telegram/shop-launch-message");
      toast.success(t.telegramShopLaunchSent);
    } catch (error) {
      const status = error.response?.status;
      toast.error(status === 401 || status === 403
        ? t.productShareTelegramUnauthorized
        : t.telegramShopLaunchFailed);
    } finally {
      sendingShopLaunchRef.current = false;
      setSendingShopLaunch(false);
    }
  };


  const [products, setProducts] = useState([]);
  const [bestSellersProducts, setBestSellersProducts] = useState([]);
  const [wishlistProductIds, setWishlistProductIds] = useState(() => new Set());
  const [wishlistReady, setWishlistReady] = useState(false);
  const [wishlistBusyProductIds, setWishlistBusyProductIds] = useState(() => new Set());
  const wishlistRequestIds = useRef(new Set());
  const [expandedVariantProducts, setExpandedVariantProducts] = useState(() => new Set());
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [sortBy, setSortBy] = useState("newest");
  const [stockFilter, setStockFilter] = useState("all");
  const [visibilityFilter, setVisibilityFilter] = useState("all");
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroTurnDirection, setHeroTurnDirection] = useState("next");
  const [shopCarouselVisibleSlots, setShopCarouselVisibleSlots] = useState(() =>
    window.innerWidth < 768 ? 2 : window.innerWidth < 992 ? 3 : 6
  );
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [pageError, setPageError] = useState("");

  useEffect(() => {
    if (!isShopMode || !isWishlistCustomer) {
      setWishlistProductIds(new Set());
      setWishlistReady(true);
      return undefined;
    }

    let ignore = false;
    setWishlistProductIds(new Set());
    setWishlistReady(false);
    axios.get("/me/wishlist")
      .then((response) => {
        if (ignore) return;
        const savedProducts = Array.isArray(response.data) ? response.data : response.data?.data;
        setWishlistProductIds(new Set((Array.isArray(savedProducts) ? savedProducts : []).map((product) => String(product.id))));
      })
      .catch(() => {
        if (!ignore) toast.error(wishlistLabelsRef.current.wishlistLoadFailed);
      })
      .finally(() => {
        if (!ignore) setWishlistReady(true);
      });

    return () => { ignore = true; };
  }, [isShopMode, isWishlistCustomer, wishlistSessionKey]);

  const toggleWishlist = async (event, product) => {
    event.preventDefault();
    event.stopPropagation();

    if (user?.role !== "customer" || !localStorage.getItem("token")) {
      toast.info(t.wishlistSignInRequired);
      navigate("/login", { state: { redirectTo: `${location.pathname}${location.search}` } });
      return;
    }

    const productId = String(product.id);
    if (wishlistRequestIds.current.has(productId)) return;
    wishlistRequestIds.current.add(productId);
    const wasSaved = wishlistProductIds.has(productId);
    setWishlistProductIds((current) => {
      const next = new Set(current);
      if (wasSaved) next.delete(productId);
      else next.add(productId);
      return next;
    });
    setWishlistBusyProductIds((current) => new Set(current).add(productId));

    try {
      if (wasSaved) {
        await axios.delete(`/me/wishlist/${product.id}`);
        toast.success(t.removedFromWishlist);
      } else {
        await axios.post(`/me/wishlist/${product.id}`);
        toast.success(t.addedToWishlist);
      }
    } catch {
      setWishlistProductIds((current) => {
        const next = new Set(current);
        if (wasSaved) next.add(productId);
        else next.delete(productId);
        return next;
      });
      toast.error(t.wishlistUpdateFailed);
    } finally {
      wishlistRequestIds.current.delete(productId);
      setWishlistBusyProductIds((current) => {
        const next = new Set(current);
        next.delete(productId);
        return next;
      });
    }
  };

  const toggleVariantExpansion = (productId) => {
    setExpandedVariantProducts((current) => {
      const next = new Set(current);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const [form, setForm] = useState({
    category_id: "",
    name: "",
    description: "",
    overview: "",
    product_code: "",
    selling_price: "",
    original_price: "",
    purchase_cost: "",
    stock: "0",
    is_active: "1",
    main_image: null,
    detail_images: [null, null, null],
    video: null,
    gallery: [],
  });

  const [categoryForm, setCategoryForm] = useState({
    name: "",
    description: "",
    image: null,
    });

  const [editingCategoryId, setEditingCategoryId] = useState(null);

  const [editingId, setEditingId] = useState(null);

  useEffect(() => {
    if (!isShopMode) return;

    const params = new URLSearchParams(location.search);
    setSearch(params.get("search") || "");
  }, [isShopMode, location.search]);

  const getProducts = async () => {
    try {
      setLoadingProducts(true);
      setPageError("");
      const res = await axios.get("/products");
      const productData = Array.isArray(res.data) ? res.data : [];
      setProducts(
        productData.map((product) => ({
          ...product,
          category_id: getProductCategoryId(product),
        }))
      );
    } catch (error) {
      console.error(t.failedToLoadProductsLog, error);
      setPageError(t.failedToLoadProducts);
    } finally {
      setLoadingProducts(false);
    }
  };

  const toggleProduct = async (product) => {
        try {
            await axios.put(`/products/${product.id}/toggle-active`);

            toast.success(t.updatedVisibility);
            getProducts();
        } catch (error) {
            console.log(error.response?.data);
            toast.error(error.response?.data?.message || t.failed);
        }
    };

  const getCategories = async () => {
    try {
      setLoadingCategories(true);
      const res = await axios.get("/categories");
      const categoryData = Array.isArray(res.data) ? res.data : [];
      setCategories(categoryData);

      if (categoryData.length > 0) {
        setForm((prev) => ({
          ...prev,
          category_id: prev.category_id || String(categoryData[0].id),
        }));
      }
    } catch (error) {
      console.error(t.failedToLoadCategoriesLog, error);
    } finally {
      setLoadingCategories(false);
    }
  };

  useEffect(() => {
    getProducts();
    getCategories();
  }, []);

  useEffect(() => {
    if (!isShopMode) return undefined;

    let isCurrent = true;

    axios.get('/products/best-sellers')
      .then((res) => {
        if (isCurrent) {
          setBestSellersProducts(Array.isArray(res.data) ? res.data : []);
        }
      })
      .catch((error) => {
        console.error("Failed to load Best Sellers", error);
        if (isCurrent) setBestSellersProducts([]);
      });

    return () => {
      isCurrent = false;
    };
  }, [isShopMode]);

  const heroProducts = useMemo(() => {
    if (!isShopMode) return [];

    return products
      .filter((product) => product.is_active && product.image_url)
      .slice(0, 8);
  }, [isShopMode, products]);

  const newArrivalsProducts = useMemo(() => {
    if (!isShopMode) return [];

    return products
      .filter((product) => product.is_active)
      .sort((a, b) => {
        const aCreatedAt = Date.parse(a.created_at || "") || 0;
        const bCreatedAt = Date.parse(b.created_at || "") || 0;

        return bCreatedAt - aCreatedAt || Number(b.id || 0) - Number(a.id || 0);
      })
      .slice(0, 6);
  }, [isShopMode, products]);

  useEffect(() => {
    if (!isShopMode || heroProducts.length <= 1) return undefined;

    const timer = setInterval(() => {
      setHeroTurnDirection("next");
      setHeroIndex((current) => (current + 1) % heroProducts.length);
    }, 4500);

    return () => clearInterval(timer);
  }, [heroProducts.length, isShopMode]);

  const visibleHeroProducts = useMemo(() => {
    if (heroProducts.length === 0) return [];

    return [heroProducts[heroIndex % heroProducts.length]];
  }, [heroIndex, heroProducts]);

  const handleChange = (e) => {
    const { name, value, files, type } = e.target;
    const file = files && files[0] ? files[0] : null;

    if (type === "file" && name === "main_image") {
      if (file && file.size > IMAGE_MAX_BYTES) {
        toast.error(t.imageTooLarge || "Each image must be 2MB or smaller.");
        e.target.value = "";
        setForm((prev) => ({
          ...prev,
          main_image: null,
        }));
        return;
      }

      setForm((prev) => ({
        ...prev,
        main_image: file,
      }));
      return;
    }

    if (type === "file" && name.startsWith("detail_images_")) {
      const detailIndex = Number(name.replace("detail_images_", ""));

      if (file && file.size > IMAGE_MAX_BYTES) {
        toast.error(t.imageTooLarge || "Each image must be 2MB or smaller.");
        e.target.value = "";
        setForm((prev) => ({
          ...prev,
          detail_images: prev.detail_images.map((item, index) =>
            index === detailIndex ? null : item
          ),
        }));
        return;
      }

      setForm((prev) => ({
        ...prev,
        detail_images: prev.detail_images.map((item, index) =>
          index === detailIndex ? file : item
        ),
      }));
      return;
    }

    if (type === "file" && name === "video") {
      if (file) {
        const fileName = file.name.toLowerCase();
        const hasAllowedType = ALLOWED_VIDEO_TYPES.includes(file.type);
        const hasAllowedExtension = ALLOWED_VIDEO_EXTENSIONS.some((extension) =>
          fileName.endsWith(extension)
        );

        if (!hasAllowedType && !hasAllowedExtension) {
          toast.error(t.invalidVideoFile || "Please upload MP4, MOV, or WEBM video.");
          e.target.value = "";
          setForm((prev) => ({
            ...prev,
            video: null,
          }));
          return;
        }

        if (file.size > VIDEO_MAX_BYTES) {
          toast.error(t.videoTooLarge || "Video must be 20MB or smaller.");
          e.target.value = "";
          setForm((prev) => ({
            ...prev,
            video: null,
          }));
          return;
        }
      }

      setForm((prev) => ({
        ...prev,
        video: file,
      }));
      return;
    }

    if (type === "file" && name === "gallery") {
      const galleryFiles = files ? Array.from(files) : [];
      const hasLargeImage = galleryFiles.some((galleryFile) => galleryFile.size > IMAGE_MAX_BYTES);

      if (hasLargeImage) {
        toast.error(t.imageTooLarge || "Each image must be 2MB or smaller.");
        e.target.value = "";
        setForm((prev) => ({
          ...prev,
          gallery: [],
        }));
        return;
      }

      setForm((prev) => ({
        ...prev,
        gallery: galleryFiles,
      }));
      return;
    }

    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const selectedCategoryId = getProductCategoryId(
      {
        category_id: form.category_id,
        category: editingProduct?.category,
      },
      categories
    );

    if (!selectedCategoryId) {
      toast.error(t.pleaseSelectCategory);
      return;
    }

    if (!form.name || form.selling_price === "" || form.selling_price == null) {
      toast.error(t.pleaseFillRequiredFields);
      return;
    }

    if (!form.main_image && !editingId) {
      toast.error(t.mainImageRequired);
      return;
    }

    const preparedStock = editingId ? form.stock || "0" : "0";

    if (
      Number(form.selling_price) < 0 ||
      Number(preparedStock) < 0 ||
      (form.purchase_cost !== "" && Number(form.purchase_cost) < 0)
    ) {
      toast.error(t.priceStockCostCannotNegative);
      return;
    }

    if (
      form.original_price !== "" &&
      Number(form.original_price) < Number(form.selling_price)
    ) {
      toast.error(t.originalPriceMustBeGreater);
      return;
    }

    const uploadSize = [
      form.main_image,
      ...form.detail_images,
      form.video,
      ...form.gallery,
    ]
      .filter((fileItem) => fileItem instanceof File)
      .reduce((total, fileItem) => total + fileItem.size, 0);

    if (uploadSize > UPLOAD_MAX_BYTES) {
      toast.error(t.uploadTooLarge || "Uploaded files are too large.");
      return;
    }

    try {
      const formData = new FormData();
      formData.append("category_id", selectedCategoryId);
      formData.append("name", form.name);
      formData.append("description", form.description || "");
      formData.append("overview", form.overview || "");
      formData.append("product_code", form.product_code || "");
      formData.append("selling_price", form.selling_price);
      formData.append("original_price", form.original_price ?? "");
      formData.append("purchase_cost", form.purchase_cost ?? "");
      formData.append("stock", preparedStock);
      formData.append("is_active", String(form.is_active) === "0" ? "0" : "1");

      if (form.main_image instanceof File) {
        formData.append("main_image", form.main_image);
      }

      form.detail_images.forEach((detailImage, index) => {
        if (detailImage instanceof File) {
          formData.append(`detail_images[${index}]`, detailImage);
        }
      });

      if (form.video instanceof File) {
        formData.append("video", form.video);
      }

      if (form.gallery.length > 0) {
        form.gallery.forEach((file) => {
          if (file instanceof File) {
            formData.append("gallery[]", file);
          }
        });
      }

      if (editingId) {
        formData.append("_method", "PUT");
        await axios.post(`/products/${editingId}`, formData);

        playSuccess();
        toast.success(t.productUpdated);
      } else {
        await axios.post("/products", formData);

        playSuccess();
        toast.success(t.productAdded);
      }

      resetForm();
      getProducts();
      if (formPage) navigate("/admin/products");
    } catch (error) {
      const errorData = error.response?.data;
      const validationMessage = errorData?.errors
        ? Object.values(errorData.errors).flat().find(Boolean)
        : "";

      console.log(errorData);
      console.error(error);
      playError();
      toast.error(
        error.response?.status === 413
          ? t.uploadTooLarge || "Uploaded files are too large."
          : validationMessage || errorData?.message || t.somethingWentWrong
      );
    }
  };

  const handleDelete = async (id) => {
    const confirmed = await confirmToast(t.deleteProductConfirm, {
      confirmText: t.delete,
      cancelText: t.cancel,
    });

    if (!confirmed) return;

    try {
      await axios.delete(`/products/${id}`);
      playSuccess();
      toast.success(t.deleted);
      getProducts();
    } catch (error) {
      console.error(error);
      playError();
      toast.error(t.deleteFailed);
    }
  };

  const handleCategoryChange = (e) => {
    const { name, value, files, type } = e.target;

    if (type === "file" && name === "image") {
      setCategoryForm((prev) => ({
        ...prev,
        image: files && files[0] ? files[0] : null,
      }));
      return;
    }

    setCategoryForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleEdit = useCallback((product) => {
    if (!formPage) {
      navigate(`/admin/products/${product.id}/edit`);
      return;
    }
    const productCategoryId = getProductCategoryId(product, categories);

    setEditingId(product.id);
    setForm({
      category_id: productCategoryId,
      name: product.name || "",
      description: product.description || "",
      overview: product.overview || "",
      product_code: getProductCode(product),
      selling_price: product.selling_price ?? "",
      original_price: product.original_price ?? "",
      purchase_cost: product.purchase_cost ?? "",
      stock: product.stock || "",
      is_active: product.is_active ? "1" : "0",
      main_image: null,
      detail_images: [null, null, null],
      video: null,
      gallery: [],
    });

  }, [categories, formPage, navigate]);

  const resetForm = useCallback(() => {
    setEditingId(null);
    setForm({
      category_id: categories[0]?.id ? String(categories[0].id) : "",
      name: "",
      description: "",
      overview: "",
      product_code: "",
      selling_price: "",
      original_price: "",
      purchase_cost: "",
      stock: "0",
      is_active: "1",
      main_image: null,
      detail_images: [null, null, null],
      video: null,
      gallery: [],
    });
  }, [categories]);

  const resetCategoryForm = () => {
  setEditingCategoryId(null);
  setCategoryForm({
    name: "",
    description: "",
    image: null,
  });
};

const handleCategorySubmit = async (e) => {
  e.preventDefault();

  if (!categoryForm.name) {
    toast.error(t.categoryNameRequired);
    return;
  }

  try {
    const formData = new FormData();
    formData.append("name", categoryForm.name);
    formData.append("description", categoryForm.description || "");

    if (categoryForm.image instanceof File) {
      formData.append("image", categoryForm.image);
    }

    if (editingCategoryId) {
      formData.append("_method", "PUT");
      await axios.post(`/categories/${editingCategoryId}`, formData);
      playSuccess();
      toast.success(t.categoryUpdated);
    } else {
      await axios.post("/categories", formData);
      playSuccess();
      toast.success(t.categoryAdded);
    }

    resetCategoryForm();
    getCategories();
  } catch (error) {
    playError();
    toast.error(error.response?.data?.message || t.categoryError);
  }
};

const editCategory = (category) => {
  setEditingCategoryId(category.id);
  setCategoryForm({
    name: category.name || "",
    description: category.description || "",
    image: null,
  });
};

const deleteCategory = async (id) => {
  const confirmed = await confirmToast(t.deleteCategoryConfirm, {
    confirmText: t.delete,
    cancelText: t.cancel,
  });

  if (!confirmed) return;

  try {
    await axios.delete(`/categories/${id}`);
    playSuccess();
    toast.success(t.categoryDeleted);
    getCategories();
  } catch (error) {
    playError();
    toast.error(error.response?.data?.message || t.deleteCategoryFailed);
  }
};

  const addToCart = async (product) => {
    if (Number(product.stock) <= 0) {
        playError();
        toast.error(t.thisProductOutOfStock);
        return;
    }

    const token = localStorage.getItem("token");

    if (token) {
        try {
        await axios.post("/cart/add", {
            product_id: product.id,
            quantity: 1,
        });

        playAddToCart();
        toast.success(t.addedToCart);
        window.dispatchEvent(new Event("cartUpdated"));
        } catch (error) {
        playError();
        toast.error(error.response?.data?.message || t.errorAddingToCart);
        }

        return;
    }

    const savedCart = localStorage.getItem("cart");
    const cart = savedCart ? JSON.parse(savedCart) : [];

    const existingItem = cart.find((item) => item.id === product.id);
    let updatedCart = [];

    if (existingItem) {
        if (existingItem.quantity >= Number(product.stock)) {
        playError();
        toast.error(t.cannotAddMoreThanStock);
        return;
        }

        updatedCart = cart.map((item) =>
        item.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
    } else {
        updatedCart = [...cart, { ...product, quantity: 1 }];
    }

    localStorage.setItem("cart", JSON.stringify(updatedCart));
    window.dispatchEvent(new Event("cartUpdated"));
    playAddToCart();
    toast.success(t.addedToCart);
    };

  const filteredProducts = useMemo(() => {
    let result = [...products];

    if (isShopMode) {
        result = result.filter((p) => p.is_active);
    }

    const query = search.trim().toLowerCase();

    if (query) {
      result = result.filter((p) => {
        const searchableText = isAdminMode
          ? [
              p.name,
              getProductCode(p),
              p.category?.name,
              displayCategory(p.category),
            ]
              .filter(Boolean)
              .join(" ")
              .toLowerCase()
          : (p.name || "").toLowerCase();

        return searchableText.includes(query);
      });
    }

    if (selectedCategory !== "all") {
      result = result.filter(
        (p) => String(p.category_id) === String(selectedCategory)
      );
    }

    if (isAdminMode && visibilityFilter === "active") {
      result = result.filter((p) => Boolean(p.is_active));
    } else if (isAdminMode && visibilityFilter === "hidden") {
      result = result.filter((p) => !p.is_active);
    }

    if (stockFilter === "low") {
      result = result.filter(
        (p) => Number(p.stock || 0) > 0 && Number(p.stock || 0) <= 5
      );
    } else if (stockFilter === "out") {
      result = result.filter((p) => Number(p.stock || 0) <= 0);
    } else if (stockFilter === "in") {
      result = result.filter((p) => Number(p.stock || 0) > 5);
    } else if (stockFilter === "attention") {
      result = result.filter((p) => Number(p.stock || 0) <= 5);
    }

    if (stockFilter === "attention") {
      result.sort((a, b) => {
        const aStock = Number(a.stock || 0);
        const bStock = Number(b.stock || 0);
        const aGroup = aStock > 0 ? 0 : 1;
        const bGroup = bStock > 0 ? 0 : 1;

        if (aGroup !== bGroup) return aGroup - bGroup;
        if (aGroup === 0) return aStock - bStock;
        return (a.name || "").localeCompare(b.name || "");
      });
    } else if (sortBy === "name-asc") {
      result.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    } else if (sortBy === "price-low") {
      result.sort((a, b) => getSellingPrice(a) - getSellingPrice(b));
    } else if (sortBy === "price-high") {
      result.sort((a, b) => getSellingPrice(b) - getSellingPrice(a));
    } else if (sortBy === "stock-low") {
      result.sort((a, b) => Number(a.stock || 0) - Number(b.stock || 0));
    } else if (sortBy === "stock-high") {
      result.sort((a, b) => Number(b.stock || 0) - Number(a.stock || 0));
    } else {
      result.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
    }

    return result;
  }, [products, search, selectedCategory, sortBy, stockFilter, visibilityFilter, isAdminMode, isShopMode, t]);

  const groupedProducts = useMemo(() => {
    if (isShopMode) {
      return categories
        .map((category) => {
          const categoryProducts = filteredProducts.filter(
            (product) => String(product.category_id) === String(category.id)
          );

          return {
            key: `category-${category.id}`,
            categoryId: category.id,
            title: displayCategory(category),
            products: categoryProducts,
          };
        })
        .filter((group) => group.products.length > 0);
    }

    return filteredProducts.reduce((groups, product) => {
      const title = displayCategory(product.category);
      const key = `category-${product.category_id || title.toLowerCase()}`;
      const existingGroup = groups.find((group) => group.key === key);

      if (existingGroup) {
        existingGroup.products.push(product);
        return groups;
      }

      return [...groups, {
        key,
        categoryId: product.category_id,
        title,
        products: [product],
      }];
    }, []);
  }, [categories, filteredProducts, isShopMode, t]);

  useEffect(() => {
    const updateViewportMode = () => {
      const width = window.innerWidth;
      setShopCarouselVisibleSlots(width < 768 ? 2 : width < 992 ? 3 : 6);
    };

    window.addEventListener("resize", updateViewportMode);
    return () => window.removeEventListener("resize", updateViewportMode);
  }, []);

  useEffect(() => {
    if (!isShopMode || groupedProducts.length === 0) return undefined;

    groupedProducts.forEach((group) => {
      const carousel = shopCarouselRefs.current[group.key];
      if (carousel) carousel.scrollLeft = 0;
    });

    return undefined;
  }, [groupedProducts, isShopMode]);

  const totalProducts = products.length;
  const totalStock = products.reduce((sum, p) => sum + Number(p.stock || 0), 0);
  const lowStockCount = products.filter(
    (p) => Number(p.stock || 0) > 0 && Number(p.stock || 0) <= 5
  ).length;
  const outOfStockCount = products.filter(
    (p) => Number(p.stock || 0) <= 0
  ).length;
  const activeProductsCount = products.filter((p) => p.is_active).length;
  const hiddenProductsCount = totalProducts - activeProductsCount;
  const editingProduct = useMemo(
    () =>
      isAdminMode && editingId
        ? products.find((product) => String(product.id) === String(editingId))
        : null,
    [editingId, isAdminMode, products]
  );
  const editingProductVariants = useMemo(
    () =>
      [...(editingProduct?.variants || [])].sort(
        (a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0)
      ),
    [editingProduct]
  );
  const editingProductStock = Number(editingProduct?.stock || 0);
  const existingProductMedia = useMemo(() => {
    if (!editingProduct) {
      return {
        mainImage: null,
        detailImages: [],
        galleryImages: [],
        video: null,
      };
    }

    return {
      mainImage: editingProduct.image_url
        ? { label: t.currentMainImage, url: editingProduct.image_url }
        : null,
      detailImages: [
        ["detail_image_1_url", t.currentDetailImage1],
        ["detail_image_2_url", t.currentDetailImage2],
        ["detail_image_3_url", t.currentDetailImage3],
      ]
        .map(([field, label]) =>
          editingProduct[field] ? { label, url: editingProduct[field] } : null
        )
        .filter(Boolean),
      galleryImages: Array.isArray(editingProduct.gallery)
        ? editingProduct.gallery
            .filter((image) => image?.image_url)
            .map((image, index) => ({
              label: `${t.currentGalleryImage} ${index + 1}`,
              url: image.image_url,
            }))
        : [],
      video: editingProduct.video_url
        ? { label: t.currentProductVideo, url: editingProduct.video_url }
        : null,
    };
  }, [editingProduct, t.currentDetailImage1, t.currentDetailImage2, t.currentDetailImage3, t.currentGalleryImage, t.currentMainImage, t.currentProductVideo]);
  const hasExistingProductMedia = Boolean(
    existingProductMedia.mainImage ||
      existingProductMedia.detailImages.length > 0 ||
      existingProductMedia.galleryImages.length > 0 ||
      existingProductMedia.video
  );
  const getStockStatus = (product) => {
    const stock = Number(product.stock || 0);

    if (stock <= 0) {
      return {
        label: t.outOfStock,
        className: "admin-stock-badge is-out",
        icon: "bi-x-circle",
      };
    }

    if (stock <= 5) {
      return {
        label: t.lowStock,
        className: "admin-stock-badge is-low",
        icon: "bi-exclamation-triangle",
      };
    }

    return {
      label: t.inStock,
      className: "admin-stock-badge is-in",
      icon: "bi-check-circle",
    };
  };
  const selectedProductCategory = categories.find(
    (category) => String(category.id) === String(form.category_id)
  );
  const usesBlueBoyFashionForm = /men'?s?\s+shoes?|men'?s?\s+shoe|men'?s?\s+footwear|men'?s?\s+accessor(?:y|ies)|men accessor(?:y|ies)|men'?s?\s+cloth(?:e|es|ing)|men cloth(?:e|es|ing)|men'?s?\s+shirt|men shirt/i.test(
    selectedProductCategory?.name || ""
  );

  const applyStockFilter = (filter) => {
    setStockFilter((current) => (current === filter ? "all" : filter));
  };

  const openProductForm = () => {
    navigate("/admin/products/new");
  };

  const clearProductFilters = () => {
    setSearch("");
    setSelectedCategory("all");
    setStockFilter("all");
    setVisibilityFilter("all");
    setSortBy("newest");
  };

  const hasProductFilters =
    search.trim() !== "" ||
    selectedCategory !== "all" ||
    stockFilter !== "all" ||
    visibilityFilter !== "all" ||
    sortBy !== "newest";

  const formatShowingProducts = (count) =>
    t.adminProductsResultCount
      .replace("{count}", count)
      .replace("{plural}", count !== 1 ? t.pluralSuffix : "");

  const changeHeroSlide = (direction) => {
    if (heroProducts.length <= 1) return;

    setHeroTurnDirection(direction > 0 ? "next" : "prev");
    setHeroIndex((current) => {
      return (current + direction + heroProducts.length) % heroProducts.length;
    });
  };

  useEffect(() => {
    if (!isAdminMode || loadingProducts || products.length === 0) return;

    const params = new URLSearchParams(location.search);
    const editProductId = params.get("edit");

    if (!editProductId || openedEditFromQueryRef.current === editProductId) return;

    const productToEdit = products.find(
      (product) => String(product.id) === String(editProductId)
    );

    if (!productToEdit) return;

    openedEditFromQueryRef.current = editProductId;
    navigate(`/admin/products/${productToEdit.id}/edit`, { replace: true });
  }, [isAdminMode, loadingProducts, location.search, navigate, products]);

  useEffect(() => {
    if (!formPage || loadingProducts || loadingCategories) return;
    const routeKey = routeProductId || "new";
    if (initializedFormRoute.current === routeKey) return;
    if (routeProductId) {
      const product = products.find(item => String(item.id) === routeProductId);
      if (!product) return;
      handleEdit(product);
    } else {
      resetForm();
    }
    initializedFormRoute.current = routeKey;
  }, [formPage, routeProductId, loadingProducts, loadingCategories, products, handleEdit, resetForm]);

  const jumpHeroSlide = (index) => {
    if (index === heroIndex) return;

    const forwardDistance =
      (index - heroIndex + heroProducts.length) % heroProducts.length;
    const backwardDistance =
      (heroIndex - index + heroProducts.length) % heroProducts.length;

    setHeroTurnDirection(forwardDistance <= backwardDistance ? "next" : "prev");
    setHeroIndex(index);
  };

  const handleHeroPointerDown = (event) => {
    if (heroProducts.length <= 1) return;

    heroDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dragging: true,
      suppressClick: false,
    };

    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handleHeroPointerUp = (event) => {
    const drag = heroDragRef.current;
    if (!drag.dragging || drag.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    const isHorizontalSwipe =
      Math.abs(deltaX) > 48 && Math.abs(deltaX) > Math.abs(deltaY) * 1.25;

    heroDragRef.current.dragging = false;
    event.currentTarget.releasePointerCapture?.(event.pointerId);

    if (!isHorizontalSwipe) return;

    heroDragRef.current.suppressClick = true;
    changeHeroSlide(deltaX < 0 ? 1 : -1);

    window.setTimeout(() => {
      heroDragRef.current.suppressClick = false;
    }, 350);
  };

  const handleHeroPointerCancel = (event) => {
    if (heroDragRef.current.pointerId === event.pointerId) {
      heroDragRef.current.dragging = false;
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    }
  };

  const scrollShopCarousel = (key, direction) => {
    const carousel = shopCarouselRefs.current[key];
    if (!carousel) return;

    cancelCarouselAnimation(carousel);
    carousel.scrollBy({
      left: direction * Math.max(carousel.clientWidth * 0.85, 280),
      behavior: "smooth",
    });
  };

  if (formPage) {
    const missingProduct = routeProductId && !products.some(product => String(product.id) === routeProductId);
    if (loadingProducts || loadingCategories || missingProduct || (routeProductId && String(editingId) !== routeProductId)) {
      return <div className="admin-products-page"><section className="admin-panel">
        <button type="button" className="btn btn-outline-secondary mb-3" onClick={() => navigate("/admin/products")}>{t.back}</button>
        <p role="status">{loadingProducts || loadingCategories ? t.loadingProducts : pageError || t.noProductsFound}</p>
      </section></div>;
    }
    return <ProductForm
      t={t}
      editingId={editingId}
      form={form}
      handleSubmit={handleSubmit}
      handleChange={handleChange}
      usesBlueBoyFashionForm={usesBlueBoyFashionForm}
      loadingCategories={loadingCategories}
      categories={categories}
      displayCategory={displayCategory}
      editingProductStock={editingProductStock}
      editingProductVariants={editingProductVariants}
      existingProductMedia={existingProductMedia}
      hasExistingProductMedia={hasExistingProductMedia}
      onCancel={() => { resetForm(); navigate("/admin/products"); }}
    />;
  }

  const productMoreMenu = (product, surface) => {
    const key = `${surface}-${product.id}`;
    return <AdminProductMoreMenu label={t.productActionsMore} open={openProductMenu === key}
      onToggle={() => setOpenProductMenu(current => current === key ? null : key)} onClose={closeProductMenu}>
      <Link to={`/product/${product.id}`} role="menuitem" tabIndex={-1}>
        <i className="bi bi-eye" aria-hidden="true" />{t.productPreview}
      </Link>
      {telegramShareButton(product)}
      <button type="button" onClick={() => toggleProduct(product)}>
        <i className={`bi ${product.is_active ? "bi-eye-slash" : "bi-eye"}`} aria-hidden="true" />
        {product.is_active ? t.productHideFromShop : t.productShowInShop}
      </button>
      <hr role="separator" />
      <button type="button" className="admin-product-delete-action" onClick={() => handleDelete(product.id)}>
        <i className="bi bi-trash" aria-hidden="true" />{t.delete}
      </button>
    </AdminProductMoreMenu>;
  };

  const renderShopProductTile = (product, index) => (
    <article
      key={product.id ?? `${product.name}-${index}`}
      className="shop-product-tile"
      onPointerEnter={markShopTileMascotEdge}
      onPointerLeave={clearShopTileMascotEdge}
    >
      <Link className="shop-product-tile-link" to={`/product/${product.id}`}>
        <span className="shop-product-image-wrap">
          {product.image_url ? (
            <img src={resolveBackendMediaUrl(product.image_url)} alt={product.name} />
          ) : (
            <span className="shop-product-placeholder">
              {(product.name || "?").charAt(0)}
            </span>
          )}
        </span>
        <span className="shop-product-name">{product.name}</span>
        <span className="shop-product-price">
          ${getSellingPrice(product).toFixed(2)}
          {Number(product.original_price || 0) > getSellingPrice(product) && (
            <del>${Number(product.original_price).toFixed(2)}</del>
          )}
        </span>
        <span className="shop-product-view-details">{t.viewDetails}</span>
      </Link>
      {showWishlistControl && (
        <button
          type="button"
          className="shop-product-wishlist"
          aria-label={wishlistProductIds.has(String(product.id)) ? t.removeFromWishlist : t.addToWishlist}
          aria-pressed={wishlistProductIds.has(String(product.id))}
          disabled={(isWishlistCustomer && !wishlistReady) || wishlistBusyProductIds.has(String(product.id))}
          onClick={(event) => toggleWishlist(event, product)}
        >
          <i className={`bi ${wishlistProductIds.has(String(product.id)) ? "bi-heart-fill" : "bi-heart"}`} aria-hidden="true" />
        </button>
      )}
      <img
        className="home-product-mascot"
        src="/images/bbs-product-hover-mascot.png"
        alt=""
        aria-hidden="true"
        draggable="false"
      />
      {Number(product.original_price || 0) > getSellingPrice(product) && (
        <span className="home-product-discount">
          -{Math.round(((Number(product.original_price) - getSellingPrice(product)) / Number(product.original_price)) * 100)}%
        </span>
      )}
    </article>
  );

  return (
    <div className={isShopMode ? "shop-page-shell home-shop-compact mt-4 mb-5" : isAdminMode ? "admin-products-page products-cleanup" : "admin-products-page"}>
      {isAdminMode && (
        <>
          <section className="admin-products-header admin-catalog-header">
            <div className="admin-categories-title">
              <span className="admin-categories-title-icon">
                <i className="bi bi-box-seam" aria-hidden="true" />
              </span>
              <h1>{t.productsLabel || t.adminProducts}</h1>
            </div>
            <div className="admin-products-header-actions">
              {user?.role === "admin" && (
                <button type="button" className="btn btn-outline-primary" onClick={sendShopLaunchMessage} disabled={sendingShopLaunch}>
                  <i className="bi bi-telegram me-2" aria-hidden="true" />
                  {sendingShopLaunch ? t.telegramShopLaunchSending : t.telegramShopLaunchAction}
                </button>
              )}
              <button type="button" className="btn btn-primary" onClick={openProductForm}>
                <i className="bi bi-plus-lg me-2" aria-hidden="true" />{t.addProduct}
              </button>
              <button type="button" className="btn btn-outline-secondary" onClick={() => navigate("/admin/products/restore")}>
                <i className="bi bi-recycle me-2" aria-hidden="true" />{t.restoreProducts}
              </button>
            </div>
          </section>
          {user?.role === "admin" && (
            <section className="admin-products-summary">
              <button type="button" className="admin-stat-card admin-compact-metric card shadow-sm" aria-pressed={stockFilter === "all"} onClick={() => setStockFilter("all")}>
                <i className="bi bi-box-seam" aria-hidden="true" />
                <span className="text-muted small">{t.totalProducts}</span>
                <span className="admin-products-metric-value">{totalProducts}</span>
              </button>
              <div className="admin-stat-card admin-compact-metric card shadow-sm">
                <i className="bi bi-boxes" aria-hidden="true" />
                <span className="text-muted small">{t.totalStock}</span>
                <span className="admin-products-metric-value">{totalStock}</span>
              </div>
              <button type="button" className="admin-stat-card admin-compact-metric card shadow-sm" aria-pressed={stockFilter === "low"} onClick={() => applyStockFilter("low")}>
                <i className="bi bi-exclamation-triangle" aria-hidden="true" />
                <span className="text-muted small">{t.lowStock}</span>
                <span className="admin-products-metric-value">{lowStockCount}</span>
              </button>
              <button type="button" className="admin-stat-card admin-compact-metric card shadow-sm" aria-pressed={stockFilter === "out"} onClick={() => applyStockFilter("out")}>
                <i className="bi bi-x-circle" aria-hidden="true" />
                <span className="text-muted small">{t.outOfStock}</span>
                <span className="admin-products-metric-value">{outOfStockCount}</span>
              </button>
            </section>
          )}
        </>
      )}
      {isShopMode && visibleHeroProducts.length > 0 && (
        <section
          className="home-slideshow mb-4"
          aria-label={t.homeSlideshow}
        >
          <div className={`home-slideshow-grid turns-${heroTurnDirection}`}>
            {visibleHeroProducts.map((product, index) => {
              const price = getSellingPrice(product);
              const originalPrice = Number(product.original_price || 0);
              const discount =
                originalPrice > price
                  ? Math.round(((originalPrice - price) / originalPrice) * 100)
                  : 0;

              return (
                <button
                  type="button"
                  key={`${product.id}-${index}`}
                  className={`home-slide-panel ${
                    index === 0 ? "is-featured" : "is-supporting"
                  }`}
                  onPointerDown={handleHeroPointerDown}
                  onPointerUp={handleHeroPointerUp}
                  onPointerCancel={handleHeroPointerCancel}
                  onClick={(event) => {
                    if (heroDragRef.current.suppressClick) {
                      event.preventDefault();
                      event.stopPropagation();
                      return;
                    }

                    navigate(`/product/${product.id}`);
                  }}
                >
                  <div className="home-slide-copy">
                    <span className="home-slide-eyebrow">
                      {displayCategory(product.category) || t.shop}
                    </span>
                    <h2>{product.name}</h2>
                    <p>{product.description || t.browseProducts}</p>
                    <strong className="home-slide-price">${price.toFixed(2)}</strong>
                    <span className="home-slide-action">{t.shopNow}</span>
                  </div>

                  {discount > 0 && (
                    <span className="home-slide-discount">
                      {discount}% {t.off}
                    </span>
                  )}

                  <img
                    src={resolveBackendMediaUrl(product.image_url)}
                    alt={product.name}
                    loading="eager"
                    decoding="async"
                    fetchPriority="high"
                    draggable="false"
                  />
                </button>
              );
            })}
          </div>

          {heroProducts.length > 1 && (
            <div className="home-slideshow-dots">
              {heroProducts.map((product, index) => (
                <button
                  type="button"
                  key={product.id}
                  className={heroIndex === index ? "active" : ""}
                  onClick={() => jumpHeroSlide(index)}
                  aria-label={`${t.page} ${index + 1}`}
                />
              ))}
            </div>
          )}
        </section>
      )}

      <div className={isShopMode ? "home-content-stack" : undefined}>
      {isShopMode && categories.length > 0 && (
        <section className="shop-category-strip mb-4" aria-label={t.categories || t.category}>
          <div className="shop-category-strip-heading">
            <h2>{t.categories || t.category}</h2>
            <button
              type="button"
              className="shop-view-more"
              onClick={() => setSelectedCategory("all")}
            >
              {t.viewMore || t.viewAll}
              <span aria-hidden="true">›</span>
            </button>
          </div>

          <div className="shop-category-row">
            {categories.slice(0, 8).map((category) => {
              const fallbackProduct = products.find(
                (product) => Number(product.category_id) === Number(category.id)
              );
              const imageUrl = resolveBackendMediaUrl(category.image_url || fallbackProduct?.image_url);
              const isActive = String(selectedCategory) === String(category.id);

              return (
                <button
                  type="button"
                  key={category.id}
                  className={`shop-category-item ${isActive ? "active" : ""}`}
                  onClick={() => navigate(`/category/${category.id}`)}
                >
                  <span className="shop-category-image">
                    {imageUrl ? (
                      <img src={imageUrl} alt={displayCategory(category)} />
                    ) : (
                      <span>{(displayCategory(category) || "?").charAt(0)}</span>
                    )}
                  </span>
                  <span className="shop-category-name">{displayCategory(category)}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {isShopMode && !loadingProducts && newArrivalsProducts.length > 0 && (
        <section
          id="shop-section-new-arrivals"
          className="product-category-section shop-product-section"
          aria-labelledby="shop-new-arrivals-heading"
        >
          <div className="product-category-heading">
            <h2 id="shop-new-arrivals-heading" className="shop-section-title">
              {t.newArrivals}
            </h2>
          </div>
          <div className="shop-carousel-wrap">
            {newArrivalsProducts.length > shopCarouselVisibleSlots && (
              <button
                type="button"
                className="shop-carousel-arrow shop-carousel-arrow-left"
                onClick={() => scrollShopCarousel("new-arrivals", -1)}
                aria-label={t.previous}
              >
                <i className="bi bi-chevron-left" aria-hidden="true"></i>
              </button>
            )}
            <div
              className="shop-products-carousel"
              ref={(element) => {
                shopCarouselRefs.current["new-arrivals"] = element;
              }}
              data-loop-count="0"
              onPointerDown={(event) => cancelCarouselAnimation(event.currentTarget)}
              onTouchStart={(event) => cancelCarouselAnimation(event.currentTarget)}
              onWheel={(event) => cancelCarouselAnimation(event.currentTarget)}
            >
              <div className="shop-carousel-track">
                {newArrivalsProducts.map(renderShopProductTile)}
              </div>
            </div>
            {newArrivalsProducts.length > shopCarouselVisibleSlots && (
              <button
                type="button"
                className="shop-carousel-arrow shop-carousel-arrow-right"
                onClick={() => scrollShopCarousel("new-arrivals", 1)}
                aria-label={t.next}
              >
                <i className="bi bi-chevron-right" aria-hidden="true"></i>
              </button>
            )}
          </div>
        </section>
      )}

      {isShopMode && !loadingProducts && bestSellersProducts.length > 0 && (
        <section
          id="shop-section-best-sellers"
          className="product-category-section shop-product-section"
          aria-labelledby="shop-best-sellers-heading"
        >
          <div className="product-category-heading">
            <h2 id="shop-best-sellers-heading" className="shop-section-title">
              {t.bestSellers}
            </h2>
          </div>
          <div className="shop-carousel-wrap">
            {bestSellersProducts.length > shopCarouselVisibleSlots && (
              <button
                type="button"
                className="shop-carousel-arrow shop-carousel-arrow-left"
                onClick={() => scrollShopCarousel("best-sellers", -1)}
                aria-label={t.previous}
              >
                <i className="bi bi-chevron-left" aria-hidden="true"></i>
              </button>
            )}
            <div
              className="shop-products-carousel"
              ref={(element) => {
                shopCarouselRefs.current["best-sellers"] = element;
              }}
              data-loop-count="0"
              onPointerDown={(event) => cancelCarouselAnimation(event.currentTarget)}
              onTouchStart={(event) => cancelCarouselAnimation(event.currentTarget)}
              onWheel={(event) => cancelCarouselAnimation(event.currentTarget)}
            >
              <div className="shop-carousel-track">
                {bestSellersProducts.map(renderShopProductTile)}
              </div>
            </div>
            {bestSellersProducts.length > shopCarouselVisibleSlots && (
              <button
                type="button"
                className="shop-carousel-arrow shop-carousel-arrow-right"
                onClick={() => scrollShopCarousel("best-sellers", 1)}
                aria-label={t.next}
              >
                <i className="bi bi-chevron-right" aria-hidden="true"></i>
              </button>
            )}
          </div>
        </section>
      )}

      {pageError && (
        <div className="alert alert-danger text-center">{pageError}</div>
      )}
      {isAdminMode && (
      <section className="admin-panel admin-products-toolbar inventory-filter-panel">
        <div className="admin-panel-header">
          <div>
            <h2>{t.adminProductsSearchFilters}</h2>
          </div>
        </div>

        <div className="row g-3 align-items-end inventory-filter-grid admin-products-filter-grid">
          <div className="col-12 col-xl-2 col-lg-6">
            <label className="form-label" htmlFor="products-search">{t.searchProduct}</label>
            <div className="input-group inventory-search-control">
              <span className="input-group-text">
                <i className="bi bi-search" aria-hidden="true"></i>
              </span>
              <input
                id="products-search"
                className="form-control"
                type="search"
                placeholder={t.adminProductSearchPlaceholder}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="col-6 col-xl-2 col-lg-3 col-md-6">
            <label className="form-label" htmlFor="products-category">{t.filterCategory}</label>
            <select
              id="products-category"
              className="form-select"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              disabled={loadingCategories}
            >
              <option value="all">{t.allCategories}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {displayCategory(c)}
                </option>
              ))}
            </select>
          </div>

          <div className="col-6 col-xl-2 col-lg-3 col-md-6">
            <label className="form-label" htmlFor="products-stock">{t.stockStatus}</label>
            <select
              id="products-stock"
              className="form-select"
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value)}
            >
              <option value="all">{t.all}</option>
              <option value="in">{t.inStock}</option>
              <option value="low">{t.lowStock}</option>
              <option value="out">{t.outOfStock}</option>
              <option value="attention">{t.lowAndOutStock}</option>
            </select>
          </div>

          <div className="col-6 col-xl-2 col-lg-3 col-md-6">
            <label className="form-label" htmlFor="products-visibility">{t.filterVisibility}</label>
            <select
              id="products-visibility"
              className="form-select"
              value={visibilityFilter}
              onChange={(e) => setVisibilityFilter(e.target.value)}
            >
              <option value="all">{t.all}</option>
              <option value="active">{t.visibleActive}</option>
              <option value="hidden">{t.hiddenInactive}</option>
            </select>
          </div>

          <div className="col-6 col-xl-2 col-lg-3 col-md-6">
            <label className="form-label" htmlFor="products-sort">{t.sortProducts}</label>
            <select
              id="products-sort"
              className="form-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="newest">{t.newest}</option>
              <option value="name-asc">{t.nameAZ}</option>
              <option value="price-low">{t.priceLowToHigh}</option>
              <option value="price-high">{t.priceHighToLow}</option>
              <option value="stock-low">{t.stockLowToHigh}</option>
              <option value="stock-high">{t.stockHighToLow}</option>
            </select>
          </div>

          <div className="col-12 col-xl-2 col-lg-4 col-md-6">
            <div className="admin-filter-end">
              <button
                type="button"
                className="btn btn-outline-secondary w-100 inventory-clear-filter-btn"
                onClick={clearProductFilters}
                disabled={!hasProductFilters}
              >
                <i className="bi bi-x-lg me-1" aria-hidden="true"></i>
                {t.clearFilters}
              </button>
            </div>
          </div>
        </div>
        <p className="inventory-result-count admin-filter-result-count" role="status">
          {formatShowingProducts(filteredProducts.length)}
        </p>
      </section>
      )}

      {isAdminMode ? (
        <section className="admin-panel inventory-table-panel admin-product-table-panel">
          <div className="inventory-table-heading">
            <h2>{t.productsLabel || t.adminProducts}</h2>
          </div>
          {loadingProducts ? (
            <div className="inventory-state">{t.loadingProducts}</div>
          ) : filteredProducts.length === 0 ? (
            <div className="inventory-state">{t.noProductsFound}</div>
          ) : (
          <div className="table-responsive admin-products-table-scroll" role="region" aria-label={t.productsLabel || t.adminProducts} tabIndex={0}>
            <table className="table inventory-table align-middle mb-0">
              <thead>
                <tr>
                  <th scope="col">{t.product}</th>
                  <th scope="col">{t.productCodeSku}</th>
                  <th scope="col">{t.category}</th>
                  <th scope="col">{t.price}</th>
                  <th scope="col">{t.stock}</th>
                  <th scope="col">{t.status}</th>
                  <th scope="col" className="text-end">{t.actions}</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((p) => {
                  const variants = getAdminProductDisplayVariants(p);
                  const variantCount = variants.length;
                  const productId = String(p.id);
                  const variantsId = `admin-product-variants-${productId}`;
                  const variantsExpanded = expandedVariantProducts.has(productId);
                  const stockStatus = getStockStatus(p);
                  const price = getSellingPrice(p);
                  const originalPrice = Number(p.original_price || 0);
                  const discount =
                    originalPrice > price
                      ? Math.round(((originalPrice - price) / originalPrice) * 100)
                      : 0;

                  return (
                    <Fragment key={p.id}>
                    <tr
                      className={
                        Number(p.stock || 0) <= 0
                          ? "inventory-row-out"
                          : Number(p.stock || 0) <= 5
                            ? "inventory-row-low"
                            : ""
                      }
                    >
                      <td>
                        <AdminProductCell
                          product={p}
                          t={t}
                          variants={variants}
                          variantsExpanded={variantsExpanded}
                          variantsControls={variantsId}
                          onToggleVariants={() => toggleVariantExpansion(productId)}
                        />
                      </td>
                      <td className="text-muted">{getProductCode(p) || t.notAvailable}</td>
                      <td>{displayCategory(p.category)}</td>
                      <td>
                        <div className="admin-product-table-price">
                          <strong>${price.toFixed(2)}</strong>
                          {originalPrice > price && (
                            <span>
                              {discount}
                              {t.percentOff}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <strong className="inventory-stock-number">
                          {Number(p.stock || 0)}
                        </strong>
                        <small className="inventory-stock-breakdown">{t.inventoryStockUnits}</small>
                      </td>
                      <td>
                        <span className={stockStatus.className}>
                          <i className={`bi ${stockStatus.icon}`} aria-hidden="true"></i>
                          {stockStatus.label}
                        </span>
                      </td>
                      <td>
                        <div className="admin-product-table-actions">
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => handleEdit(p)}>
                            <i className="bi bi-pencil-square me-1" aria-hidden="true" />{t.edit}
                          </button>
                          {user?.role === "admin" && (
                            <Link to={`/admin/products/${p.id}/variants`} className="btn btn-outline-secondary btn-sm"
                              aria-label={`${t.manageVariants}: ${p.name} (${variantCount})`}>
                              <i className="bi bi-boxes me-1" aria-hidden="true" />{t.variantCount} ({variantCount})
                            </Link>
                          )}
                          {productMoreMenu(p, "desktop")}
                        </div>
                      </td>
                    </tr>
                    {variantCount > 0 && (
                      <tr className="product-variant-expanded-row" hidden={!variantsExpanded}>
                        <td colSpan={7}>
                          <div className="product-variant-expanded-panel">
                            <ProductVariantSummary variants={variants} t={t} id={variantsId} />
                          </div>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          )}
        </section>
      ) : loadingProducts ? (
        <div className="text-center py-5">{t.loadingProducts}</div>
      ) : filteredProducts.length === 0 ? (
        <div className="alert alert-secondary text-center">{t.noProductsFound}</div>
      ) : (
        <div className="product-section-stack">
          {groupedProducts.map((group) => {
            const visibleGroupProducts = Array.from(
              new Map(
                group.products.map((product) => [
                  String(product.id ?? `${product.name}-${product.image_url}`),
                  product,
                ])
              ).values()
            );
            const visibleCarouselSlots = shopCarouselVisibleSlots;
            const showCarouselArrows =
              isShopMode && visibleGroupProducts.length > visibleCarouselSlots;
            const carouselProducts = visibleGroupProducts;

            return (
            <section
              key={group.key}
              id={`shop-section-${group.key}`}
              className={`product-category-section ${
                isShopMode ? "shop-product-section" : ""
              }`}
            >
              <div className="product-category-heading">
                <div>
                  <h2
                    className={
                      isShopMode
                        ? "shop-section-title"
                        : "product-category-title"
                    }
                  >
                    {isShopMode ? (
                      group.title
                    ) : (
                      <>
                        <span>{group.title}</span> {t.productsLabel}
                      </>
                    )}
                  </h2>
                  {!isShopMode && (
                    <p className="product-category-subtitle">
                      {t.recommendedProducts}
                    </p>
                  )}
                </div>
                {isShopMode ? (
                  <button
                    type="button"
                    className="shop-view-more"
                    onClick={() => navigate(`/category/${group.categoryId}`)}
                  >
                    {t.viewMore || t.viewAll}
                    <span aria-hidden="true">›</span>
                  </button>
                ) : (
                  <span className="product-category-count">
                    {t.showingProducts
                      .replace("{count}", group.products.length)
                      .replace(
                        "{plural}",
                        group.products.length !== 1 ? t.pluralSuffix : ""
                      )}
                  </span>
                )}
              </div>

              {isShopMode ? (
              <div className="shop-carousel-wrap">
                {showCarouselArrows && (
                  <button
                    type="button"
                    className="shop-carousel-arrow shop-carousel-arrow-left"
                    onClick={() => scrollShopCarousel(group.key, -1)}
                    aria-label={t.previous}
                  >
                    <i className="bi bi-chevron-left" aria-hidden="true"></i>
                  </button>
                )}
                <div
                  className="shop-products-carousel"
                  ref={(element) => {
                    shopCarouselRefs.current[group.key] = element;
                  }}
                  data-loop-count="0"
                  onPointerDown={(event) => cancelCarouselAnimation(event.currentTarget)}
                  onTouchStart={(event) => cancelCarouselAnimation(event.currentTarget)}
                  onWheel={(event) => cancelCarouselAnimation(event.currentTarget)}
                >
                  <div className="shop-carousel-track">
                    {carouselProducts.map(renderShopProductTile)}
                  </div>
                </div>
                {showCarouselArrows && (
                  <button
                    type="button"
                    className="shop-carousel-arrow shop-carousel-arrow-right"
                    onClick={() => scrollShopCarousel(group.key, 1)}
                    aria-label={t.next}
                  >
                    <i className="bi bi-chevron-right" aria-hidden="true"></i>
                  </button>
                )}
              </div>
              ) : (
              <div className="row admin-product-card-grid">
                {visibleGroupProducts.map((p) => {
                  const stockStatus = getStockStatus(p);
                  const price = getSellingPrice(p);
                  const originalPrice = Number(p.original_price || 0);
                  const discount =
                    originalPrice > price
                      ? Math.round(((originalPrice - price) / originalPrice) * 100)
                      : 0;

                  return (
            <div
              key={p.id}
              className="col-12 col-md-6 col-xl-4 col-xxl-3 mb-4 admin-product-grid-col"
            >
              <div
                className={`card h-100 shadow-sm product-card-clickable admin-product-card ${
                  isShopMode ? "p-2 p-md-3 product-card-compact" : "p-3"
                }`}
                role="button"
                tabIndex={0}
                onClick={() => navigate(`/product/${p.id}`)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    navigate(`/product/${p.id}`);
                  }
                }}
                style={{
                  borderRadius: "12px",
                  cursor: "pointer",
                  transition: "transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease",
                }}
              >
                {p.image_url && (
                  <div
                    className="admin-product-image-wrap"
                    style={{
                      width: "100%",
                      height: isShopMode
                        ? "clamp(120px, 12vw, 170px)"
                        : "clamp(170px, 24vw, 280px)",
                      background: "#ffffff",
                      borderRadius: "10px",
                      marginBottom: "12px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <img
                      src={resolveBackendMediaUrl(p.image_url)}
                      alt={p.name}
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "contain",
                      }}
                    />
                  </div>
                )}

                <div className="admin-product-card-head">
                  <div>
                    <small>{displayCategory(p.category)}</small>
                    <h4 className="mb-0">{p.name}</h4>
                  </div>

                  {isAdminMode && (
                    <span className={stockStatus.className}>
                      <i className={`bi ${stockStatus.icon}`} aria-hidden="true"></i>
                      {stockStatus.label}
                    </span>
                  )}
                </div>

                {isAdminMode && <p className="admin-product-description">{p.description || t.noDescription}</p>}

                <div className="admin-product-meta-row">
                  <div className="admin-product-price">
                    <span>
                    ${price.toFixed(2)}
                  </span>

                  {originalPrice > price && (
                      <>
                        <small className="text-muted text-decoration-line-through">
                          ${originalPrice.toFixed(2)}
                        </small>
                        <strong>
                          {discount}
                          {t.percentOff}
                        </strong>
                      </>
                    )}
                  </div>

                  {isAdminMode && (
                    <div className="admin-product-stock-count">
                      <small>{t.stock}</small>
                      <span>{Number(p.stock || 0)}</span>
                    </div>
                  )}
                </div>

                {isAdminMode && (
                  <div className="admin-product-attributes">
                    <span>
                      <i className="bi bi-tag" aria-hidden="true"></i>
                      {displayCategory(p.category)}
                    </span>
                    <span>
                      <i className="bi bi-eye" aria-hidden="true"></i>
                      {p.is_active ? t.visible : t.hidden}
                    </span>
                  </div>
                )}

                <div
                  className="admin-product-actions d-flex gap-2 flex-wrap mt-auto"
                  onClick={(e) => e.stopPropagation()}
                >
                  {isAdminMode && (
                    <>
                      <button
                        type="button"
                        className="btn btn-outline-primary btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleEdit(p);
                        }}
                      >
                        <i className="bi bi-pencil-square me-1" aria-hidden="true"></i>
                        {t.edit}
                      </button>

                      <button
                        type="button"
                        className="btn btn-outline-danger btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDelete(p.id);
                        }}
                      >
                        <i className="bi bi-trash me-1" aria-hidden="true"></i>
                        {t.delete}
                      </button>
                      <button
                        className={`btn btn-sm ${p.is_active ? "btn-outline-success" : "btn-outline-secondary"}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleProduct(p);
                            }}
                        >
                        <i className={`bi ${p.is_active ? "bi-eye" : "bi-eye-slash"} me-1`} aria-hidden="true"></i>
                        {p.is_active ? t.visible : t.hidden}
                        </button>
                    </>
                  )}

                  <Link
                    to={`/product/${p.id}`}
                    className="btn btn-outline-dark btn-sm"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <i className="bi bi-eye me-1" aria-hidden="true"></i>
                    {t.view}
                  </Link>

                  {isShopMode && (
                    <button
                      type="button"
                      className={`btn btn-sm ${
                        Number(p.stock) > 0 ? "btn-success" : "btn-secondary"
                      }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        addToCart(p);
                      }}
                      disabled={Number(p.stock) <= 0}
                    >
                      {Number(p.stock) > 0 ? t.addToCart : t.outOfStock}
                    </button>
                  )}
                </div>
              </div>
            </div>
                  );
                })}
              </div>
              )}
            </section>
            );
          })}
        </div>
      )}

      {isShopMode && (
        <section
          id="home-benefits"
          className="home-benefits-strip"
          aria-labelledby="home-benefits-heading"
        >
          <h2 id="home-benefits-heading" className="visually-hidden">
            {t.homeBenefitsSection}
          </h2>
          <ul className="home-benefits-list">
            <li className="home-benefits-item">
              <span className="home-benefits-icon" aria-hidden="true">
                <i className="bi bi-truck"></i>
              </span>
              <span>{t.homeBenefitDelivery}</span>
            </li>
            <li className="home-benefits-item">
              <span className="home-benefits-icon" aria-hidden="true">
                <i className="bi bi-shield-lock"></i>
              </span>
              <span>{t.homeBenefitPayment}</span>
            </li>
            <li className="home-benefits-item">
              <span className="home-benefits-icon" aria-hidden="true">
                <i className="bi bi-headset"></i>
              </span>
              <span>{t.homeBenefitSupport}</span>
            </li>
          </ul>
        </section>
      )}
      </div>
    </div>
  );
}

export default ProductAdmin;
