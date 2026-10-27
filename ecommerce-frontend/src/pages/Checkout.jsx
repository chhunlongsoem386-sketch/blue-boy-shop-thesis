import "./checkout-mobile.css";
import "./checkout-payment.css";
import useCheckoutAddresses from "../hooks/useCheckoutAddresses";
import CheckoutSavedAddress from "../components/CheckoutSavedAddress";
import ProfileActionModal from "../components/ProfileActionModal";
import { findCheckoutVillage, savedAddressCheckoutFields, normalizeCheckoutPhoneForOrder } from "../utils/checkoutAddresses";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import langData from "../lang";
import {
  getCommuneOptions,
  getDistrictOptions,
  getLocationLabel,
  getProvinceOptions,
  getVillageOptions,
} from "../data/cambodiaLocations";
import {
  CHECKOUT_DRAFT_KEY,
  calculateCheckoutPreview,
  calculateShippingFee,
  formatDbCart,
  getCartLineKey,
  getCartItemOptions,
  getDeliveryRuleId,
  getRepeatCustomerOffer,
  getShoeQuantity,
  getSavedCheckoutForm,
  resolveCartImageUrl,
  saveCheckoutDraft,
  shippingOptions,
} from "../utils/checkout";
import { playError, playPlaceOrderSuccess, playSelection } from "../utils/sounds";

const SHIPPING_METHODS = ["VET", "J&T Express"];
const BRAND_ASSETS = {
  vet: "/assets/brands/vet.png",
  jtExpress: "/assets/brands/jt-express.png",
  aba: "/assets/brands/aba.png",
  acleda: "/assets/brands/acleda.png",
  khqr: "/assets/brands/khqr.png",
};

