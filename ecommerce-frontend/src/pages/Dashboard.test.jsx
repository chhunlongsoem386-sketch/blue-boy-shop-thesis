// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import axios from "axios";
import Dashboard from "./Dashboard";
import langData from "../lang";

const { navigate, line, doughnut } = vi.hoisted(() => ({
  navigate: vi.fn(), line: vi.fn(), doughnut: vi.fn(),
}));
vi.mock("axios", () => ({ default: { get: vi.fn() } }));
vi.mock("react-router-dom", () => ({ useNavigate: () => navigate }));
vi.mock("../context/useTheme.js", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));
vi.mock("react-chartjs-2", () => ({
  Line: props => { line(props); return <div data-testid="monthly-chart" />; },
  Doughnut: props => { doughnut(props); return <div data-testid="stock-chart" />; },
}));

let orders;
let products;
let motionQuery;
const t = langData.EN;
const section = name => screen.getByRole("heading", { name }).closest("section");
const kpi = name => within(document.querySelector(".admin-dashboard-kpi-grid")).getByRole("button", { name: new RegExp(name) });
const start = async (lang = "EN") => {
  const view = render(<Dashboard lang={lang} />);
  await screen.findByRole("heading", { name: langData[lang].recentOrders });
  return view;
};
beforeEach(() => {
  motionQuery = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal("matchMedia", vi.fn(() => motionQuery));
  const date = new Date().toISOString();
  orders = [
    { id: 11, customer_name: "Alice", status: "completed", total_amount: "80.00", is_checked: true, created_at: date,
      items: [{ product_id: 1, product_name: "Blue Shirt", quantity: 2 }] },
    { id: 12, customer_name: "Bob", status: "pending", total_amount: "900.00", created_at: date,
      items: [{ product_id: 1, product_name: "Blue Shirt", quantity: 100 }] },
    { id: 13, customer_name: "Carol", status: "cancelled", total_amount: "700.00", created_at: date },
    { id: 14, customer_name: "Dan", status: "completed", total_amount: "20.00", created_at: date,
      items: [{ product_id: 2, product_name: "Cap", quantity: 1 }] },
  ];
  products = [
    { id: 1, name: "Blue Shirt", product_code: "BBS-001", stock: 10 },
    { id: 2, name: "Cap", product_code: "BBS-002", stock: 3, image_url: "/images/cap.jpg" },
    { id: 3, name: "Belt", stock: 0 },
  ];
  localStorage.setItem("user", JSON.stringify({ name: "Admin Example", role: "admin" }));
  axios.get.mockImplementation(async url => ({ data: url === "/orders" ? orders : products }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.clearAllMocks(); localStorage.clear(); });

it.each(["EN", "KH", "CN"])("preserves KPI values and truthful labels in %s", async lang => {
  const tx = langData[lang];
  await start(lang);
  expect(document.querySelectorAll(".admin-dashboard-kpi")).toHaveLength(4);
  await waitFor(() => expect(kpi(tx.dashboardCompletedRevenue).querySelector("strong")).toHaveTextContent("$100.00"), { timeout: 2000 });
  expect(kpi(tx.totalOrders).querySelector("strong")).toHaveTextContent("4");
  expect(kpi(tx.totalProducts).querySelector("strong")).toHaveTextContent("3");
  expect(kpi(tx.totalStock).querySelector("strong")).toHaveTextContent("13");
  expect(kpi(tx.dashboardCompletedRevenue)).toHaveTextContent(`${tx.averageOrder}: $50.00`);
  expect(kpi(tx.totalOrders)).toHaveTextContent(`${tx.pending}: 1`);
  expect(kpi(tx.totalOrders)).toHaveTextContent(`${tx.completed}: 2`);
  expect(kpi(tx.totalStock)).toHaveTextContent(`${tx.inStock}: 1`);
  expect(kpi(tx.totalStock)).toHaveTextContent(`${tx.lowStock}: 1`);
  expect(kpi(tx.totalStock)).toHaveTextContent(`${tx.outOfStock}: 1`);
  const stockPanel = section(tx.stockStatus);
  expect(within(stockPanel).getByText(tx.lowStock).parentElement).toHaveTextContent("1");
  expect(within(stockPanel).getByText(tx.outOfStock).parentElement).toHaveTextContent("1");
  expect(doughnut.mock.lastCall[0].data.labels).toEqual([tx.inStock, tx.lowStock, tx.outOfStock]);
  expect(doughnut.mock.lastCall[0].data.datasets[0].data).toEqual([1, 1, 1]);
  expect(kpi(tx.totalProducts).querySelector("small")).toBeNull();
  expect(screen.queryByRole("button", { name: tx.addProduct })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: tx.createWalkInSale })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: tx.refreshData })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: tx.dashboardViewReports })).toBeInTheDocument();
  expect(axios.get.mock.calls).toEqual([["/orders"], ["/products"]]);
});

