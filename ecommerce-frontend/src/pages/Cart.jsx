import "./cart.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import langData from "../lang";
import {
  CHECKOUT_DRAFT_KEY,
  WALK_IN_CART_HANDOFF_KEY,
  calculateShippingFee,
  formatDbCart,
  getCartItemOptions,
  getCartLineKey,
  getDeliveryRuleId,
  getShoeQuantity,
  getSavedCheckoutForm,
  resolveCartImageUrl,
  saveCheckoutDraft,
  shippingOptions,
} from "../utils/checkout";
import { playError, playSuccess } from "../utils/sounds";
import { confirmToast } from "../utils/notify";

const cartCopy = {
  EN: {
    cart: "Shopping Cart",
    shippingCostsUpdated: "Shipping costs updated.",
    customerCart: "Customer Cart",
    itemsInCart: "{count} item(s) in your cart",
    clearCart: "Clear Cart",
    yourCartIsEmpty: "Your cart is empty",
    failedToLoadCart: "Failed to load cart",
    failedToUpdateCart: "Failed to update cart",
    cannotAddMoreStock: "Cannot add more than available stock",
    itemRemovedFromCart: "Item removed from cart",
    cartCleared: "Cart cleared",
    cartEmpty: "Cart is empty",
    remove: "Remove",
    productCodeLabel: "Product Code",
    sizeLabel: "Size",
    emptyCartHelp: "Add products you like and they’ll appear here.",
    total: "Total",
    cartTotals: "Cart Totals",
    subtotal: "Subtotal",
    shipment: "Shipment",
    shippingUpdatedCheckout: "Shipping options will be updated during checkout.",
    proceedToCheckout: "Proceed to Checkout",
    browseMoreProducts: "Browse more products",
    shippingOptionLabels: {
      free_phnom_penh: "Free shipping (Only in Phnom Penh) Over $300",
      pickup: "Local pickup",
      cod_province: "COD in Sihanoukville, Bavet, Poipet",
      flat_phnom_penh: "Flat Rate under $300 (Only in Phnom Penh)",
    },
  },
  KH: {
    cart: "កន្ត្រក",
    shippingCostsUpdated: "បានធ្វើបច្ចុប្បន្នភាពថ្លៃដឹកជញ្ជូន។",
    customerCart: "កន្ត្រករបស់អ្នក",
    itemsInCart: "មានទំនិញ {count} ក្នុងកន្ត្រក",
    clearCart: "សម្អាតកន្ត្រក",
    yourCartIsEmpty: "កន្ត្រករបស់អ្នកទទេ",
    failedToLoadCart: "មិនអាចទាញយកកន្ត្រកបានទេ",
    failedToUpdateCart: "មិនអាចធ្វើបច្ចុប្បន្នភាពកន្ត្រកបានទេ",
    cannotAddMoreStock: "មិនអាចបន្ថែមលើសចំនួនស្តុកបានទេ",
    itemRemovedFromCart: "បានលុបទំនិញចេញពីកន្ត្រក",
    cartCleared: "បានសម្អាតកន្ត្រក",
    cartEmpty: "កន្ត្រកទទេ",
    remove: "លុបចេញ",
    productCodeLabel: "កូដផលិតផល",
    sizeLabel: "ទំហំ",
    emptyCartHelp: "បន្ថែមផលិតផលដែលអ្នកចូលចិត្ត ហើយវានឹងបង្ហាញនៅទីនេះ។",
    total: "សរុប",
    cartTotals: "សរុបកន្ត្រក",
    subtotal: "សរុបរង",
    shipment: "ការដឹកជញ្ជូន",
    shippingUpdatedCheckout: "ជម្រើសដឹកជញ្ជូននឹងត្រូវបានបញ្ជាក់នៅពេលទូទាត់។",
    proceedToCheckout: "បន្តទៅទូទាត់",
    shippingOptionLabels: {
      free_phnom_penh: "ដឹកជញ្ជូនឥតគិតថ្លៃ ក្នុងភ្នំពេញ សម្រាប់លើស $300",
      pickup: "មកយកផ្ទាល់",
      cod_province: "បង់ប្រាក់ពេលទទួលនៅក្រុងព្រះសីហនុ បាវិត ប៉ោយប៉ែត",
      flat_phnom_penh: "តម្លៃថេរក្រោម $300 ក្នុងភ្នំពេញ",
    },
  },
  CN: {
    cart: "购物车",
    shippingCostsUpdated: "配送费用已更新。",
    customerCart: "我的购物车",
    itemsInCart: "购物车中有 {count} 件商品",
    clearCart: "清空购物车",
    yourCartIsEmpty: "您的购物车是空的",
    failedToLoadCart: "无法加载购物车",
    failedToUpdateCart: "无法更新购物车",
    cannotAddMoreStock: "不能超过可用库存",
    itemRemovedFromCart: "商品已从购物车移除",
    cartCleared: "购物车已清空",
    cartEmpty: "购物车为空",
    remove: "移除",
    productCodeLabel: "产品代码",
    sizeLabel: "尺码",
    emptyCartHelp: "添加您喜欢的商品，它们会显示在这里。",
    total: "总计",
    cartTotals: "购物车总计",
    subtotal: "小计",
    shipment: "配送方式",
    shippingUpdatedCheckout: "配送选项将在结账时确认。",
    proceedToCheckout: "去结账",
    shippingOptionLabels: {
      free_phnom_penh: "金边内满 $300 免费配送",
      pickup: "到店自取",
      cod_province: "西哈努克、巴域、波贝货到付款",
      flat_phnom_penh: "金边内 $300 以下固定运费",
    },
  },
};