const checkoutText = {
  EN: {
    checkout: "Checkout",
    customerDetails: "Customer Details",
    customerInformation: "Customer Information",
    deliveryAddress: "Delivery Address",
    customerName: "Customer Name",
    emailAddress: "Email Address",
    phoneNumber: "Phone Number",
    telegramNumber: "Telegram Number",
    addressDetail: "Address Detail",
    addressDetailPlaceholder: "House number, street, landmark, or additional address detail",
    deliveryLocation: "Delivery Location",
    enterVetLocation: "Enter VET Branch / Location",
    enterJntLocation: "Enter J&T Express Location",
    enterDeliveryLocation: "Please enter delivery location",
    province: "Province",
    deliveryNote: "Delivery Note",
    yourOrder: "Your Order",
    product: "Product",
    checkoutProductCode: "Product Code",
    repeatOfferFirstPurchase: "First purchase",
    repeatOfferSecondPurchase: "2nd purchase benefit",
    repeatOfferThirdPurchase: "3rd purchase benefit",
    repeatOfferFourthPurchase: "4th purchase benefit",
    repeatOfferFifthPlus: "5th+ purchase benefit",
    subtotal: "Subtotal",
    total: "Total",
    shipment: "Shipment",
    shipping: "Shipping",
    paymentMethod: "Payment Method",
    placeOrder: "Place Order",
    directBankTransfer: "Direct bank transfer",
    bankTransferDescription:
      "Make your payment directly into our bank account. Please use your Order ID as the payment reference.",
    cashOnDelivery: "Cash on delivery",
    cashOnDeliveryDescription: "Pay with cash when your order is delivered.",
    privacyNote:
      "Your personal data will be used to process your order and support your experience throughout this website.",
    placingOrder: "Placing Order...",
    failedToLoadCart: "Failed to load cart",
    checkoutFailed: "Checkout failed",
    checkoutStockUnavailableSummary: "Some cart items are unavailable. Please review the highlighted items.",
    stockOutOfStock: "{item} is out of stock.",
    stockInsufficient: "Only {available} available. You requested {requested}.",
    stockProductUnavailable: "{item} is no longer available. Please remove it and try again.",
    stockVariantUnavailable: "{item} is no longer available. Please choose another variant.",
    stockIssueTitle: "Some items need your attention",
    stockOutOfStockShort: "Out of stock",
    stockOnlyAvailable: "Only {available} available",
    orderPlaced: "Order placed successfully",
    enterCustomerName: "Please enter customer name",
    enterEmail: "Please enter email address",
    enterPhone: "Please enter phone number",
    invalidPhone: "Phone number must contain only numbers and be 8-10 digits long",
    cartEmpty: "Your cart is empty",
    browseMoreProducts: "Browse more products",
    shippingOptionLabels: {
      free_phnom_penh: "Free shipping (Only in Phnom Penh) Over $300",
      pickup: "Local pickup",
      cod_province: "COD in Sihanoukville, Bavet, Poipet",
      flat_phnom_penh: "Flat Rate under $300 (Only in Phnom Penh)",
    },
  },
  KH: {
    checkout: "ការទូទាត់",
    customerDetails: "ព័ត៌មានអតិថិជន",
    customerInformation: "ព័ត៌មានអតិថិជន",
    deliveryAddress: "អាសយដ្ឋានដឹកជញ្ជូន",
    customerName: "ឈ្មោះអតិថិជន",
    emailAddress: "អ៊ីមែល",
    phoneNumber: "លេខទូរស័ព្ទ",
    telegramNumber: "លេខ Telegram",
    addressDetail: "ព័ត៌មានលម្អិតអាសយដ្ឋាន",
    addressDetailPlaceholder: "លេខផ្ទះ ផ្លូវ ទីសម្គាល់ ឬព័ត៌មានអាសយដ្ឋានបន្ថែម",
    deliveryLocation: "ទីតាំងដឹកជញ្ជូន",
    enterVetLocation: "បញ្ចូលសាខា/ទីតាំង វិរៈ ប៊ុនថាំ",
    enterJntLocation: "បញ្ចូលទីតាំង J&T Express",
    enterDeliveryLocation: "សូមបញ្ចូលទីតាំងដឹកជញ្ជូន",
    province: "ខេត្ត",
    deliveryNote: "កំណត់ចំណាំដឹកជញ្ជូន",
    yourOrder: "ការបញ្ជាទិញរបស់អ្នក",
    product: "ផលិតផល",
    checkoutProductCode: "កូដផលិតផល",
    repeatOfferFirstPurchase: "ការទិញលើកដំបូង",
    repeatOfferSecondPurchase: "អត្ថប្រយោជន៍សម្រាប់ការទិញលើកទី ២",
    repeatOfferThirdPurchase: "អត្ថប្រយោជន៍សម្រាប់ការទិញលើកទី ៣",
    repeatOfferFourthPurchase: "អត្ថប្រយោជន៍សម្រាប់ការទិញលើកទី ៤",
    repeatOfferFifthPlus: "អត្ថប្រយោជន៍ចាប់ពីការទិញលើកទី ៥ ឡើងទៅ",
    subtotal: "សរុបរង",
    total: "សរុប",
    shipment: "ការដឹកជញ្ជូន",
    shipping: "ថ្លៃដឹកជញ្ជូន",
    paymentMethod: "វិធីបង់ប្រាក់",
    placeOrder: "ដាក់បញ្ជាទិញ",
    directBankTransfer: "ផ្ទេរប្រាក់តាមធនាគារ",
    bankTransferDescription:
      "សូមផ្ទេរប្រាក់ទៅគណនីធនាគាររបស់យើង។ សូមប្រើលេខសម្គាល់ការបញ្ជាទិញជាសម្គាល់ការទូទាត់។",
    cashOnDelivery: "បង់ប្រាក់ពេលទទួលទំនិញ",
    cashOnDeliveryDescription: "បង់ប្រាក់សុទ្ធពេលការបញ្ជាទិញត្រូវបានដឹកដល់។",
    privacyNote:
      "ទិន្នន័យផ្ទាល់ខ្លួនរបស់អ្នកនឹងត្រូវបានប្រើដើម្បីដំណើរការការបញ្ជាទិញ និងគាំទ្របទពិសោធន៍របស់អ្នកលើគេហទំព័រនេះ។",
    placingOrder: "កំពុងដាក់ការបញ្ជាទិញ...",
    failedToLoadCart: "បរាជ័យក្នុងការផ្ទុកកន្ត្រក",
    checkoutFailed: "ការទូទាត់បរាជ័យ",
    checkoutStockUnavailableSummary: "ទំនិញមួយចំនួនក្នុងកន្ត្រកមិនមានស្តុកគ្រប់គ្រាន់ទេ។ សូមពិនិត្យទំនិញដែលបានសម្គាល់។",
    stockOutOfStock: "ទំនិញ {item} អស់ស្តុកហើយ។",
    stockInsufficient: "នៅសល់តែ {available} ប៉ុណ្ណោះ។ អ្នកបានជ្រើសរើស {requested}។",
    stockProductUnavailable: "ទំនិញ {item} លែងមានទៀតហើយ។ សូមដកវាចេញ ហើយព្យាយាមម្ដងទៀត។",
    stockVariantUnavailable: "ជម្រើស {item} លែងមានទៀតហើយ។ សូមជ្រើសរើសជម្រើសផ្សេង។",
    stockIssueTitle: "ទំនិញខ្លះត្រូវការការយកចិត្តទុកដាក់",
    stockOutOfStockShort: "អស់ស្តុក",
    stockOnlyAvailable: "នៅសល់តែ {available}",
    orderPlaced: "បានដាក់ការបញ្ជាទិញដោយជោគជ័យ",
    enterCustomerName: "សូមបញ្ចូលឈ្មោះអតិថិជន",
    enterEmail: "សូមបញ្ចូលអ៊ីមែល",
    enterPhone: "សូមបញ្ចូលលេខទូរស័ព្ទ",
    invalidPhone: "លេខទូរស័ព្ទត្រូវតែជាលេខ និងមាន 8-10 ខ្ទង់",
    cartEmpty: "កន្ត្រករបស់អ្នកទទេ",
    shippingOptionLabels: {
      free_phnom_penh: "ដឹកជញ្ជូនឥតគិតថ្លៃ ក្នុងភ្នំពេញ សម្រាប់លើស $300",
      pickup: "មកយកផ្ទាល់",
      cod_province: "បង់ប្រាក់ពេលទទួលនៅក្រុងព្រះសីហនុ បាវិត ប៉ោយប៉ែត",
      flat_phnom_penh: "តម្លៃថេរក្រោម $300 ក្នុងភ្នំពេញ",
    },
  },
  CN: {
    checkout: "结账",
    customerDetails: "客户信息",
    customerInformation: "客户信息",
    deliveryAddress: "配送地址",
    customerName: "客户姓名",
    emailAddress: "电子邮箱",
    phoneNumber: "电话号码",
    telegramNumber: "Telegram 号码",
    addressDetail: "详细地址",
    addressDetailPlaceholder: "门牌号、街道、地标或补充地址",
    deliveryLocation: "配送地点",
    enterVetLocation: "输入 VET 分店 / 地点",
    enterJntLocation: "输入 J&T Express 地点",
    enterDeliveryLocation: "请输入配送地点",
    province: "省份",
    deliveryNote: "配送备注",
    yourOrder: "您的订单",
    product: "商品",
    checkoutProductCode: "产品代码",
    repeatOfferFirstPurchase: "首次购买",
    repeatOfferSecondPurchase: "第 2 次购买优惠",
    repeatOfferThirdPurchase: "第 3 次购买优惠",
    repeatOfferFourthPurchase: "第 4 次购买优惠",
    repeatOfferFifthPlus: "第 5 次及以上购买优惠",
    subtotal: "小计",
    total: "总计",
    shipment: "配送",
    shipping: "运费",
    paymentMethod: "付款方式",
    placeOrder: "提交订单",
    directBankTransfer: "银行转账",
    bankTransferDescription: "请直接转账到我们的银行账户，并使用订单 ID 作为付款备注。",
    cashOnDelivery: "货到付款",
    cashOnDeliveryDescription: "订单送达时以现金付款。",
    privacyNote: "您的个人资料将用于处理订单并支持您在本网站的体验。",
    placingOrder: "正在下单...",
    failedToLoadCart: "加载购物车失败",
    checkoutFailed: "结账失败",
    checkoutStockUnavailableSummary: "购物车中的部分商品库存不足。请检查已标记的商品。",
    stockOutOfStock: "商品 {item} 已售罄。",
    stockInsufficient: "仅剩 {available} 件，您选择了 {requested} 件。",
    stockProductUnavailable: "商品{item}已无法购买。请移除后重试。",
    stockVariantUnavailable: "规格 {item} 已无法购买。请选择其他规格。",
    stockIssueTitle: "部分商品需要处理",
    stockOutOfStockShort: "已售罄",
    stockOnlyAvailable: "仅剩 {available} 件",
    orderPlaced: "下单成功",
    enterCustomerName: "请输入客户姓名",
    enterEmail: "请输入电子邮箱",
    enterPhone: "请输入电话号码",
    invalidPhone: "电话号码只能包含数字，长度为 8-10 位",
    cartEmpty: "您的购物车是空的",
    shippingOptionLabels: {
      free_phnom_penh: "金边内满 $300 免费配送",
      pickup: "到店自取",
      cod_province: "西哈努克、巴域、波贝货到付款",
      flat_phnom_penh: "金边内 $300 以下固定运费",
    },
  },
};