it("uses existing routes for all four keyboard-accessible KPI buttons", async () => {
  await start();
  for (const [label, path] of [[t.dashboardCompletedRevenue, "/admin/reports"], [t.totalOrders, "/admin/orders"], [t.totalProducts, "/admin/products"], [t.totalStock, "/admin/inventory"]]) {
    const button = kpi(label);
    button.focus();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    expect(navigate).toHaveBeenLastCalledWith(path);
  }
});

it("keeps only Refresh Data in the header and preserves panel navigation", async () => {
  await start();
  const header = document.querySelector(".admin-dashboard-header");
  expect(within(header).getAllByRole("button")).toHaveLength(1);
  for (const [label, path] of [
    [t.viewAllOrders, "/admin/orders"], [t.viewProducts, "/admin/products"], [t.dashboardViewReports, "/admin/reports"],
  ]) {
    fireEvent.click(screen.getByRole("button", { name: label, exact: true }));
    expect(navigate).toHaveBeenLastCalledWith(path);
  }
  for (const button of screen.getAllByRole("button", { name: t.inventory, exact: true })) {
    fireEvent.click(button);
    expect(navigate).toHaveBeenLastCalledWith("/admin/inventory");
  }
});

it("preserves manual refresh requests and loading protection", async () => {
  await start();
  expect(document.querySelector(".dashboard-refresh-spinning")).toBeNull();
  const finish = [];
  axios.get.mockImplementation(() => new Promise(resolve => { finish.push(resolve); }));
  fireEvent.click(screen.getByRole("button", { name: t.refreshData }));
  expect(screen.getByRole("button", { name: t.refreshing })).toBeDisabled();
  expect(screen.getByRole("button", { name: t.refreshing }).querySelector(".dashboard-refresh-spinning")).toBeInTheDocument();
  expect(axios.get.mock.calls).toEqual([["/orders"], ["/products"], ["/orders"], ["/products"]]);
  // Complete both calls without changing the request contract.
  finish[0]({ data: orders });
  finish[1]({ data: products });
  await waitFor(() => expect(screen.getByRole("button", { name: t.refreshData })).toBeEnabled());
  expect(document.querySelector(".dashboard-refresh-spinning")).toBeNull();
});

// Control animation frames without asserting browser/CSS keyframe timing.
function controlFrames() {
  let nextId = 0;
  const pending = new Map();
  vi.spyOn(performance, "now").mockReturnValue(0);
  const request = vi.spyOn(window, "requestAnimationFrame").mockImplementation(callback => {
    pending.set(++nextId, callback);
    return nextId;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(id => pending.delete(id));
  return {
    request, pending,
    advance: time => act(() => {
      const callbacks = [...pending.values()];
      pending.clear();
      callbacks.forEach(callback => callback(time));
    }),
  };
}

it("finishes count-up exactly and does not restart on search or language rerenders", async () => {
  const frames = controlFrames();
  const view = await start();
  const value = () => kpi(t.dashboardCompletedRevenue).querySelector("strong").textContent;
  expect(value()).toBe("$0.00");
  frames.advance(325);
  expect(Number(value().slice(1))).toBeGreaterThan(0);
  expect(Number(value().slice(1))).toBeLessThan(100);
  frames.advance(650);
  expect(value()).toBe("$100.00");
  expect(frames.pending.size).toBe(0);
  const count = frames.request.mock.calls.length;
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "alice" } });
  view.rerender(<Dashboard lang="KH" />);
  expect(frames.request).toHaveBeenCalledTimes(count);
  expect(kpi(langData.KH.dashboardCompletedRevenue).querySelector("strong")).toHaveTextContent("$100.00");
});

