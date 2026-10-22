// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import axios from "axios";
import App from "../App";
import langData from "../lang";

vi.mock("axios", () => ({ default: {
  get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn(),
  defaults: { headers: { common: {} } },
} }));
vi.mock("../components/Navbar", () => ({ default: () => <nav>Website navigation</nav> }));
vi.mock("../components/Footer", () => ({ default: () => <footer>Website footer</footer> }));
vi.mock("../layouts/AdminLayout", () => ({ default: ({ children }) => <main>{children}</main> }));
vi.mock("./TelegramEntryRoute", () => ({ default: () => <p>Telegram entry</p> }));
vi.mock("./Login", () => ({ default: () => <p>Login destination</p> }));
vi.mock("./OrderHistory", () => ({ default: () => <p>Staff orders destination</p> }));
vi.mock("../ProductAdmin", () => ({ default: ({ mode, formPage }) => <p>{formPage ? "Edit product destination" : mode === "admin" ? "Admin products destination" : "Customer shop destination"}</p> }));
vi.mock("../components/ProductVariantManager", () => ({ default: ({ product }) => <p>Variant manager for product {product.id}</p> }));

const product = {
  id: 51, name: "Travel Jacket", product_code: "JACKET-51", selling_price: "28.00", stock: 45,
  image_url: "/jacket.jpg", category: { id: 2, name: "Clothes" },
  variants: [{ id: 101, color: "Black", size: "M", stock_quantity: 200 }],
};
beforeEach(() => {
  localStorage.setItem("lang", "EN");
  window.history.replaceState({}, "", "/admin/products/51/variants");
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  window.history.replaceState({}, "", "/");
  vi.resetAllMocks();
  axios.defaults.headers.common = {};
});

function signedIn(role, lang = "EN") {
  const user = { id: 4, role };
  localStorage.setItem("token", "test-token");
  localStorage.setItem("user", JSON.stringify(user));
  localStorage.setItem("lang", lang);
  axios.get.mockImplementation(url => {
    if (url === "/me") return Promise.resolve({ data: user });
    if (url === "/products/51") return Promise.resolve({ data: product });
    return Promise.reject(new Error(`Unexpected test GET: ${url}`));
  });
}

function expectNoWrites() {
  for (const method of ["post", "put", "delete"]) expect(axios[method]).not.toHaveBeenCalled();
}

it.each(["EN", "KH", "CN"])("loads the real Admin product-variant route directly in %s", async lang => {
  signedIn("admin", lang);
  render(<App />);
  expect(await screen.findByText("Variant manager for product 51")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: langData[lang].manageVariants })).toBeInTheDocument();
  expect(screen.getByText(product.name)).toBeInTheDocument();
  expect(screen.getByText(product.product_code)).toBeInTheDocument();
  expect(screen.getByRole("img", { name: product.name })).toHaveAttribute("src", product.image_url);
  expect(screen.getByRole("button", { name: langData[lang].backToProducts })).toBeEnabled();
  expect(screen.getByRole("button", { name: langData[lang].editProduct })).toBeEnabled();
  expect(axios.get).toHaveBeenCalledWith("/me");
  expect(axios.get).toHaveBeenCalledWith("/products/51");
  expect(window.location.pathname).toBe("/admin/products/51/variants");
  expectNoWrites();
});

it("reloads authoritative product context when the same direct URL is opened again", async () => {
  signedIn("admin");
  const first = render(<App />);
  await screen.findByText("Variant manager for product 51");
  first.unmount();
  axios.get.mockClear();
  render(<App />);
  expect(await screen.findByText("Variant manager for product 51")).toBeInTheDocument();
  expect(axios.get).toHaveBeenCalledWith("/me");
  expect(axios.get).toHaveBeenCalledWith("/products/51");
  expectNoWrites();
});

it.each([
  ["backToProducts", "Admin products destination", "/admin/products"],
  ["editProduct", "Edit product destination", "/admin/products/51/edit"],
])("keeps %s navigation within the Admin routes", async (labelKey, destination, pathname) => {
  signedIn("admin");
  render(<App />);
  await screen.findByText("Variant manager for product 51");
  fireEvent.click(screen.getByRole("button", { name: langData.EN[labelKey] }));
  expect(await screen.findByText(destination)).toBeInTheDocument();
  expect(window.location.pathname).toBe(pathname);
  expectNoWrites();
});

it("redirects guests before fetching product metadata", async () => {
  render(<App />);
  expect(await screen.findByText("Login destination")).toBeInTheDocument();
  expect(window.location.pathname).toBe("/login");
  expect(axios.get).not.toHaveBeenCalled();
  expect(screen.queryByText("Variant manager for product 51")).not.toBeInTheDocument();
  expectNoWrites();
});

it.each([
  ["staff", "Staff orders destination", "/admin/orders"],
  ["customer", "Customer shop destination", "/home"],
])("rejects a verified %s without fetching product metadata", async (role, destination, pathname) => {
  signedIn(role);
  render(<App />);
  expect(await screen.findByText(destination)).toBeInTheDocument();
  expect(window.location.pathname).toBe(pathname);
  expect(axios.get).toHaveBeenCalledWith("/me");
  expect(axios.get).not.toHaveBeenCalledWith("/products/51");
  expect(screen.queryByText("Variant manager for product 51")).not.toBeInTheDocument();
  expectNoWrites();
});

it("rejects an expired Admin session through the existing authentication guard", async () => {
  signedIn("admin");
  axios.get.mockRejectedValue({ response: { status: 401 } });
  render(<App />);
  expect(await screen.findByText("Login destination")).toBeInTheDocument();
  await waitFor(() => expect(localStorage.getItem("token")).toBeNull());
  expect(localStorage.getItem("user")).toBeNull();
  expect(axios.get).not.toHaveBeenCalledWith("/products/51");
  expectNoWrites();
});
