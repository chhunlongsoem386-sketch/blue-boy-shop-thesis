// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import axios from "axios";
import { confirmToast } from "../utils/notify";
import AdminCategories from "./AdminCategories";
import langData from "../lang";

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("react-router-dom", () => ({ useNavigate: () => navigate }));
vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("../utils/notify", () => ({ confirmToast: vi.fn() }));
vi.mock("../utils/sounds", () => ({ playSuccess: vi.fn(), playError: vi.fn() }));

const categories = [
  { id: 1, name: "Alpha", description: "First category", image_url: "/alpha.jpg" },
  { id: 2, name: "Beta", description: "Second category" },
  { id: 3, name: "Gamma", description: "" },
];
const products = [
  { id: 11, name: "Shirt", category_id: 1, product_code: "SH-11", stock: 3, selling_price: 20, is_active: true },
  { id: 12, name: "Bag", category_id: 2, product_code: "BG-12", stock: 0, selling_price: 30, is_active: false },
];
const t = langData.EN;
const categoryTable = () => document.querySelector(".admin-categories-table");
const categoryRow = name => within(categoryTable()).getByText(name).closest("tr");
const productPanel = () => document.querySelector(".admin-category-products-panel");
const start = async (lang = "EN") => {
  render(<AdminCategories lang={lang} />);
  await screen.findByRole("heading", { name: "Alpha" });
};
beforeEach(() => {
  axios.get.mockImplementation(async url => ({ data: url === "/categories" ? categories : products }));
  axios.post.mockResolvedValue({ data: {} });
  axios.delete.mockResolvedValue({ data: {} });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it.each(["EN", "KH", "CN"])("uses shared compact metrics and removes only redundant copy in %s", async lang => {
  const tx = langData[lang];
  await start(lang);
  expect(screen.queryByText(tx.categoryCmsDescription)).not.toBeInTheDocument();
  expect(document.querySelector(".admin-categories-filter-panel .admin-panel-kicker")).toBeNull();
  expect(screen.queryByText(tx.productsByCategory)).not.toBeInTheDocument();
  expect(screen.queryByText(tx.productsByCategoryHelp)).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: tx.adminProductsSearchFilters })).toBeInTheDocument();
  const metrics = document.querySelectorAll(".admin-categories-summary-grid .admin-stat-card.admin-compact-metric");
  expect(metrics).toHaveLength(3);
  expect([...metrics].map(card => card.querySelector("h3").textContent)).toEqual(["3", "2", "1"]);
  expect([...metrics].map(card => card.querySelector(".small").textContent)).toEqual([tx.totalCategories, tx.categoriesWithProducts, tx.emptyCategories]);
  expect(screen.getByRole("button", { name: tx.createCategoryAction })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: tx.refreshData })).toBeInTheDocument();
  expect(axios.get.mock.calls).toEqual([["/categories"], ["/products"]]);
});

it("preserves category search, status, sorting and Clear Filters", async () => {
  await start();
  const toolbar = within(document.querySelector(".admin-categories-filter-panel"));
  const names = () => [...categoryTable().querySelectorAll(".admin-category-identity strong")].map(node => node.textContent);
  const [status, sort] = toolbar.getAllByRole("combobox");
  expect(names()).toEqual(["Gamma", "Beta", "Alpha"]);
  fireEvent.change(toolbar.getByRole("searchbox"), { target: { value: "beta" } });
  expect(names()).toEqual(["Beta"]);
  fireEvent.click(toolbar.getByRole("button", { name: t.clearFilters }));
  fireEvent.change(status, { target: { value: "empty" } });
  expect(names()).toEqual(["Gamma"]);
  fireEvent.change(status, { target: { value: "has-products" } });
  expect(names()).toEqual(["Beta", "Alpha"]);
  fireEvent.change(sort, { target: { value: "name-asc" } });
  expect(names()).toEqual(["Alpha", "Beta"]);
  fireEvent.click(toolbar.getByRole("button", { name: t.clearFilters }));
  expect(names()).toEqual(["Gamma", "Beta", "Alpha"]);
  expect(axios.get).toHaveBeenCalledTimes(2);
});

