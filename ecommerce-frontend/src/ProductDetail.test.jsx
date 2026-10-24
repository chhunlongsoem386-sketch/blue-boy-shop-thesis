// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import axios from "axios";
import ProductDetail from "./ProductDetail";
import langData from "./lang";

vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock("./utils/notify", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

beforeEach(() => {
  vi.stubGlobal("matchMedia", vi.fn(() => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })));
  vi.stubGlobal("IntersectionObserver", class {
    observe() {}
    disconnect() {}
  });
  axios.post.mockResolvedValue({ data: {} });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function freeze(value) {
  Object.values(value).forEach((entry) => {
    if (entry && typeof entry === "object") freeze(entry);
  });
  return Object.freeze(value);
}

function productWith(variants) {
  return freeze({
    id: 7,
    name: "Legacy jeans",
    category_id: 1,
    selling_price: 99,
    stock: 99,
    variants,
  });
}

function blackVariants(secondColor = "Black") {
  return [
    { id: 101, is_active: true, color: "BLACK", size: "29", selling_price: 19, stock_quantity: 3, sort_order: 0 },
    { id: 102, is_active: true, color: secondColor, size: "30", selling_price: 24, stock_quantity: 12, sort_order: 1 },
  ];
}

async function setup(product, lang = "EN") {
  axios.get.mockImplementation((url) => Promise.resolve({ data: url === "/products/7" ? product : [] }));
  render(
    <MemoryRouter initialEntries={["/product/7"]}>
      <Routes>
        <Route path="/product/:id" element={<ProductDetail lang={lang} />} />
      </Routes>
    </MemoryRouter>
  );
  await screen.findByRole("heading", { name: product.name });
}

function displayedColors() {
  return Array.from(document.querySelectorAll(".product-color-chip > span:last-of-type"), (node) => node.textContent);
}

function displayedSizes() {
  return Array.from(document.querySelectorAll(".product-chip-options button:not(.product-color-chip) > span"), (node) => node.textContent);
}

function expectUnitPrice(price) {
  expect(document.querySelector(".product-detail-price")).toHaveTextContent(`$${price.toFixed(2)}`);
}

it.each(["EN", "KH", "CN"])("shows the localized no-review state without implying a score or sales count (%s)", async lang => {
  await setup(productWith([]), lang);

  const metadata = document.querySelector(".product-rating-meta");
  expect(metadata).toHaveTextContent(langData[lang].noReviews);
  expect(metadata.querySelector(".product-stars")).not.toBeInTheDocument();
  expect(metadata).not.toHaveTextContent("(0)");
  expect(metadata).not.toHaveTextContent(langData[lang].orders);

  const reviewsTab = screen.getByRole("button", { name: langData[lang].reviews });
  fireEvent.click(reviewsTab);
  expect(reviewsTab).toHaveAttribute("aria-pressed", "true");
  expect(screen.getAllByText(langData[lang].noReviews)).toHaveLength(2);
});

async function addToCart() {
  fireEvent.click(screen.getByRole("button", { name: "Add to Cart" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Add to Cart" })).toBeEnabled());
}

describe("website normalized variant colors", () => {
  it("renders named colors with shared visual swatches without changing their labels", async () => {
    await setup(productWith(["Black", "White", "Burgundy", "Navy Blue"].map((color, index) => ({
      id: 700 + index, is_active: true, color, size: "M", stock_quantity: 5, selling_price: 25,
    }))));

    const expected = { Black: "#111111", White: "#FFFFFF", Burgundy: "#800020", "Navy Blue": "#0B1F3A" };
    for (const [name, swatch] of Object.entries(expected)) {
      const button = screen.getByRole("button", { name });
      expect(button.querySelector(".product-color-dot")).toHaveStyle({ backgroundColor: swatch });
      expect(button).toHaveTextContent(name);
    }
  });

  it.each(["Black", "black", " Black "])("groups BLACK and %s while keeping each size's actual price, stock and guest cart data", async (secondColor) => {
    const product = productWith(blackVariants(secondColor));
    const originalProduct = JSON.stringify(product);
    const historicalCartLine = { id: 90, product_variant_id: 900, quantity: 1, options: { color: "OLD RAW COLOR", size: "39" } };
    localStorage.setItem("cart", JSON.stringify([historicalCartLine]));
    await setup(product);

    expect(displayedColors()).toEqual(["Black"]);
    expect(screen.getByRole("button", { name: "Black" })).toHaveClass("active");
    expect(screen.getByRole("button", { name: "29" })).toHaveClass("active");
    expect(screen.getByRole("button", { name: "30" })).toBeEnabled();
    expectUnitPrice(19);
    const increase = screen.getByRole("button", { name: "Increase quantity" });
    fireEvent.click(increase);
    fireEvent.click(increase);
    expect(increase).toBeDisabled();
    await addToCart();

    fireEvent.click(screen.getByRole("button", { name: "30" }));
    expect(screen.getByRole("button", { name: "30" })).toHaveClass("active");
    expectUnitPrice(24);
    for (let count = 1; count < 12; count += 1) fireEvent.click(increase);
    expect(increase).toBeDisabled();
    await addToCart();

    const cart = JSON.parse(localStorage.getItem("cart"));
    expect(cart).toHaveLength(3);
    expect(cart[0]).toEqual(historicalCartLine);
    expect(cart[1]).toMatchObject({
      product_variant_id: 101, price: 19, stock: 3, quantity: 3,
      variant: product.variants[0], options: { variantId: 101, color: "BLACK", size: "29" },
    });
    expect(cart[2]).toMatchObject({
      product_variant_id: 102, price: 24, stock: 12, quantity: 12,
      variant: product.variants[1], options: { variantId: 102, color: secondColor, size: "30" },
    });
    expect(JSON.stringify(product)).toBe(originalProduct);
    expect(axios.post).not.toHaveBeenCalled();
  });

  it("shows Black and Blue in existing order, matches both Black sizes, and sends real IDs and raw options to the cart API", async () => {
    localStorage.setItem("token", "existing-website-session");
    const product = productWith([
      ...blackVariants("black"),
      { id: 103, is_active: true, color: " Blue ", size: "39", selling_price: 31, stock_quantity: 5, sort_order: 2 },
      { id: 104, is_active: false, color: "Hidden", size: "40", stock_quantity: 5 },
    ]);
    await setup(product);
    expect(displayedColors()).toEqual(["Black", "Blue"]);

    for (const variant of product.variants.slice(0, 3)) {
      fireEvent.click(screen.getByRole("button", { name: variant.id === 103 ? "Blue" : "Black" }));
      fireEvent.click(screen.getByRole("button", { name: variant.size }));
      expectUnitPrice(variant.selling_price);
      await addToCart();
      expect(axios.post).toHaveBeenLastCalledWith("/cart/add", {
        product_id: 7,
        product_variant_id: variant.id,
        quantity: 1,
        options: { variantId: variant.id, color: variant.color, size: variant.size, storage: "", ram: "", screenSize: "" },
      });
    }
    expect(screen.queryByRole("button", { name: "29" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "30" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "39" })).toHaveClass("active");
    expect(localStorage.getItem("token")).toBe("existing-website-session");
  });

  it.each([" ខ្មៅ ", " 黑色 "])("preserves the non-Latin label %s and combines trimmed matches", async (color) => {
    await setup(productWith([
      { id: 201, color, size: "29", selling_price: 15, stock_quantity: 3 },
      { id: 202, color: color.trim(), size: "30", selling_price: 18, stock_quantity: 5 },
    ]));
    expect(displayedColors()).toEqual([color.trim()]);
    fireEvent.click(screen.getByRole("button", { name: "30" }));
    expectUnitPrice(18);
    await addToCart();
    expect(JSON.parse(localStorage.getItem("cart"))[0]).toMatchObject({
      product_variant_id: 202, options: { color: color.trim(), size: "30" },
    });
  });

  it("keeps size-only variants with null colors selectable without inventing color labels", async () => {
    await setup(productWith([
      { id: 301, color: null, size: "29", selling_price: 15, stock_quantity: 3 },
      { id: 302, color: null, size: "30", selling_price: 18, stock_quantity: 5 },
    ]));
    expect(displayedColors()).toEqual([]);
    expect(screen.queryByText(/^(Null|None)$/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "30" }));
    expectUnitPrice(18);
    await addToCart();
    expect(JSON.parse(localStorage.getItem("cart"))[0]).toMatchObject({
      product_variant_id: 302, variant: { color: null }, options: { color: "", size: "30" },
    });
  });

  it("preserves raw selected-color cart fallback for mixed null-color wildcard variants", async () => {
    localStorage.setItem("token", "existing-website-session");
    const product = productWith([
      { id: 601, color: "BLACK", size: "29", selling_price: 19, stock_quantity: 3, sort_order: 20 },
      { id: 602, color: null, size: "29", selling_price: 12, stock_quantity: 4, sort_order: 0 },
      { id: 603, color: " BLACK ", size: "30", selling_price: 24, stock_quantity: 12, sort_order: 10 },
      { id: 604, color: null, size: "30", selling_price: 15, stock_quantity: 6, sort_order: 0 },
    ]);
    await setup(product);
    expect(displayedColors()).toEqual(["Black"]);
    expect(screen.getByRole("button", { name: "Black" })).toHaveClass("active");
    expectUnitPrice(12);
    await addToCart();
    expect(axios.post).toHaveBeenLastCalledWith("/cart/add", {
      product_id: 7,
      product_variant_id: 602,
      quantity: 1,
      options: { variantId: 602, color: "BLACK", size: "29", storage: "", ram: "", screenSize: "" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Black" }));
    expect(screen.getByRole("button", { name: "30" })).toHaveClass("active");
    expectUnitPrice(15);
    await addToCart();
    expect(axios.post).toHaveBeenLastCalledWith("/cart/add", {
      product_id: 7,
      product_variant_id: 604,
      quantity: 1,
      options: { variantId: 604, color: " BLACK ", size: "30", storage: "", ram: "", screenSize: "" },
    });
  });

  it("resolves legacy duplicate combinations to the first active variant in existing sort order without aggregating stock", async () => {
    const product = productWith([
      { id: 401, color: "BLACK", size: "29", selling_price: 40, stock_quantity: 12, sort_order: 20 },
      { id: 402, is_active: false, color: "Black", size: "29", selling_price: 1, stock_quantity: 99, sort_order: 0 },
      { id: 403, color: " black ", size: "29", selling_price: 21, stock_quantity: 3, sort_order: 10 },
      { id: 404, color: "Black", size: "29", selling_price: 25, stock_quantity: 9, sort_order: 10 },
    ]);
    const originalProduct = JSON.stringify(product);
    await setup(product);
    expect(displayedColors()).toEqual(["Black"]);
    expect(screen.getAllByRole("button", { name: "29" })).toHaveLength(1);
    expectUnitPrice(21);
    const increase = screen.getByRole("button", { name: "Increase quantity" });
    fireEvent.click(increase);
    fireEvent.click(increase);
    expect(increase).toBeDisabled();
    await addToCart();
    expect(JSON.parse(localStorage.getItem("cart"))[0]).toMatchObject({
      product_variant_id: 403, price: 21, stock: 3, quantity: 3,
      variant: product.variants[2], options: { variantId: 403, color: " black ", size: "29" },
    });
    expect(JSON.stringify(product)).toBe(originalProduct);
  });

  it("keeps an out-of-stock first duplicate authoritative instead of borrowing the later duplicate's stock", async () => {
    await setup(productWith([
      { id: 501, color: "BLACK", size: "29", selling_price: 19, stock_quantity: 0, sort_order: 0 },
      { id: 502, color: "black", size: "29", selling_price: 24, stock_quantity: 12, sort_order: 1 },
    ]));
    expectUnitPrice(19);
    expect(document.querySelector(".product-primary-cta")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Increase quantity" })).toBeDisabled();
    expect(localStorage.getItem("cart")).toBeNull();
  });
});

describe("website semantic variant size options", () => {
  it.each([
    [["40", "29", "30", "39"], ["29", "30", "39", "40"]],
    [["7", "10", "8", "9"], ["7", "8", "9", "10"]],
    [["10", "8", "9"], ["8", "9", "10"]],
    [["38", "39.5", "39", "40"], ["38", "39", "39.5", "40"]],
    [["38.5", "40", "38", "39"], ["38", "38.5", "39", "40"]],
    [["XL", "S", "XXL", "M", "XS", "L"], ["XS", "S", "M", "L", "XL", "XXL"]],
    [
      ["5XL", "3XL", "xxl", "XL", "l", "M", "s", "XS", "2XS", "XXXS", "4XL"],
      ["XXXS", "2XS", "XS", "s", "M", "l", "XL", "xxl", "3XL", "4XL", "5XL"],
    ],
  ])("renders semantic size order for %j without changing initial selection or labels", async (sizes, expected) => {
    const product = productWith(sizes.map((size, index) => ({
      id: 700 + index, color: "Black", size, selling_price: 20 + index,
      stock_quantity: 5, is_active: true, sort_order: index,
    })));
    const original = JSON.stringify(product);
    await setup(product);

    expect(displayedSizes()).toEqual(expected);
    expect(screen.getByRole("button", { name: sizes[0], exact: true })).toHaveClass("active");
    expectUnitPrice(20);
    expect(JSON.stringify(product)).toBe(original);
  });

  it("sorts custom sizes naturally while preserving their English, Khmer and Chinese values", async () => {
    const sizes = ["Custom 10", "Custom 2", "ទំហំ 10", "ទំហំ 2", "自定 10", "自定 2"];
    await setup(productWith(sizes.map((size, index) => ({
      id: 800 + index, color: null, size, selling_price: 20,
      stock_quantity: 5, is_active: true, sort_order: index,
    }))));

    const rendered = displayedSizes();
    expect(rendered).toHaveLength(sizes.length);
    expect(new Set(rendered)).toEqual(new Set(sizes));
    for (const label of ["Custom", "ទំហំ", "自定"]) {
      expect(rendered.indexOf(`${label} 2`)).toBeLessThan(rendered.indexOf(`${label} 10`));
    }
    expect(displayedColors()).toEqual([]);
  });

  it("orders 29, 39, 30 as 29, 30, 39 and keeps color filtering and actual variant cart data", async () => {
    localStorage.setItem("token", "existing-website-session");
    const product = productWith([
      { id: 901, color: "BLACK", size: "29", selling_price: 19, stock_quantity: 3, sort_order: 0 },
      { id: 902, color: "Black", size: "39", selling_price: 39, stock_quantity: 0, sort_order: 1 },
      { id: 903, color: " black ", size: "30", selling_price: 24, stock_quantity: 2, sort_order: 2 },
      { id: 904, color: " Blue ", size: "50", selling_price: 31, stock_quantity: 5, sort_order: 3 },
      { id: 905, color: "blue", size: "40", selling_price: 32, stock_quantity: 5, sort_order: 4 },
      { id: 906, color: "Black", size: "28", selling_price: 10, stock_quantity: 5, is_active: false, sort_order: -1 },
    ]);
    const original = JSON.stringify(product);
    await setup(product);

    expect(displayedColors()).toEqual(["Black", "Blue"]);
    expect(displayedSizes()).toEqual(["29", "30", "39"]);
    expect(screen.getByRole("button", { name: "29", exact: true })).toHaveClass("active");
    expect(screen.getByRole("button", { name: /39/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "30", exact: true }));
    expectUnitPrice(24);
    const increase = screen.getByRole("button", { name: "Increase quantity" });
    fireEvent.click(increase);
    expect(increase).toBeDisabled();
    await addToCart();
    expect(axios.post).toHaveBeenCalledExactlyOnceWith("/cart/add", {
      product_id: 7,
      product_variant_id: 903,
      quantity: 2,
      options: { variantId: 903, color: " black ", size: "30", storage: "", ram: "", screenSize: "" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Blue", exact: true }));
    expect(displayedSizes()).toEqual(["40", "50"]);
    // Color selection still chooses the existing first available real variant.
    expect(screen.getByRole("button", { name: "50", exact: true })).toHaveClass("active");
    expectUnitPrice(31);
    expect(displayedColors()).toEqual(["Black", "Blue"]);
    expect(JSON.stringify(product)).toBe(original);
    expect(localStorage.getItem("token")).toBe("existing-website-session");
  });
});

describe("product detail presentation states", () => {
  it.each([
    [4, 4],
    [6, 5],
  ])("does not show a stock-status badge for quantity %i and threshold %i", async (stock, threshold) => {
    await setup(productWith([{
      id: 1101, color: "Brown", size: "39", size_type: "shoe", selling_price: 32,
      stock_quantity: stock, low_stock_threshold: threshold,
    }]));

    expect(screen.getByRole("button", { name: /^Brown/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^39/ })).toHaveAttribute("aria-pressed", "true");
    expect(document.querySelector(".product-stock-message")).toBeNull();
    expect(screen.queryByText("In Stock")).not.toBeInTheDocument();
    expect(screen.queryByText("Low Stock")).not.toBeInTheDocument();
    expect(screen.queryByText(/^shoe$/i)).not.toBeInTheDocument();
    expect(screen.queryByText("shoe", { exact: true })).not.toBeInTheDocument();
  });

  it("hides stock-status presentation while retaining the out-of-stock purchase restriction", async () => {
    await setup(freeze({ ...productWith([]), stock: 0 }));
    expect(document.querySelector(".product-stock-message")).toBeNull();
    expect(screen.queryByText("In Stock")).not.toBeInTheDocument();
    expect(screen.queryByText("Low Stock")).not.toBeInTheDocument();
    expect(document.querySelector(".product-primary-cta")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Increase quantity" })).toBeDisabled();
  });

  it("keeps gallery selection accessible and updates the selected image when a thumbnail is pressed", async () => {
    const product = freeze({
      ...productWith([{ id: 1201, stock_quantity: 4, selling_price: 20 }]),
      image_url: "/main.jpg",
      detail_image_1_url: "/detail.jpg",
    });
    await setup(product);

    const thumbnails = document.querySelectorAll(".product-detail-thumbs button");
    expect(thumbnails).toHaveLength(2);
    expect(thumbnails[0]).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(thumbnails[1]);
    expect(thumbnails[1]).toHaveAttribute("aria-pressed", "true");
    expect(document.querySelector(".product-detail-image-card img")).toHaveAttribute("src", "/detail.jpg");
  });

  it("reuses Home product-card styling for related products without changing recommendation order", async () => {
    const current = freeze({
      ...productWith([]),
      category_id: 1,
      category: { name: "Clothing" },
      image_url: "/current.jpg",
    });
    const related = {
      id: 8, category_id: 1, is_active: true, name: "Related shirt", image_url: "/related.jpg", selling_price: 24,
    };
    axios.get.mockImplementation(url => Promise.resolve({ data: url === "/products/7" ? current : [related] }));
    render(
      <MemoryRouter initialEntries={["/product/7"]}>
        <Routes><Route path="/product/:id" element={<ProductDetail lang="EN" />} /></Routes>
      </MemoryRouter>
    );

    const relatedLink = await screen.findByRole("link", { name: /Related shirt/ });
    expect(relatedLink).toHaveClass("product-similar-tile", "shop-product-tile");
    expect(relatedLink.querySelector(".shop-product-image-wrap img")).toHaveAttribute("src", "/related.jpg");
    expect(relatedLink.querySelector(".shop-product-name")).toHaveTextContent("Related shirt");
    expect(relatedLink.querySelector(".shop-product-price")).toHaveTextContent("$24.00");
  });
});