function Cart() {
  const currentLang = localStorage.getItem("lang") || "KH";
  const t = { ...(langData[currentLang] || langData.EN), ...(cartCopy[currentLang] || cartCopy.EN) };
  const navigate = useNavigate();
  const getAuthToken = () => localStorage.getItem("token");
  const storedUser = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem("user") || "null");
    } catch {
      return null;
    }
  }, []);

  const [cart, setCart] = useState([]);
  const [cartLoading, setCartLoading] = useState(() => Boolean(getAuthToken()));

  const loadSavedCart = useCallback(() => {
    const savedCart = localStorage.getItem("cart");
    return savedCart ? JSON.parse(savedCart) : [];
  }, []);

  const loadCart = useCallback(async () => {
    const requestToken = getAuthToken();

    if (requestToken) {
      setCartLoading(true);
      try {
        const res = await axios.get("/cart");
        if (getAuthToken() !== requestToken) return;
        setCart(formatDbCart(res.data));
      } catch (error) {
        if (getAuthToken() !== requestToken) return;
        console.log(error.response?.data);
        setCart(loadSavedCart());
        toast.error(t.failedToLoadCart || "Failed to load cart");
      } finally {
        if (getAuthToken() === requestToken) setCartLoading(false);
      }
      return;
    }

    setCartLoading(false);
    setCart(loadSavedCart());
  }, [loadSavedCart, t.failedToLoadCart]);

  useEffect(() => {
    void Promise.resolve().then(loadCart);
    const handleCartUpdated = (event) => {
      if (event.detail?.source === "cart-page") return;
      loadCart();
    };
    window.addEventListener("cartUpdated", handleCartUpdated);
    return () => window.removeEventListener("cartUpdated", handleCartUpdated);
  }, [loadCart]);

  const syncGuestCart = (updatedCart) => {
    setCart(updatedCart);
    localStorage.setItem("cart", JSON.stringify(updatedCart));
    window.dispatchEvent(
      new CustomEvent("cartUpdated", { detail: { source: "cart-page" } })
    );
  };

  const syncAuthCart = async (updatedCart, request) => {
    const previousCart = cart;
    setCart(updatedCart);
    window.dispatchEvent(
      new CustomEvent("cartUpdated", { detail: { source: "cart-page" } })
    );

    try {
      await request();
      return true;
    } catch (error) {
      console.log(error.response?.data || error);
      setCart(previousCart);
      window.dispatchEvent(
        new CustomEvent("cartUpdated", { detail: { source: "cart-page" } })
      );
      playError();
      toast.error(t.failedToUpdateCart || "Failed to update cart");
      return false;
    }
  };

  const increaseQty = async (item) => {
    const availableStock = Number(item.variant?.stock_quantity ?? item.stock ?? 0);

    if (availableStock && item.quantity >= availableStock) {
      playError();
      toast.error(t.cannotAddMoreStock || "Cannot add more than available stock");
      return;
    }

    if (getAuthToken()) {
      const nextQuantity = item.quantity + 1;
      const updatedCart = cart.map((cartItem) =>
        cartItem.cart_item_id === item.cart_item_id
          ? { ...cartItem, quantity: nextQuantity }
          : cartItem
      );

      syncAuthCart(updatedCart, () =>
        axios.put(`/cart/${item.cart_item_id}`, { quantity: nextQuantity })
      );
      return;
    }

    syncGuestCart(
        cart.map((cartItem) =>
          cartItem === item
            ? { ...cartItem, quantity: cartItem.quantity + 1 }
            : cartItem
      )
    );
  };

  const decreaseQty = async (item) => {
    if (getAuthToken()) {
      const nextQuantity = item.quantity - 1;
      const updatedCart =
        nextQuantity <= 0
          ? cart.filter((cartItem) => cartItem.cart_item_id !== item.cart_item_id)
          : cart.map((cartItem) =>
              cartItem.cart_item_id === item.cart_item_id
                ? { ...cartItem, quantity: nextQuantity }
                : cartItem
            );

      syncAuthCart(updatedCart, () =>
        nextQuantity <= 0
          ? axios.delete(`/cart/${item.cart_item_id}`)
          : axios.put(`/cart/${item.cart_item_id}`, { quantity: nextQuantity })
      );
      return;
    }

    syncGuestCart(
      cart
        .map((cartItem) =>
          cartItem === item
            ? { ...cartItem, quantity: cartItem.quantity - 1 }
            : cartItem
        )
        .filter((cartItem) => cartItem.quantity > 0)
    );
  };

  const removeFromCart = async (item) => {
    if (getAuthToken()) {
      try {
        await axios.delete(`/cart/${item.cart_item_id}`);
        await loadCart();
        window.dispatchEvent(
          new CustomEvent("cartUpdated", { detail: { source: "cart-page" } })
        );
      } catch (error) {
        console.log(error.response?.data || error);
        playError();
        toast.error(t.failedToUpdateCart || "Failed to update cart");
        return;
      }
    } else {
      syncGuestCart(cart.filter((cartItem) => cartItem !== item));
    }

    playSuccess();
    toast.success(t.itemRemovedFromCart || "Item removed from cart");
  };

  const clearCart = async () => {
    if (getAuthToken()) {
      await axios.delete("/cart");
      setCart([]);
    } else {
      syncGuestCart([]);
    }

    localStorage.removeItem(CHECKOUT_DRAFT_KEY);
    window.dispatchEvent(new Event("cartUpdated"));
    playSuccess();
    toast.success(t.cartCleared || "Cart cleared");
  };

  const cartTotal = useMemo(
    () =>
      cart.reduce(
        (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0),
        0
      ),
    [cart]
  );

  const cartQuantity = useMemo(
    () => cart.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
    [cart]
  );

  const groupedCart = useMemo(() => {
    const groups = new Map();

    cart.forEach((item) => {
      const groupKey = item.id;
      const existing = groups.get(groupKey);

      if (existing) {
        existing.items.push(item);
        existing.quantity += Number(item.quantity || 0);
        return;
      }

      groups.set(groupKey, {
        key: groupKey,
        product: item,
        items: [item],
        quantity: Number(item.quantity || 0),
      });
    });

    return Array.from(groups.values());
  }, [cart]);

  const savedCheckoutForm = getSavedCheckoutForm();
  const deliveryRuleId = getDeliveryRuleId(cart, savedCheckoutForm.province);
  const activeShippingOption =
    shippingOptions.find((option) => option.id === deliveryRuleId) ||
    shippingOptions[1];
  const shoeQuantity = getShoeQuantity(cart);
  const shippingFee = calculateShippingFee(cart, savedCheckoutForm.province);
  const grandTotal = cartTotal + shippingFee;
  const cartCountText = t.itemsInCart.replace("{count}", cartQuantity);
  const showCart = !cartLoading && cart.length > 0;
  const getShippingOptionLabel = (option) =>
    t[option.labelKey] || t.shippingOptionLabels?.[option.id] || option.label;

  const handleProceedToCheckout = () => {
    if (cart.length === 0) {
      toast.error(t.cartEmpty || "Cart is empty");
      return;
    }

    saveCheckoutDraft({
      ...getSavedCheckoutForm(),
    });

    if (!getAuthToken()) {
      navigate("/login", { state: { redirectTo: "/checkout" } });
      return;
    }

    if (["admin", "staff"].includes(storedUser?.role)) {
      confirmToast(t.adminStaffCheckoutRestrictedMessage, {
        title: t.adminStaffCheckoutRestrictedTitle,
        confirmText: t.continueToWalkInSale,
        cancelText: t.stayInCart,
      }).then((confirmed) => {
        if (!confirmed) return;

        localStorage.setItem(
          WALK_IN_CART_HANDOFF_KEY,
          JSON.stringify({
            createdAt: new Date().toISOString(),
            items: cart.map((item) => ({
              product_id: item.id,
              product_variant_id: item.product_variant_id || item.variant?.id || null,
              quantity: Number(item.quantity || 1),
              options: getCartItemOptions(item),
            })),
          })
        );

        toast.info(t.cartTransferredToWalkInSale);
        navigate("/admin/orders/walk-in");
      });
      return;
    }

    navigate("/checkout");
  };

  return (
    <main className="checkout-shell cart-page bbs-cart">
      <header className="cart-page-heading">
        <button type="button" className="cart-back-button" aria-label={t.back} onClick={() => navigate("/home")}>
          <i className="bi bi-arrow-left" aria-hidden="true" />
        </button>
        <h1>{t.cart}</h1>
      </header>

      <div className="cart-layout-grid">
        <section className="cart-items-card" aria-label={t.customerCart} aria-busy={cartLoading}>
          {cartLoading ? <div className="cart-loading-state" role="status"><span className="cart-loading-spinner" aria-hidden="true" />{t.loadingCart}</div> : <>
            <div className="cart-items-toolbar">
              <p>{cartCountText}</p>
              {cart.length > 0 && <button type="button" className="cart-clear-action" onClick={clearCart}>{t.clearCart}</button>}
            </div>

            {cart.length === 0 ? (
              <div className="cart-empty-state">
                <i className="bi bi-bag" aria-hidden="true" />
                <h2>{t.yourCartIsEmpty}</h2>
                <p>{t.emptyCartHelp}</p>
                <Link className="browse-more-products-btn" to="/home">{t.cartUi.continueShopping}</Link>
              </div>
            ) : groupedCart.map((group) => {
            const imageUrl = resolveCartImageUrl(group.product);
            return (
              <article key={group.key} className="checkout-item-row">
                <div className="checkout-item-image-wrap">
                  <button type="button" className="cart-product-image-link" onClick={() => navigate(`/product/${group.product.id}`)} aria-label={group.product.name}>
                    {imageUrl ? <img className="checkout-item-image" src={imageUrl} alt={group.product.name} />
                      : <span className="checkout-item-placeholder">{group.product.name?.charAt(0) || "?"}</span>}
                  </button>
                </div>
                <div className="checkout-item-info">
                  <h2><button type="button" className="cart-product-name-link" onClick={() => navigate(`/product/${group.product.id}`)}>{group.product.name}</button></h2>
                  {group.product.product_code && <p className="cart-product-code"><span>{t.productCodeLabel}:</span> {group.product.product_code}</p>}
                  <div className="cart-variant-lines">
                    {group.items.map((item) => {
                      const itemOptions = getCartItemOptions(item);
                      const variantSku = item.variant_sku || item.variant?.variant_sku || "";
                      const variantDetails = [itemOptions.color, itemOptions.size ? `${t.sizeLabel} ${itemOptions.size}` : ""]
                        .filter((value) => String(value || "").trim());
                      const lineLabel = [group.product.name, variantSku, ...variantDetails].filter(Boolean).join(" · ");
                      const unitPrice = Number(item.price ?? 0);
                      return (
                        <div className="cart-variant-row" key={getCartLineKey(item)}>
                          <div className="cart-variant-copy">
                            {variantSku && <span className="cart-variant-sku"><span>{t.variantSku}:</span> {variantSku}</span>}
                            {variantDetails.length > 0 && <span className="cart-variant-details">{variantDetails.join(" · ")}</span>}
                          </div>
                          <div className="cart-variant-controls">
                            <div className="cart-unit-price"><span>{t.unitPrice}</span><strong>${unitPrice.toFixed(2)}</strong></div>
                            <div className="checkout-qty-row">
                            <div className="cart-quantity-stepper" role="group" aria-label={lineLabel}>
                              <button type="button" className="qty-button" aria-label={`${t.decreaseQuantity}: ${lineLabel}`} onClick={() => decreaseQty(item)}>−</button>
                              <span>{item.quantity}</span>
                              <button type="button" className="qty-button" aria-label={`${t.increaseQuantity}: ${lineLabel}`} onClick={() => increaseQty(item)}>+</button>
                            </div>
                            </div>
                            <button type="button" className="cart-remove-action" aria-label={`${t.remove}: ${lineLabel}`} title={t.remove} onClick={() => removeFromCart(item)}>
                              <i className="bi bi-trash3" aria-hidden="true" /><span>{t.remove}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </article>
            );
          })}
          </>}
        </section>

        {showCart && <aside className="cart-summary-panel" aria-label={t.cartTotals}>
          <h2>{t.cartTotals}</h2>
          <div className="summary-line"><span>{t.subtotal}</span><strong>${cartTotal.toFixed(2)}</strong></div>
          <div className="summary-line"><span>{t.cartUi.estimatedShipping}</span><strong>${shippingFee.toFixed(2)}</strong></div>
          <p className="cart-shipping-rule">
            {getShippingOptionLabel(activeShippingOption)}
            {shoeQuantity > 0 && <span> · {t.shoePairsInCart}: {shoeQuantity}</span>}
          </p>
          <div className="summary-line summary-total"><span>{t.total}</span><strong>${grandTotal.toFixed(2)}</strong></div>
          <p className="checkout-helper">{t.cartUi.finalShipping}</p>
          <button type="button" className="proceed-checkout-btn cart-desktop-checkout" onClick={handleProceedToCheckout}>{t.proceedToCheckout}</button>
        </aside>}
      </div>

      {showCart && <div className="cart-mobile-checkout">
        <div className="cart-mobile-checkout-inner">
          <div className="cart-mobile-total"><span>{t.total}</span><strong>${grandTotal.toFixed(2)}</strong></div>
          <button type="button" className="proceed-checkout-btn" onClick={handleProceedToCheckout}>{t.checkout}</button>
        </div>
      </div>}
    </main>
  );
}

export default Cart;