it("shows final KPI values immediately and disables both chart animations for reduced motion", async () => {
  motionQuery.matches = true;
  const frames = controlFrames();
  await start();
  expect(kpi(t.dashboardCompletedRevenue).querySelector("strong")).toHaveTextContent("$100.00");
  expect(kpi(t.totalOrders).querySelector("strong")).toHaveTextContent("4");
  expect(kpi(t.totalProducts).querySelector("strong")).toHaveTextContent("3");
  expect(kpi(t.totalStock).querySelector("strong")).toHaveTextContent("13");
  expect(frames.request).not.toHaveBeenCalled();
  expect(line.mock.lastCall[0].options.animation).toBe(false);
  expect(doughnut.mock.lastCall[0].options.animation).toBe(false);
});

it("responds to a live reduced-motion change and cleans up listeners/frames", async () => {
  const frames = controlFrames();
  const view = await start();
  expect(frames.pending.size).toBe(4);
  const listener = motionQuery.addEventListener.mock.calls[0][1];
  act(() => { motionQuery.matches = true; listener(); });
  expect(kpi(t.dashboardCompletedRevenue).querySelector("strong")).toHaveTextContent("$100.00");
  expect(frames.pending.size).toBe(0);
  view.unmount();
  expect(motionQuery.removeEventListener).toHaveBeenCalledWith("change", listener);
});

it("transitions refreshed values in either direction and lands on the authoritative amount", async () => {
  const frames = controlFrames();
  await start();
  frames.advance(650);
  orders = [{ ...orders[0], total_amount: "12.34" }];
  fireEvent.click(screen.getByRole("button", { name: t.refreshData }));
  await waitFor(() => expect(screen.getByRole("button", { name: t.refreshData })).toBeEnabled());
  frames.advance(650);
  expect(kpi(t.dashboardCompletedRevenue).querySelector("strong")).toHaveTextContent("$12.34");
  expect(kpi(t.totalOrders).querySelector("strong")).toHaveTextContent("1");
  expect(frames.pending.size).toBe(0);
});

it("keeps recent-order search and the existing Open Invoice destination", async () => {
  await start();
  fireEvent.change(screen.getByRole("searchbox", { name: t.searchCustomerPlaceholder }), { target: { value: "alice" } });
  const table = within(screen.getByRole("table"));
  expect(table.getAllByRole("row")).toHaveLength(2);
  expect(table.getByText("Alice")).toBeInTheDocument();
  fireEvent.click(table.getByRole("button", { name: t.openInvoice }));
  expect(navigate).toHaveBeenLastCalledWith("/admin/orders/11");
});

it("shows out-of-stock before low-stock alerts and displays available product image/code", async () => {
  await start();
  const panel = section(t.stockAlerts);
  const rows = panel.querySelectorAll(".admin-dashboard-list-row");
  expect(rows).toHaveLength(2);
  expect(rows[0]).toHaveTextContent("Belt");
  expect(rows[0].querySelector(".badge")).toHaveTextContent(`${t.outOfStock} · ${t.stock}: 0`);
  expect(rows[1]).toHaveTextContent("BBS-002");
  expect(rows[1].querySelector(".badge")).toHaveTextContent(`${t.lowStock} · ${t.stock}: 3`);
  expect(rows[1].querySelector("img")).toHaveAttribute("src", "/images/cap.jpg");
  fireEvent.error(rows[1].querySelector("img"));
  expect(rows[1].querySelector("img")).not.toBeVisible();
  expect(axios.get).toHaveBeenCalledTimes(2);
});

it("keeps a positive empty Stock Alerts state and its Inventory shortcut", async () => {
  products = products.map(product => ({ ...product, stock: 20 }));
  await start();
  const panel = section(t.stockAlerts);
  expect(within(panel).getByText(t.noStockAlerts)).toHaveClass("compact", "admin-dashboard-stock-empty");
  expect(panel.querySelector(".bi-check-circle")).toHaveAttribute("aria-hidden", "true");
  expect(within(panel).getByRole("button", { name: t.inventory })).toBeInTheDocument();
});