it("preserves category selection, product search and product edit/view destinations", async () => {
  await start();
  fireEvent.click(within(categoryRow("Beta")).getByRole("button", { name: t.viewProducts }));
  expect(within(productPanel()).getByRole("heading", { name: "Beta" })).toBeInTheDocument();
  const table = within(productPanel().querySelector("table"));
  expect(table.getByText("BG-12")).toBeInTheDocument();
  expect(table.getByText("$30.00")).toBeInTheDocument();
  expect(table.getByText(t.hidden)).toBeInTheDocument();
  fireEvent.click(table.getByRole("button", { name: t.editProduct }));
  expect(navigate).toHaveBeenLastCalledWith("/admin/products?edit=12");
  fireEvent.click(table.getByRole("button", { name: t.view, exact: true }));
  expect(navigate).toHaveBeenLastCalledWith("/product/12");
  fireEvent.change(within(productPanel()).getByRole("searchbox"), { target: { value: "no-match" } });
  expect(within(productPanel()).getByText(t.noProductsMatchCategorySearch)).toHaveClass("compact");
  fireEvent.click(within(productPanel()).getByRole("button", { name: t.clearCategoryFilter }));
  // Existing selection logic chooses the first category when cleared.
  expect(await within(productPanel()).findByRole("heading", { name: "Alpha" })).toBeInTheDocument();
});

it("keeps a compact empty category and mobile View Products action", async () => {
  await start();
  const mobile = document.querySelectorAll(".admin-category-mobile-card")[0];
  expect(mobile).toHaveTextContent("Gamma");
  fireEvent.click(within(mobile).getByRole("button", { name: t.viewProducts }));
  expect(within(productPanel()).getByRole("heading", { name: "Gamma" })).toBeInTheDocument();
  expect(within(productPanel()).getByText(t.noProductsInCategory)).toHaveClass("compact");
  expect(within(productPanel()).getByRole("button", { name: t.clearCategoryFilter })).toBeInTheDocument();
});

it("preserves Create Category and Edit submissions", async () => {
  await start();
  fireEvent.click(screen.getByRole("button", { name: t.createCategoryAction }));
  let dialog = screen.getByRole("dialog");
  fireEvent.change(dialog.querySelector('input[name="name"]'), { target: { value: "New Category" } });
  fireEvent.click(within(dialog).getByRole("button", { name: t.createCategoryAction }));
  await waitFor(() => expect(axios.post).toHaveBeenCalledWith("/categories", expect.any(FormData)));
  expect(axios.post.mock.calls[0][1].get("name")).toBe("New Category");
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await screen.findByRole("heading", { name: "Alpha" });
  fireEvent.click(within(categoryRow("Beta")).getByRole("button", { name: t.edit }));
  dialog = screen.getByRole("dialog");
  expect(dialog.querySelector('input[name="name"]')).toHaveValue("Beta");
  fireEvent.click(within(dialog).getByRole("button", { name: t.updateCategory }));
  await waitFor(() => expect(axios.post).toHaveBeenLastCalledWith("/categories/2", expect.any(FormData)));
  expect(axios.post.mock.lastCall[1].get("_method")).toBe("PUT");
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

it("preserves delete confirmation/cancellation and Refresh Data requests", async () => {
  await start();
  confirmToast.mockResolvedValueOnce(false);
  fireEvent.click(within(categoryRow("Gamma")).getByRole("button", { name: t.delete }));
  await waitFor(() => expect(confirmToast).toHaveBeenCalled());
  expect(axios.delete).not.toHaveBeenCalled();
  confirmToast.mockResolvedValueOnce(true);
  fireEvent.click(within(categoryRow("Gamma")).getByRole("button", { name: t.delete }));
  await waitFor(() => expect(axios.delete).toHaveBeenCalledExactlyOnceWith("/categories/3"));
  await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(4));
  await screen.findByRole("heading", { name: "Alpha" });
  fireEvent.click(screen.getByRole("button", { name: t.refreshData }));
  await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(6));
  await screen.findByRole("heading", { name: "Alpha" });
});
