// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { toast } from "react-toastify";
import Cart from "./Cart";
import Navbar from "../components/Navbar";
import langData from "../lang";

const { axiosMock, toastMock } = vi.hoisted(() => ({
  axiosMock: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    defaults: { headers: { common: {} } },
  },
  toastMock: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

vi.mock("axios", () => ({ default: axiosMock }));
vi.mock("react-toastify", () => ({ toast: toastMock }));
vi.mock("../components/SoundToggle", () => ({ default: () => null }));
vi.mock("../components/UserAvatar", () => ({ default: () => <span>Avatar</span> }));
vi.mock("../components/ProfilePhotoDialog", () => ({ default: () => null }));
vi.mock("../utils/sounds", () => ({ playSuccess: vi.fn(), playError: vi.fn(), playAddToCart: vi.fn() }));
vi.mock("../utils/notify", () => ({ confirmToast: vi.fn() }));

function Location() {
  const location = useLocation();
  return <p data-testid="location">{location.pathname}</p>;
}

const savedGuestCart = [{ id: 92, name: "Saved Guest Item", price: 12, quantity: 2 }];
const guestVariant = {
  id: 24,
  product_variant_id: 41,
  name: "BBS Brown Shoes",
  product_code: "BBS-SH-002",
  variant_sku: "BBS-SH-002-BROWN-44",
  price: 35,
  stock: 8,
  quantity: 2,
  variant: { variant_sku: "BBS-SH-002-BROWN-44", color: "Brown", size: "44", size_type: "shoe", stock_quantity: 8 },
  options: { color: "Brown", size: "44" },
};

function saveCart(items) {
  localStorage.setItem("cart", JSON.stringify(items));
}

function saveGuestCart() {
  localStorage.setItem("cart", JSON.stringify(savedGuestCart));
}

function renderCart() {
  return render(<MemoryRouter><Cart /></MemoryRouter>);
}

function renderCartWithNavbar() {
  return render(
    <MemoryRouter initialEntries={["/cart"]}>
      <Navbar lang="EN" setLang={() => {}} />
      <Routes>
        <Route path="/cart" element={<Cart />} />
        <Route path="/login" element={<p>Login destination</p>} />
      </Routes>
      <Location />
    </MemoryRouter>
  );
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("lang", "EN");
  axiosMock.get.mockReset();
  axiosMock.post.mockReset();
  axiosMock.put.mockReset();
  axiosMock.delete.mockReset();
  axiosMock.defaults.headers.common = {};
  toast.error.mockReset();
  toast.success.mockReset();
  toast.info.mockReset();
  toast.warning.mockReset();
  axiosMock.get.mockResolvedValue({ data: [] });
  axiosMock.post.mockResolvedValue({ data: {} });
  vi.stubGlobal("innerWidth", 375);
  vi.stubGlobal("scrollY", 0);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("loads the authenticated cart normally", async () => {
  localStorage.setItem("token", "customer-token");
  axiosMock.get.mockResolvedValueOnce({
    data: [{ id: 5, quantity: 1, product: { id: 24, name: "Authenticated Shirt", selling_price: 25 } }],
  });

  renderCart();

  expect(await screen.findByText("Authenticated Shirt")).toBeInTheDocument();
  expect(axiosMock.get).toHaveBeenCalledWith("/cart");
  expect(toast.error).not.toHaveBeenCalled();
});

it("keeps guest cart loading local and does not request the authenticated cart", async () => {
  saveGuestCart();

  renderCart();

  expect(await screen.findByText("Saved Guest Item")).toBeInTheDocument();
  expect(axiosMock.get).not.toHaveBeenCalledWith("/cart");
});

it("shows product code, variant SKU and customer-facing options without a per-item line total", async () => {
  saveCart([guestVariant]);

  renderCart();

  expect(await screen.findByRole("heading", { name: "BBS Brown Shoes" })).toBeInTheDocument();
  expect(screen.getByText("Product Code:", { exact: false })).toBeInTheDocument();
  expect(screen.getByText("BBS-SH-002", { exact: true })).toBeInTheDocument();
  expect(screen.getByText("Variant SKU:", { exact: false })).toBeInTheDocument();
  expect(screen.getByText("BBS-SH-002-BROWN-44", { exact: true })).toBeInTheDocument();
  expect(screen.getByText("Brown · Size 44")).toBeInTheDocument();
  expect(screen.queryByText("shoe", { exact: true })).not.toBeInTheDocument();
  expect(screen.queryByText(langData.EN.lineTotal)).not.toBeInTheDocument();
  expect(within(document.querySelector(".cart-summary-panel")).getByText("$70.00")).toBeInTheDocument();
});

it.each([
  ["EN", "Product Code", "Size"],
  ["KH", "កូដផលិតផល", "ទំហំ"],
  ["CN", "产品代码", "尺码"],
])("localizes Cart product details and price labels in %s", async (locale, productCodeLabel, sizeLabel) => {
  localStorage.setItem("lang", locale);
  saveCart([guestVariant]);

  renderCart();

  expect(await screen.findByText("BBS Brown Shoes")).toBeInTheDocument();
  expect(screen.getByText(new RegExp(productCodeLabel))).toBeInTheDocument();
  expect(screen.getByText(langData[locale].variantSku, { exact: false })).toBeInTheDocument();
  expect(screen.getByText(`Brown · ${sizeLabel} 44`)).toBeInTheDocument();
  expect(screen.getByText(langData[locale].unitPrice)).toBeInTheDocument();
  expect(screen.queryByText(langData[locale].lineTotal)).not.toBeInTheDocument();
});

it("keeps variants grouped under their product while preserving the summary subtotal", async () => {
  saveCart([
    guestVariant,
    { ...guestVariant, product_variant_id: 42, variant_sku: "BBS-SH-002-BLACK-42", variant: { variant_sku: "BBS-SH-002-BLACK-42", color: "Black", size: "42", size_type: "shoe", stock_quantity: 5 }, options: { color: "Black", size: "42" }, quantity: 1 },
  ]);

  const { container } = renderCart();

  expect(await screen.findAllByRole("heading", { name: "BBS Brown Shoes" })).toHaveLength(1);
  expect(screen.getByText("BBS-SH-002-BLACK-42", { exact: true })).toBeInTheDocument();
  expect(container.querySelectorAll(".cart-variant-row")).toHaveLength(2);
  expect(screen.queryByText(langData.EN.lineTotal)).not.toBeInTheDocument();
  expect(within(container.querySelector(".cart-summary-panel")).getByText("$105.00")).toBeInTheDocument();
});

it("preserves guest quantity stepper and remove behavior", async () => {
  saveCart([guestVariant]);
  const { container } = renderCart();

  await screen.findByText("BBS Brown Shoes");
  const increase = screen.getByRole("button", { name: /Increase quantity:/ });
  fireEvent.click(increase);
  expect(container.querySelector(".cart-quantity-stepper > span")).toHaveTextContent("3");
  expect(JSON.parse(localStorage.getItem("cart"))[0].quantity).toBe(3);

  fireEvent.click(screen.getByRole("button", { name: /Decrease quantity:/ }));
  expect(container.querySelector(".cart-quantity-stepper > span")).toHaveTextContent("2");
  fireEvent.click(screen.getByRole("button", { name: /Remove:/ }));
  expect(await screen.findByText("Your cart is empty")).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem("cart"))).toEqual([]);
  expect(toast.success).toHaveBeenCalledWith("Item removed from cart");
});

it("refreshes the authenticated navbar only after the quantity update succeeds", async () => {
  localStorage.setItem("token", "customer-token");
  let finishUpdate;
  let mutationSaved = false;
  const refreshEvents = [];
  const initialLine = { id: 41, quantity: 2, product: { id: 24, name: "Authenticated Shirt", selling_price: 25, stock: 8 } };
  axiosMock.get.mockImplementation(url => Promise.resolve({ data: url === "/cart"
    ? [{ ...initialLine, quantity: mutationSaved ? 3 : 2 }]
    : [] }));
  axiosMock.put.mockImplementation(() => new Promise(resolve => {
    finishUpdate = () => {
      mutationSaved = true;
      resolve({ data: {} });
    };
  }));
  const recordRefresh = () => refreshEvents.push(mutationSaved);
  window.addEventListener("cartUpdated", recordRefresh);

  try {
    const { container } = renderCartWithNavbar();
    await screen.findByText("Authenticated Shirt");
    await waitFor(() => expect(container.querySelector(".main-mobile-cart b")).toHaveTextContent("2"));
    fireEvent.click(screen.getByRole("button", { name: /Increase quantity:/ }));

    expect(container.querySelector(".cart-quantity-stepper > span")).toHaveTextContent("3");
    expect(refreshEvents).toEqual([]);

    await act(async () => finishUpdate());
    await waitFor(() => expect(container.querySelector(".main-mobile-cart b")).toHaveTextContent("3"));
    expect(refreshEvents).toEqual([true]);
  } finally {
    window.removeEventListener("cartUpdated", recordRefresh);
  }
});

it("shows a loading status until the authenticated cart response arrives", async () => {
  localStorage.setItem("token", "customer-token");
  let resolveCart;
  axiosMock.get.mockImplementationOnce(() => new Promise((resolve) => { resolveCart = resolve; }));

  renderCart();

  expect(await screen.findByRole("status")).toHaveTextContent("Loading cart...");
  expect(screen.queryByText("Your cart is empty")).not.toBeInTheDocument();
  await act(async () => resolveCart({ data: [{ id: 8, quantity: 1, product: { id: 24, name: "Loaded Product", selling_price: 20 } }] }));
  expect(await screen.findByText("Loaded Product")).toBeInTheDocument();
});

it("renders a localized empty state with a continue-shopping link in EN, KH and CN", async () => {
  const emptyLabels = {
    EN: "Your cart is empty",
    KH: "កន្ត្រករបស់អ្នកទទេ",
    CN: "您的购物车是空的",
  };
  const continueShopping = {
    EN: "Continue Shopping",
    KH: "បន្តទិញទំនិញ",
    CN: "继续购物",
  };

  for (const locale of ["EN", "KH", "CN"]) {
    cleanup();
    localStorage.setItem("lang", locale);
    saveCart([]);
    renderCart();
    expect(await screen.findByText(emptyLabels[locale])).toBeInTheDocument();
    expect(screen.getByText(continueShopping[locale]).closest("a")).toHaveAttribute("href", "/home");
  }
});

it("keeps the guest checkout redirect to Login", async () => {
  saveCart([guestVariant]);
  const { container } = renderCartWithNavbar();
  await screen.findByText("BBS Brown Shoes");

  fireEvent.click(container.querySelector(".cart-desktop-checkout"));

  expect(await screen.findByText("Login destination")).toBeInTheDocument();
  expect(screen.getByTestId("location")).toHaveTextContent("/login");
});

it("still reports a genuine cart load failure while the same customer remains authenticated", async () => {
  localStorage.setItem("token", "customer-token");
  saveGuestCart();
  const consoleLog = vi.spyOn(console, "log").mockImplementation(() => {});
  axiosMock.get.mockRejectedValueOnce({ response: { status: 503, data: { message: "Service unavailable" } } });

  renderCart();

  expect(await screen.findByText("Saved Guest Item")).toBeInTheDocument();
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to load cart"));
  expect(consoleLog).toHaveBeenCalledWith({ message: "Service unavailable" });
});

it("clears auth on logout, preserves the guest cart, and ignores an old cart request failure", async () => {
  localStorage.setItem("token", "customer-token");
  localStorage.setItem("user", JSON.stringify({ role: "customer", name: "Customer" }));
  saveGuestCart();
  const pendingCartRejectors = [];
  axiosMock.get.mockImplementation((url) => {
    if (url === "/cart") {
      return new Promise((resolve, reject) => pendingCartRejectors.push(reject));
    }
    return Promise.resolve({ data: [] });
  });

  const { container } = renderCartWithNavbar();
  await waitFor(() => expect(pendingCartRejectors).toHaveLength(2));

  fireEvent.click(container.querySelector(".menu-btn"));
  const logoutButton = await screen.findByRole("button", { name: "Logout" });
  fireEvent.click(logoutButton);
  const dialog = await screen.findByRole("dialog", { name: "Confirm Logout" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Logout" }));

  expect(await screen.findByText("Login destination")).toBeInTheDocument();
  expect(axiosMock.post).toHaveBeenCalledWith("/logout", {}, expect.objectContaining({
    headers: { Authorization: "Bearer customer-token" },
  }));
  expect(localStorage.getItem("token")).toBeNull();
  expect(localStorage.getItem("user")).toBeNull();
  expect(localStorage.getItem("cart")).toBe(JSON.stringify(savedGuestCart));
  expect(axiosMock.get.mock.calls.filter(([url]) => url === "/cart")).toHaveLength(2);

  await act(async () => {
    pendingCartRejectors.forEach((reject) => reject({ response: { status: 401 } }));
  });
  expect(toast.error).not.toHaveBeenCalled();
});