const getDigits = (value = "") => value.replace(/\D/g, "");
const isValidPhoneNumber = (value = "") => {
  const digits = getDigits(value);
  return /^\d{8,10}$/.test(digits);
};

const interpolateCheckoutText = (template, values) => template.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ""));

const getStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user") || "null");
  } catch {
    return null;
  }
};

function Checkout({ lang }) {
  const navigate = useNavigate();
  const tx = checkoutText[lang] || checkoutText.EN;
  const t = langData[lang] || langData.EN;
  const [form, setForm] = useState(getSavedCheckoutForm());
  const deliveryLocationRef = useRef(null);
  const [locationFocusRequest, setLocationFocusRequest] = useState(0);
  useLayoutEffect(() => {
    // Only explicit carrier interactions request focus, after the UI commits.
    if (locationFocusRequest > 0) deliveryLocationRef.current?.focus();
  }, [locationFocusRequest]);
  const [cart, setCart] = useState([]);
  const [cartLoading, setCartLoading] = useState(true);
  const [loading, setLoading] = useState(false);
  const [stockIssues, setStockIssues] = useState([]);
  const addressBook = useCheckoutAddresses();
  const addressLoading = !addressBook.ready && !addressBook.error;
  const [addressWarning, setAddressWarning] = useState(null);
  const authUser = addressBook.user || getStoredUser();
  const selectedAddressFields = useMemo(() => addressBook.selected
    ? savedAddressCheckoutFields(addressBook.selected) : null, [addressBook.selected]);
  const addressReady = addressBook.ready && selectedAddressFields
    && Object.entries(selectedAddressFields).every(([key, value]) => form[key] === value)
    && form.customer_email === (addressBook.user.email || '');
  const applySavedAddress = useCallback((fields) => {
    setForm(current => {
      const next = { ...current, ...fields };
      saveCheckoutDraft(next);
      return next;
    });
  }, []);
  useEffect(() => {
    if (!addressBook.ready) return;
    applySavedAddress({ ...(selectedAddressFields || {}), customer_email: addressBook.user.email || '' });
  }, [addressBook.ready, selectedAddressFields, addressBook.user, applySavedAddress]);


  const cartTotal = useMemo(
    () =>
      cart.reduce(
        (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0),
        0
      ),
    [cart]
  );

  const shippingFee = calculateShippingFee(cart, form.province);
  const deliveryRuleId = getDeliveryRuleId(cart, form.province);
  const shoeQuantity = getShoeQuantity(cart);
  const [repeatOfferPreview, setRepeatOfferPreview] = useState(null);
  const [repeatOfferPurchaseNumber, setRepeatOfferPurchaseNumber] = useState(null);
  const [repeatOfferLoading, setRepeatOfferLoading] = useState(false);
  const { repeatOfferAmount, grandTotal } = calculateCheckoutPreview(
    cartTotal, repeatOfferPreview, shippingFee
  );
  const showRepeatCustomerOffer = authUser?.role ? authUser.role === "customer" : true;

  const isAdminOrStaff = ["admin", "staff"].includes(authUser?.role);

  const groupedCart = useMemo(() => {
    const groups = new Map();

    cart.forEach((item) => {
      const groupKey = item.id;
      const itemSubtotal = Number(item.price || 0) * Number(item.quantity || 0);
      const existing = groups.get(groupKey);

      if (existing) {
        existing.items.push(item);
        existing.quantity += Number(item.quantity || 0);
        existing.subtotal += itemSubtotal;
        return;
      }

      groups.set(groupKey, {
        key: groupKey,
        product: item,
        items: [item],
        quantity: Number(item.quantity || 0),
        subtotal: itemSubtotal,
      });
    });

    return Array.from(groups.values());
  }, [cart]);

  const paymentMethods = [
    {
      id: "aba",
      value: "ABA",
      label: t.paymentAba || "ABA",
      description: t.paymentAbaDescription || t.bankTransferDescription || tx.bankTransferDescription,
      logo: BRAND_ASSETS.aba,
    },
    {
      id: "acleda",
      value: "ACLEDA",
      label: t.paymentAcleda || "ACLEDA",
      description: t.paymentAcledaDescription || t.bankTransferDescription || tx.bankTransferDescription,
      logo: BRAND_ASSETS.acleda,
    },
    {
      id: "khqr",
      value: "KHQR",
      label: t.paymentKhqr || "KHQR",
      description: t.paymentKhqrDescription || t.bankTransferDescription || tx.bankTransferDescription,
      logo: BRAND_ASSETS.khqr,
    },
  ];

  const getPaymentMethodValue = (method) =>
    paymentMethods.find((option) => option.id === method)?.value || "KHQR";
  const selectedPaymentMethod = paymentMethods.some((option) => option.id === form.payment_method)
    ? form.payment_method
    : "khqr";
  const selectedPaymentMethodOption = paymentMethods.find((option) => option.id === selectedPaymentMethod);
  const getShippingOptionLabel = (option) =>
    t[option.labelKey] || tx.shippingOptionLabels?.[option.id] || option.label;
  const activeShippingOption =
    shippingOptions.find((option) => option.id === deliveryRuleId) ||
    shippingOptions[1];
  const provinceOptions = getProvinceOptions();
  const districtOptions = getDistrictOptions(form.province);
  const communeOptions = getCommuneOptions(form.province, form.district_khan);
  const villageOptions = getVillageOptions(
    form.province,
    form.district_khan,
    form.commune_sangkat
  );
  const shippingMethod = SHIPPING_METHODS.includes(form.shipping_method)
    ? form.shipping_method
    : "VET";
  const shippingMethodOptions = [
    {
      value: "VET",
      label: t.deliveryCompanyVet || "VET",
      logo: BRAND_ASSETS.vet,
    },
    {
      value: "J&T Express",
      label: t.deliveryCompanyJnt || "J&T Express",
      logo: BRAND_ASSETS.jtExpress,
    },
  ];
  const deliveryLocationPlaceholder =
    shippingMethod === "VET" ? tx.enterVetLocation : tx.enterJntLocation;
  const findSelectedOption = (options, value) =>
    options.find((option) => option.value === value) || null;
  const selectedProvince = findSelectedOption(provinceOptions, form.province);
  const selectedDistrict = findSelectedOption(districtOptions, form.district_khan);
  const selectedCommune = findSelectedOption(communeOptions, form.commune_sangkat);
  const selectedVillage = findCheckoutVillage(villageOptions, form.village);
  const locationPayloadValue = (option, fallback) =>
    getLocationLabel(option, lang) || fallback;

  useEffect(() => {
    let ignore = false;
    const requestToken = localStorage.getItem("token");
    setCartLoading(true);

    const loadCart = async () => {
      try {
        if (requestToken) {
          const res = await axios.get("/cart");
          if (ignore || localStorage.getItem("token") !== requestToken) return;
          setCart(formatDbCart(res.data));
        } else {
          const savedCart = localStorage.getItem("cart");
          if (!ignore) setCart(savedCart ? JSON.parse(savedCart) : []);
        }
        if (!ignore) setCartLoading(false);
      } catch (error) {
        if (ignore || localStorage.getItem("token") !== requestToken) return;
        console.error(error);
        setCartLoading(false);
        toast.error(tx.failedToLoadCart);
      }
    };

    void Promise.resolve().then(loadCart);
    return () => { ignore = true; };
  }, [tx.failedToLoadCart]);

  useEffect(() => {
    if (isAdminOrStaff) {
      navigate("/admin/orders/walk-in", { replace: true });
    }
  }, [isAdminOrStaff, navigate]);

  useEffect(() => {
    let ignore = false;

    const loadRepeatCustomerOfferPreview = async () => {
      const token = localStorage.getItem("token");

      if (!token) {
        setRepeatOfferPreview(null);
        setRepeatOfferPurchaseNumber(null);
        setRepeatOfferLoading(false);
        return;
      }

      setRepeatOfferLoading(true);
      try {
        const [meRes, ordersRes] = await Promise.all([
          axios.get("/me"),
          axios.get("/orders"),
        ]);

        if (ignore) return;

        if (meRes.data?.role !== "customer" || !Array.isArray(ordersRes.data)) {
          setRepeatOfferPreview(null);
          setRepeatOfferPurchaseNumber(null);
          return;
        }

        const completedOrders = ordersRes.data.filter(
          (order) => order.status === "completed"
        ).length;

        const purchaseNumber = completedOrders + 1;
        setRepeatOfferPurchaseNumber(purchaseNumber);
        setRepeatOfferPreview(getRepeatCustomerOffer(purchaseNumber));
      } catch {
        if (!ignore) {
          setRepeatOfferPreview(null);
          setRepeatOfferPurchaseNumber(null);
        }
      } finally {
        if (!ignore) setRepeatOfferLoading(false);
      }
    };

    loadRepeatCustomerOfferPreview();

    return () => {
      ignore = true;
    };
  }, []);

  const updateField = (name, value) => {
    const updated = { ...form, [name]: value };
    if (name === "shipping_method") {
      updated.delivery_location = "";
    }
    setForm(updated);
    saveCheckoutDraft(updated);
  };

  const updateSelectionField = (name, value) => {
    const currentValue = name === "shipping_method" ? shippingMethod : form[name];

    if (currentValue !== value) {
      playSelection();
      updateField(name, value);
    }
  };

  const validateForm = () => {
    const showFormError = (message) => {
      playError();
      toast.error(message);
      return false;
    };

    if (!addressReady) {
      return showFormError(t.shippingAddressFlow.required);
    }

    if (!form.customer_name.trim()) {
      return showFormError(tx.enterCustomerName);
    }

    if (!form.customer_email.trim()) {
      return showFormError(tx.enterEmail);
    }

    if (!form.customer_phone.trim()) {
      return showFormError(tx.enterPhone);
    }

    if (!isValidPhoneNumber(form.customer_phone)) {
      return showFormError(tx.invalidPhone);
    }

    if (!form.province.trim()) {
      return showFormError(t.enterProvince);
    }

    if (!form.district_khan.trim()) {
      return showFormError(t.enterDistrictKhan);
    }

    if (!form.commune_sangkat.trim()) {
      return showFormError(t.enterCommuneSangkat);
    }

    if (!form.village.trim()) {
      return showFormError(t.enterVillage);
    }

    if (!SHIPPING_METHODS.includes(shippingMethod)) {
      return showFormError(t.enterDeliveryCompany);
    }

    if (!form.delivery_location.trim()) {
      return showFormError(tx.enterDeliveryLocation);
    }

    if (cart.length === 0) {
      return showFormError(tx.cartEmpty);
    }

    return true;
  };

  const formatStockIssue = (issue) => {
    const productName = issue.product_name || issue.product_code || tx.product;
    const variantLabel = String(issue.variant_label || "").trim();
    const item = variantLabel
      ? `${productName}${lang === "CN" ? `（${variantLabel}）` : ` (${variantLabel})`}`
      : productName;
    const values = {
      item,
      available: issue.available_quantity ?? 0,
      requested: issue.requested_quantity ?? 0,
    };
    const template = issue.reason === "out_of_stock" ? tx.stockOutOfStock
      : issue.reason === "insufficient_stock" ? tx.stockInsufficient
        : issue.reason === "variant_unavailable" ? tx.stockVariantUnavailable : tx.stockProductUnavailable;

    const message = interpolateCheckoutText(template, values);
    return issue.reason === "insufficient_stock" ? `${item}: ${message}` : message;
  };

  const getStockIssueForItem = (item) => {
    const productId = item.product?.id ?? item.product_id ?? item.id;
    const variantId = item.product_variant_id ?? item.variant?.id ?? null;
    const sameId = (left, right) => left != null && right != null && String(left) === String(right);

    if (variantId != null) {
      return stockIssues.find((issue) => sameId(issue.variant_id, variantId)
        && sameId(issue.product_id, productId)) || null;
    }

    return stockIssues.find((issue) => issue.variant_id == null && sameId(issue.product_id, productId)) || null;
  };

  const stockIssueShortLabel = (issue) => issue.reason === "out_of_stock"
    ? tx.stockOutOfStockShort
    : issue.reason === "insufficient_stock"
      ? interpolateCheckoutText(tx.stockOnlyAvailable, { available: issue.available_quantity ?? 0 })
      : formatStockIssue(issue);

  const handlePlaceOrder = async () => {
    if (isAdminOrStaff) {
      navigate("/admin/orders/walk-in", { replace: true });
      return;
    }

    if (loading || addressLoading || cartLoading) return;

    if (addressBook.error) {
      setAddressWarning('error');
      return;
    }

    if (!addressReady) {
      setAddressWarning(addressBook.addresses.length === 0 ? 'create' : 'select');
      return;
    }

    if (!validateForm()) return;

    setLoading(true);
    setStockIssues([]);

    try {
      const phoneForBackend = normalizeCheckoutPhoneForOrder(form.customer_phone);
      const payload = {
        customer_name: form.customer_name,
        customer_phone: phoneForBackend,
        customer_email: form.customer_email,
        address_detail: form.address_detail,
        delivery_location: form.delivery_location,
        province: locationPayloadValue(selectedProvince, form.province),
        district_khan: locationPayloadValue(selectedDistrict, form.district_khan),
        commune_sangkat: locationPayloadValue(selectedCommune, form.commune_sangkat),
        village: locationPayloadValue(selectedVillage, form.village),
        telegram_number: form.telegram_number,
        delivery_note: form.delivery_note,
        shipping_method: shippingMethod,
        locale: lang,
        shipping_fee: shippingFee,
        payment_method: getPaymentMethodValue(selectedPaymentMethod),
        cart: cart.map((item) => ({
          id: item.id,
          product_variant_id: item.product_variant_id || item.variant?.id || null,
          quantity: item.quantity,
          options: getCartItemOptions(item),
        })),
      };

      const res = await axios.post("/checkout", payload);

      await axios.delete("/cart").catch(() => {});

      localStorage.removeItem("cart");
      localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      window.dispatchEvent(new Event("cartUpdated"));

      playPlaceOrderSuccess();
      toast.success(tx.orderPlaced);

      const paymentGateway = res.data?.payment_gateway;
      if (paymentGateway?.mode === "generate_qr" && paymentGateway?.merchant_tran_id) {
        navigate(`/aba-payment/${paymentGateway.merchant_tran_id}`, {
          state: {
            order: res.data?.order,
            paymentTransaction: res.data?.payment_transaction,
            paymentGateway,
          },
        });
        return;
      }

      const simulatorRedirectUrl =
        res.data?.payment_simulator?.redirect_url ||
        (payload.payment_method === "ABA" && res.data?.payment_transaction?.merchant_tran_id
          ? `/payment-simulator/${res.data.payment_transaction.merchant_tran_id}`
          : null);

      if (simulatorRedirectUrl) {
        navigate(simulatorRedirectUrl, {
          state: {
            order: res.data?.order,
            paymentTransaction: res.data?.payment_transaction,
          },
        });
        return;
      }

      navigate("/order-success", { state: res.data?.order });
    } catch (error) {
      playError();

      const failure = error.response?.data;
      if (failure?.code === "checkout_stock_unavailable") {
        setStockIssues(Array.isArray(failure.stock_issues) ? failure.stock_issues : []);
        toast.error(tx.checkoutStockUnavailableSummary);
        return;
      }

      if (error.response?.status === 422 && failure?.error_code === "payway_qr_failed" && failure.order?.id) {
        // Laravel commits the order before contacting PayWay. Treat this as a
        // committed order and resume payment for its existing transaction.
        await axios.delete("/cart").catch(() => {});
        localStorage.removeItem("cart");
        localStorage.removeItem(CHECKOUT_DRAFT_KEY);
        window.dispatchEvent(new Event("cartUpdated"));
        toast.error(t.orderQrFailed);

        const paymentTransaction = failure.payment_transaction || null;
        const merchantTranId = paymentTransaction?.merchant_tran_id;
        if (merchantTranId) {
          navigate(`/aba-payment/${encodeURIComponent(merchantTranId)}`, {
            replace: true,
            state: {
              order: failure.order,
              paymentTransaction,
              paymentGateway: null,
              paywayQrInitializationFailed: true,
            },
          });
        } else {
          navigate(`/orders/${failure.order.id}/detail`, { replace: true });
        }
        return;
      }

      // Keep user-safe client validation messages, but never surface a raw
      // backend exception message for server failures.
      toast.error(error.response?.status && error.response.status < 500
        ? (failure?.message || tx.checkoutFailed)
        : tx.checkoutFailed);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="checkout-page">
      <div className="checkout-page-header">
        <button
          type="button"
          className="checkout-back-button"
          aria-label={t.shippingAddressFlow.back}
          onClick={() => navigate("/cart")}
        >
          <i className="bi bi-arrow-left" aria-hidden="true"></i>
        </button>
        <h1 className="checkout-title">{tx.checkout}</h1>
      </div>

      <div className="checkout-grid">
        <section className="checkout-card">
          <CheckoutSavedAddress book={addressBook} t={t} lang={lang} />

          <div className="checkout-form-section">
            <h2>{t.shippingMethod || tx.shipment}</h2>

            <div className="checkout-2cols">
              <div>
                <div className="shipping-brand-options checkout-shipping-choices" role="group" aria-label={t.shippingMethod || tx.shipment}>
                  {shippingMethodOptions.map((method) => (
                    <label key={method.value} className="shipping-brand-option">
                      <input
                        type="radio"
                        name="shipping_method"
                        checked={shippingMethod === method.value}
                        onChange={() => {
                          updateSelectionField("shipping_method", method.value);
                          setLocationFocusRequest((request) => request + 1);
                        }}
                        onClick={() => {
                          // A checked radio does not emit change when selected again.
                          if (shippingMethod === method.value) {
                            setLocationFocusRequest((request) => request + 1);
                          }
                        }}
                      />
                      <span className="checkout-brand-mark">
                        <img src={method.logo} alt="" aria-hidden="true" />
                      </span>
                      <span className="checkout-brand-copy">
                        <strong>{method.label}</strong>
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <input
                  ref={deliveryLocationRef}
                  className="checkout-carrier-location"
                  aria-label={deliveryLocationPlaceholder}
                  value={form.delivery_location}
                  onChange={(e) => updateField("delivery_location", e.target.value)}
                  placeholder={deliveryLocationPlaceholder}
                />
              </div>
            </div>
          </div>

          <div className="checkout-form-section">
            <textarea
              aria-label={t.deliveryNote || tx.deliveryNote}
              value={form.delivery_note}
              onChange={(e) => updateField("delivery_note", e.target.value)}
              placeholder={t.deliveryNote || tx.deliveryNote}
            />
          </div>
        </section>

        <aside className="checkout-card checkout-order-card">
          <h2>{tx.yourOrder}</h2>

          {stockIssues.length > 0 && (
            <section className="checkout-stock-issues" role="alert" aria-live="assertive">
              <strong>{tx.stockIssueTitle}</strong>
              <ul>
                {stockIssues.map((issue, index) => (
                  <li key={`${issue.product_id}-${issue.variant_id ?? "product"}-${index}`}>
                    {formatStockIssue(issue)}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {cartLoading ? (
            <div className="order-summary-loading" role="status" aria-live="polite">
              <span className="checkout-loading-spinner" aria-hidden="true" />
              {t.loadingCart}
            </div>
          ) : cart.length === 0 ? (
            <div className="order-summary-empty" role="status">{tx.cartEmpty}</div>
          ) : <div className="order-review-table">
            <div className="order-review-head">
              <span>{tx.product}</span>
              <span>{tx.subtotal}</span>
            </div>

            {groupedCart.map((group) => {
              const imageUrl = resolveCartImageUrl(group.product);

              return (
                <div className="order-review-row" key={group.key}>
                  <div className="order-product-summary">
                    <button
                      type="button"
                      className="order-product-thumb"
                      onClick={() => navigate(`/product/${group.product.id}`)}
                      aria-label={group.product.name}
                    >
                      {imageUrl ? (
                        <img src={imageUrl} alt={group.product.name} />
                      ) : (
                        <span>{group.product.name?.charAt(0) || "?"}</span>
                      )}
                    </button>
                    <div className="order-product-copy">
                      <button
                        type="button"
                        className="order-product-link"
                        onClick={() => navigate(`/product/${group.product.id}`)}
                      >
                        {group.product.name}
                      </button>
                      {(group.product.product_code || group.product.productCode) && (
                        <span className="order-product-code">
                          {tx.checkoutProductCode}: {group.product.product_code || group.product.productCode}
                        </span>
                      )}

                      <div className="order-variant-list">
                        {group.items.map((item) => {
                          const itemOptions = getCartItemOptions(item);
                          const stockIssue = getStockIssueForItem(item);
                          const variantSku =
                            item.variant_sku || item.variant?.variant_sku || "";
                          const variantDetails = [
                            itemOptions.color,
                            itemOptions.size ? `${t.variantSize} ${itemOptions.size}` : "",
                          ].filter((value) => String(value || "").trim());
                          const lineSubtotal =
                            Number(item.price || 0) * Number(item.quantity || 0);

                          return (
                            <div className={`order-variant-row${stockIssue ? " has-stock-issue" : ""}`} key={getCartLineKey(item)}>
                              <div className="order-variant-copy">
                                {variantSku && (
                                  <span className="order-variant-sku">
                                    {variantSku}
                                  </span>
                                )}
                                {variantDetails.length > 0 && (
                                  <span className="order-variant-details">
                                    {variantDetails.join(" · ")}
                                  </span>
                                )}
                                {stockIssue && <span className="checkout-stock-issue-hint">{stockIssueShortLabel(stockIssue)}</span>}
                                <b>x {item.quantity}</b>
                              </div>
                              <em>${lineSubtotal.toFixed(2)}</em>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}

            <div className="order-review-line">
              <span>{tx.subtotal}</span>
              <strong>${cartTotal.toFixed(2)}</strong>
            </div>

            {showRepeatCustomerOffer && (
              <div className="order-review-line repeat-offer-line">
                <span>
                  <i className="bi bi-tag" aria-hidden="true"></i>
                  <span className="repeat-offer-label-copy">
                    {t.repeatCustomerOffer}
                    {repeatOfferPurchaseNumber && (
                      <small>
                        {repeatOfferPurchaseNumber === 1 ? tx.repeatOfferFirstPurchase
                          : repeatOfferPurchaseNumber === 2 ? tx.repeatOfferSecondPurchase
                            : repeatOfferPurchaseNumber === 3 ? tx.repeatOfferThirdPurchase
                              : repeatOfferPurchaseNumber === 4 ? tx.repeatOfferFourthPurchase : tx.repeatOfferFifthPlus}
                      </small>
                    )}
                  </span>
                </span>
                <strong role={repeatOfferLoading ? "status" : undefined} aria-live={repeatOfferLoading ? "polite" : undefined} className={repeatOfferAmount > 0 ? "checkout-savings" : undefined}>
                  {repeatOfferLoading ? t.loading : repeatOfferAmount === null
                    ? t.calculatedAtCheckout
                    : repeatOfferAmount > 0
                    ? `-$${repeatOfferAmount.toFixed(2)}`
                    : "$0.00"}
                </strong>
              </div>
            )}

            <div className="order-review-shipment">
              <span>{tx.shipment}</span>
              <div className="order-shipping-options">
                <div className="order-radio-line">
                  <i className="bi bi-truck"></i>
                  <span>
                    {getShippingOptionLabel(activeShippingOption)}
                    <strong>{activeShippingOption.fee === 0
                      ? t.telegramCheckoutFreeShipping
                      : `$${activeShippingOption.fee.toFixed(2)}`}</strong>
                  </span>
                </div>
                <small>
                  {shoeQuantity > 0 ? `${t.shoePairsInCart}: ${shoeQuantity}` : t.deliveryFeeCalculatedByShop}
                </small>
              </div>
            </div>

            <div className="order-review-line">
              <span><i className="bi bi-truck" aria-hidden="true" /> {tx.shipping}<small className="checkout-shipping-carrier">{shippingMethod === "VET" ? t.deliveryCompanyVet : t.deliveryCompanyJnt}</small></span>
              <strong>{!addressReady || !cart.length || !Number.isFinite(shippingFee) ? t.calculatedAtCheckout : shippingFee === 0 ? t.telegramCheckoutFreeShipping : `$${shippingFee.toFixed(2)}`}</strong>
            </div>

            <div className="order-review-line order-review-total">
              <span>{tx.total}</span>
              <strong>${grandTotal.toFixed(2)}</strong>
            </div>
          </div>}

          <div className="payment-method-box">
            <div className="checkout-payment-choices" role="group" aria-label={tx.paymentMethod}>
            {paymentMethods.map((method) => (
              <label key={method.id} className="payment-method-option">
                <input
                  type="radio"
                  name="payment_method"
                  checked={selectedPaymentMethod === method.id}
                  onChange={() => updateSelectionField("payment_method", method.id)}
                />
                <span className="checkout-brand-mark">
                  {method.logo ? (
                    <img src={method.logo} alt="" aria-hidden="true" />
                  ) : (
                    <i className="bi bi-cash-stack" aria-hidden="true"></i>
                  )}
                </span>
                <strong>{method.label}</strong>
              </label>
            ))}
            </div>
            <p className="checkout-payment-description" aria-live="polite">
              {selectedPaymentMethodOption?.description}
            </p>

            <p className="checkout-privacy-note">
              {tx.privacyNote}
            </p>

            <button
              type="button"
              className="place-order-btn"
              onClick={handlePlaceOrder}
              disabled={loading || addressLoading || cartLoading}
            >
              {loading ? tx.placingOrder : tx.placeOrder}
            </button>
          </div>
        </aside>
      </div>
      {addressWarning && <ProfileActionModal
        title={addressWarning === 'error' ? t.shippingAddressFlow.loadFailed
          : addressWarning === 'create' ? t.shippingAddressFlow.required : t.shippingAddressFlow.selectRequired}
        closeLabel={t.close}
        onClose={() => setAddressWarning(null)}
      >
        <div className="customer-password-actions">
          <button type="button" className="account-primary" data-modal-initial onClick={() => {
            setAddressWarning(null);
            if (addressWarning === 'error') addressBook.retry();
            else navigate(addressWarning === 'create' ? '/checkout/shipping-address/new' : '/checkout/shipping-address');
          }}>
            {addressWarning === 'error' ? t.savedAddresses.retry
              : addressWarning === 'create' ? t.shippingAddressFlow.createAction : t.shippingAddressFlow.selectAction}
          </button>
          <button type="button" onClick={() => setAddressWarning(null)}>{t.savedAddresses.cancel}</button>
        </div>
      </ProfileActionModal>}
    </div>
  );
}

export default Checkout;