it("prioritizes out-of-stock and lowest-stock products, caps at five, and excludes healthy products", async () => {
  products = [
    { id: 10, name: "Low Three", stock: 3 },
    { id: 11, name: "Healthy", stock: 20 },
    { id: 12, name: "Low One", stock: 1 },
    { id: 13, name: "Out Zulu", stock: 0 },
    { id: 14, name: "Low Two", stock: 2 },
    { id: 15, name: "Out Alpha", stock: 0 },
  ];
  await start();

  const panel = section(t.stockAlerts);
  const rows = [...panel.querySelectorAll(".admin-dashboard-list-row")];
  expect(rows).toHaveLength(5);
  expect(rows.map(row => row.querySelector("strong").textContent)).toEqual([
    "Out Alpha", "Out Zulu", "Low One", "Low Two", "Low Three",
  ]);
  expect(panel).not.toHaveTextContent("Healthy");
  expect(within(section(t.stockStatus)).getByText(t.lowStock).parentElement).toHaveTextContent("3");
  expect(within(section(t.stockStatus)).getByText(t.outOfStock).parentElement).toHaveTextContent("2");
});

it("shows active low/out variants with their own thresholds and ignores healthy/inactive variants", async () => {
  products = [{
    id: 20,
    name: "Variant Shirt",
    product_code: "SHIRT-20",
    stock: 99,
    variants: [
      { id: 201, variant_sku: "SHIRT-BLK-S", color: "Black", size: "S", stock_quantity: 0, low_stock_threshold: 5, is_active: true },
      { id: 202, variant_sku: "SHIRT-WHT-M", color: "White", size: "M", stock_quantity: 2, low_stock_threshold: 2, is_active: true },
      { id: 203, variant_sku: "SHIRT-GRY-L", color: "Gray", size: "L", stock_quantity: 3, low_stock_threshold: 2, is_active: true },
      { id: 204, variant_sku: "SHIRT-OLD-XL", color: "Old", size: "XL", stock_quantity: 0, low_stock_threshold: 5, is_active: false },
    ],
  }];
  await start();

  const panel = section(t.stockAlerts);
  const rows = [...panel.querySelectorAll(".admin-dashboard-list-row")];
  expect(rows).toHaveLength(2);
  expect(rows[0]).toHaveTextContent("Variant Shirt");
  expect(rows[0]).toHaveTextContent("Black / S / SHIRT-BLK-S");
  expect(rows[0].querySelector(".badge")).toHaveTextContent(`${t.outOfStock} · ${t.stock}: 0`);
  expect(rows[1]).toHaveTextContent("White / M / SHIRT-WHT-M");
  expect(rows[1].querySelector(".badge")).toHaveTextContent(`${t.lowStock} · ${t.stock}: 2`);
  expect(panel).not.toHaveTextContent("SHIRT-GRY-L");
  expect(panel).not.toHaveTextContent("SHIRT-OLD-XL");
  expect(within(section(t.stockStatus)).getByText(t.lowStock).parentElement).toHaveTextContent("1");
  expect(within(section(t.stockStatus)).getByText(t.outOfStock).parentElement).toHaveTextContent("0");
});

it.each(["EN", "KH", "CN"])("localizes Stock Alerts and its empty state in %s", async lang => {
  products = products.map(product => ({ ...product, stock: 20 }));
  await start(lang);

  expect(section(langData[lang].stockAlerts)).toHaveTextContent(langData[lang].noStockAlerts);
});

it("preserves top-selling rankings and both charts' underlying datasets", async () => {
  await start();
  const rows = section(t.topSellingProducts).querySelectorAll(".admin-dashboard-list-row");
  expect(rows[0]).toHaveTextContent("#1Blue Shirt");
  expect(rows[0]).toHaveTextContent(`${t.sold}: 2`);
  expect(rows[1]).toHaveTextContent("#2Cap");
  expect(doughnut.mock.lastCall[0].data.datasets[0].data).toEqual([1, 1, 1]);
  const chart = line.mock.lastCall[0];
  const month = new Date().getMonth();
  expect(chart.data.datasets[0].data[month]).toBe(100);
  expect(chart.data.datasets[1].data[month]).toBe(2);
  expect(chart.data.datasets[0].data.reduce((sum, amount) => sum + amount, 0)).toBe(100);
  expect(chart.options.plugins.tooltip.callbacks.label({ dataset: { label: t.revenue }, datasetIndex: 0, parsed: { y: 100 } })).toBe(`${t.revenue}: $100.00`);
  expect(section(t.monthlySalesOverview)).toHaveTextContent(`${t.revenueThisMonth}: $100.00`);
  expect(section(t.monthlySalesOverview)).toHaveTextContent(`${t.ordersThisMonth}: 2`);
});
