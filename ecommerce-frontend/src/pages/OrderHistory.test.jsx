// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axios from "axios";
import OrderHistory from "./OrderHistory";
import langData from "../lang";
import { notify } from "../utils/notify";
import { playStatusSuccess } from "../utils/sounds";
vi.mock("axios", () => ({ default: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() } }));
vi.mock("../utils/notify", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));
vi.mock("../utils/sounds", () => ({ playStatusSuccess: vi.fn() }));
const base = { created_at: "2026-10-19T15:55:38Z", customer_name: "BBS Customer", customer_phone: "012345678", customer_email: "long.customer.address@example.com", order_type: "online", discount_amount: "10.00", items: [{ quantity: 2 }, { quantity: 1 }] };
const orders = [
  { ...base, id: 152, status: "pending", total_amount: "22.00", payment_method: "ABA", is_checked: false },
  { ...base, id: 151, status: "completed", total_amount: "100.00", payment_method: "ACLEDA", is_checked: true },
  { ...base, id: 150, status: "cancelled", total_amount: "45.00", payment_method: "KHQR", is_checked: false, items: [{ quantity: 1 }] },
  { ...base, id: 149, status: "completed", total_amount: "28.00", payment_method: "cash", is_checked: true, order_type: "walk_in", customer_name: "Walk-in customer", discount_amount: 0 },
];
const template = (text, values) => Object.entries(values).reduce((s,[k,v]) => s.replace(`{${k}}`,v),text);
beforeEach(() => { localStorage.setItem("user", JSON.stringify({ role: "admin" })); axios.get.mockResolvedValue({ data: orders }); axios.put.mockResolvedValue({ data: {} }); });
afterEach(() => { cleanup(); localStorage.clear(); vi.resetAllMocks(); vi.restoreAllMocks(); });
function page(lang = "EN", mode = "admin", path = "/admin/orders") {
  return render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/admin/orders" element={<OrderHistory lang={lang} mode={mode} />} />
    <Route path="/admin/orders/walk-in" element={<p>Walk-in destination</p>} />
    <Route path="/admin/orders/152/detail" element={<p>Detail destination</p>} />
  </Routes></MemoryRouter>);
}
const rows = () => [...screen.getByRole("table").querySelectorAll("tbody tr")];
it.each(["EN", "KH", "CN"])("preserves order values in the compact %s admin layout", async lang => {
  const t = langData[lang]; const { container } = page(lang); await screen.findByRole("table");
  expect(screen.getAllByRole("heading", { name: t.orders })).toHaveLength(1);
  expect(screen.queryByText(t.ordersCmsDescription)).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: t.adminOrdersSearchFilters })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: t.adminOrdersList })).toBeInTheDocument();
  expect(screen.getAllByText(template(t.adminOrdersCount, { count: 4 }))).toHaveLength(1);
  expect([...container.querySelectorAll(".admin-order-summary-card strong")].map(el=>el.textContent)).toEqual(["4", "1", "2", "1", "$128.00"]);
  expect(container.querySelector(".admin-orders-header-meta")).not.toBeInTheDocument();
  const first=within(rows()[0]);
  for(const text of ["#152", "INV-2026-0152",base.customer_name,base.customer_phone,base.customer_email,"$22.00",t.paymentAba,t.online]) expect(first.getByText(text)).toBeInTheDocument();
  expect(first.getByText(base.customer_email)).toHaveAttribute("title",base.customer_email);
  expect(first.getByText(template(t.adminOrdersItems,{count:3}))).toBeInTheDocument();
  expect(within(rows()[2]).getByText(template(t.adminOrdersOneItem,{count:1}))).toBeInTheDocument();
  expect(first.getByText(`${t.discountAmount}: -$10.00`)).toBeInTheDocument();
  const date=new Date(base.created_at);
  expect(first.getByText(date.toLocaleDateString(undefined,{year:"numeric",month:"short",day:"2-digit"}))).toBeInTheDocument();
  expect(first.getByText(date.toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"}))).toBeInTheDocument();
  expect(within(rows()[3]).getByText(t.walkIn)).toBeInTheDocument();
  expect(within(rows()[3]).getByText(t.walkInCustomer)).toBeInTheDocument();
  expect(within(rows()[3]).getByText(t.paymentCash)).toBeInTheDocument();
  for(const [i,row] of rows().entries()) {
    const cells=within(row).getAllByRole("cell");
    expect(within(cells[6]).getAllByRole("combobox")).toHaveLength(1);
    expect(within(cells[6]).getByRole("combobox")).toHaveValue(orders[i].status);
    expect(cells[6].querySelector(".badge")).toBeNull();
    expect(within(cells[7]).queryByRole("button",{name:t.adminOrdersMarkChecked})).toBe(orders[i].is_checked ? null : cells[7].querySelector("button"));
    expect(within(cells[8]).getByRole("link",{name:t.adminOrdersViewOrder})).toHaveAttribute("href",`/admin/orders/${orders[i].id}/detail`);
    expect(within(cells[8]).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(cells[8]).queryByRole("button")).not.toBeInTheDocument();
  }
  expect(axios.put).not.toHaveBeenCalled(); expect(axios.post).not.toHaveBeenCalled();
});
it("preserves every filter, clear, summary-card filtering and full completed revenue", async()=>{
  const t=langData.EN; page(); await screen.findByRole("table");
  const clear=()=>fireEvent.click(screen.getByRole("button",{name:t.clearOrderFilters}));
  for(const query of ["INV-2026-0152",base.customer_name,base.customer_phone,base.customer_email,"ABA"]) {
    fireEvent.change(screen.getByLabelText(t.searchOrders),{target:{value:query}}); expect(rows().length).toBeGreaterThan(0); clear();
  }
  for(const [label,value,count] of [[t.status,"completed",2],[t.payment,"ABA",1],[t.paymentVerification,"checked",2],[t.paymentVerification,"unchecked",2]]) {
    fireEvent.change(screen.getByLabelText(label),{target:{value}}); expect(rows()).toHaveLength(count);
    expect(screen.getByText(template(t.adminOrdersFilteredCount,{count,total:4}))).toBeInTheDocument(); clear();
  }
  fireEvent.click(screen.getByRole("button",{name: /^Pending\s*1$/})); expect(rows()).toHaveLength(1);
  expect(screen.getByText("$128.00")).toBeInTheDocument(); clear(); expect(rows()).toHaveLength(4);
  fireEvent.change(screen.getByLabelText(t.searchOrders),{target:{value:"does-not-exist"}}); expect(screen.getByText(t.noMatchingOrders)).toBeInTheDocument(); clear();
  expect(axios.get).toHaveBeenCalledTimes(1); expect(axios.put).not.toHaveBeenCalled();
});
it("keeps status updates, pending disable and revenue calculation",async()=>{
  page(); await screen.findByRole("table"); let resolve; axios.put.mockReturnValueOnce(new Promise(r=>{resolve=r;}));
  const select=within(rows()[0]).getByRole("combobox");
  fireEvent.change(select,{target:{value:"completed"}});
  expect(axios.put).toHaveBeenCalledWith("/orders/152/status",{status:"completed"}); expect(select).toBeDisabled();
  await act(async()=>resolve({data:{}})); expect(select).toHaveValue("completed"); expect(select).toHaveClass("border-success");
  expect(screen.getByText("$150.00")).toBeInTheDocument(); expect(playStatusSuccess).toHaveBeenCalledOnce();
});
it("keeps payment checking independent of order status and stock workflow",async()=>{
  page(); await screen.findByRole("table"); let resolve; axios.put.mockReturnValueOnce(new Promise(r=>{resolve=r;}));
  fireEvent.click(within(rows()[0]).getByRole("button",{name:langData.EN.adminOrdersMarkChecked}));
  expect(axios.put).toHaveBeenCalledWith("/orders/152/checked"); expect(within(rows()[0]).getByRole("button",{name:langData.EN.loading})).toBeDisabled();
  await act(async()=>resolve({data:{order:{is_checked:true}}}));
  expect(within(rows()[0]).getByText(langData.EN.paymentChecked)).toBeInTheDocument();
  expect(within(rows()[0]).queryByRole("button")).not.toBeInTheDocument();
  expect(within(rows()[0]).getByRole("combobox")).toHaveValue("pending"); expect(screen.getByText("$128.00")).toBeInTheDocument();
});
it.each(["status","checked"])("preserves failed %s updates without changing row state",async action=>{
  vi.spyOn(console,"error").mockImplementation(()=>{}); page(); await screen.findByRole("table"); axios.put.mockRejectedValueOnce({response:{data:{message:"Rejected"}}});
  if(action==="status") fireEvent.change(within(rows()[0]).getByRole("combobox"),{target:{value:"completed"}});
  else fireEvent.click(within(rows()[0]).getByRole("button",{name:langData.EN.adminOrdersMarkChecked}));
  await waitFor(()=>expect(notify.error).toHaveBeenCalledWith("Rejected"));
  expect(within(rows()[0]).getByRole("combobox")).toHaveValue("pending");
  expect(within(rows()[0]).getByRole("button",{name:langData.EN.adminOrdersMarkChecked})).toBeEnabled();
});
it("refreshes only on request and preserves View Order navigation",async()=>{
  page(); await screen.findByRole("table"); fireEvent.click(screen.getByRole("button",{name:langData.EN.refreshOrders}));
  await screen.findByRole("table"); expect(axios.get).toHaveBeenCalledTimes(2); expect(axios.get).toHaveBeenLastCalledWith("/orders");
  fireEvent.click(within(rows()[0]).getByRole("link",{name:langData.EN.adminOrdersViewOrder})); expect(screen.getByText("Detail destination")).toBeInTheDocument();
});
it("preserves walk-in navigation",async()=>{
  page(); await screen.findByRole("table"); fireEvent.click(screen.getByRole("link",{name:langData.EN.createWalkInSale})); expect(screen.getByText("Walk-in destination")).toBeInTheDocument(); expect(axios.post).not.toHaveBeenCalled();
});
it("keeps staff controls and explicit check query behavior",async()=>{
  localStorage.setItem("user",JSON.stringify({role:"staff"})); page("EN","admin","/admin/orders?check=152");
  await waitFor(()=>expect(axios.put).toHaveBeenCalledWith("/orders/152/checked")); expect(axios.put).toHaveBeenCalledTimes(1);
  expect(within(rows()[0]).getByRole("combobox")).toHaveValue("pending");
});
it("does not apply admin cleanup or controls to customer history",async()=>{
  localStorage.setItem("user",JSON.stringify({role:"customer"})); const {container}=page("EN","customer"); await screen.findByText(`${langData.EN.orderNumber} #152`);
  expect(container.querySelector(".orders-cleanup")).toBeNull(); expect(screen.queryByRole("combobox")).not.toBeInTheDocument(); expect(screen.queryByText(langData.EN.adminOrdersCompletedRevenue)).not.toBeInTheDocument();
  expect(screen.getAllByRole("link",{name:langData.EN.viewOrderDetail})[0]).toHaveAttribute("href","/orders/152/detail");
});

it.each(["EN", "KH", "CN"])("shows localized order search and compact customer summaries in %s", async lang => {
  localStorage.setItem("user", JSON.stringify({ role: "customer" }));
  const { container } = page(lang, "customer");
  await screen.findByText(`${langData[lang].orderNumber} #152`);

  expect(screen.getByRole("searchbox", { name: langData[lang].searchMyOrders })).toHaveAttribute("placeholder", langData[lang].searchMyOrders);
  expect(container.querySelectorAll(".customer-orders-stat")).toHaveLength(4);
  expect(container.querySelector(".customer-orders-stat.is-all")).toHaveAttribute("aria-pressed", "true");
  const card = container.querySelector(".customer-orders-card");
  expect(within(card).getByText(`${langData[lang].orderNumber} #152`)).toBeInTheDocument();
  expect(within(card).getByText("$22.00")).toBeInTheDocument();
  expect(within(card).getByText("ABA")).toBeInTheDocument();
  expect(within(card).getByText("3")).toBeInTheDocument();
  expect(within(card).getByRole("link", { name: langData[lang].viewOrderDetail })).toHaveAttribute("href", "/orders/152/detail");
});

it("searches customer orders by order number and product fields, not customer name", async () => {
  localStorage.setItem("user", JSON.stringify({ role: "customer" }));
  axios.get.mockResolvedValue({ data: orders.map(order => order.id === 152 ? {
    ...order,
    items: [{ quantity: 2, product_name: "Blue Shop Hoodie", product_code: "BBS-HD-152", variant: { variant_sku: "HOODIE-BLUE-M" } }],
  } : order) });
  const { container } = page("EN", "customer");
  await screen.findByText(`${langData.EN.orderNumber} #152`);

  const search = screen.getByRole("searchbox", { name: langData.EN.searchMyOrders });
  fireEvent.change(search, { target: { value: "#152" } });
  expect(container.querySelectorAll(".customer-orders-card")).toHaveLength(1);
  expect(screen.getByText(`${langData.EN.orderNumber} #152`)).toBeInTheDocument();

  fireEvent.change(search, { target: { value: "BBS-HD-152" } });
  expect(container.querySelectorAll(".customer-orders-card")).toHaveLength(1);
  fireEvent.change(search, { target: { value: "BBS Customer" } });
  expect(screen.getByText(langData.EN.noMatchingOrders)).toBeInTheDocument();
});

it("keeps customer status counts and initializes the selected filter from the existing status query", async () => {
  localStorage.setItem("user", JSON.stringify({ role: "customer" }));
  const { container } = page("EN", "customer", "/admin/orders?status=completed");
  await screen.findByText(`${langData.EN.orderNumber} #151`);

  expect(container.querySelector(".customer-orders-stat.is-completed")).toHaveAttribute("aria-pressed", "true");
  expect(container.querySelector(".customer-orders-stat.is-all strong")).toHaveTextContent("4");
  expect(container.querySelector(".customer-orders-stat.is-pending strong")).toHaveTextContent("1");
  expect(container.querySelector(".customer-orders-stat.is-completed strong")).toHaveTextContent("2");
  expect(container.querySelector(".customer-orders-stat.is-cancelled strong")).toHaveTextContent("1");
  expect(container.querySelectorAll(".customer-orders-card")).toHaveLength(2);
  expect(container.querySelectorAll(".customer-orders-status.is-pending")).toHaveLength(0);
  expect(container.querySelectorAll(".customer-orders-status.is-completed")).toHaveLength(2);
  expect(container.querySelectorAll(".customer-orders-status.is-cancelled")).toHaveLength(0);
  expect(container.querySelector(".customer-orders-stat.is-completed").tagName).toBe("BUTTON");
});

it("filters all customer orders from the entire status summary buttons", async () => {
  localStorage.setItem("user", JSON.stringify({ role: "customer" }));
  const { container } = page("EN", "customer");
  await screen.findByText(`${langData.EN.orderNumber} #152`);

  const cards = () => [...container.querySelectorAll(".customer-orders-card")];
  const filter = status => container.querySelector(`.customer-orders-stat.is-${status}`);
  expect(filter("all")).toHaveAttribute("aria-pressed", "true");
  expect(cards()).toHaveLength(4);

  fireEvent.click(filter("pending"));
  expect(filter("pending")).toHaveAttribute("aria-pressed", "true");
  expect(cards()).toHaveLength(1);
  expect(cards()[0]).toHaveTextContent("#152");

  fireEvent.click(filter("completed"));
  expect(filter("completed")).toHaveAttribute("aria-pressed", "true");
  expect(cards()).toHaveLength(2);
  expect(cards().every(card => card.querySelector(".customer-orders-status").classList.contains("is-completed"))).toBe(true);

  fireEvent.click(filter("cancelled"));
  expect(filter("cancelled")).toHaveAttribute("aria-pressed", "true");
  expect(cards()).toHaveLength(1);
  expect(cards()[0].querySelector(".customer-orders-status")).toHaveClass("is-cancelled");

  fireEvent.click(filter("all"));
  expect(filter("all")).toHaveAttribute("aria-pressed", "true");
  expect(cards()).toHaveLength(4);
});

it("combines search with status selection without clearing search or changing total counts", async () => {
  localStorage.setItem("user", JSON.stringify({ role: "customer" }));
  const { container } = page("EN", "customer");
  await screen.findByText(`${langData.EN.orderNumber} #152`);
  const search = screen.getByRole("searchbox", { name: langData.EN.searchMyOrders });
  const filter = status => container.querySelector(`.customer-orders-stat.is-${status}`);

  fireEvent.change(search, { target: { value: "151" } });
  fireEvent.click(filter("completed"));
  expect(container.querySelectorAll(".customer-orders-card")).toHaveLength(1);
  expect(screen.getByText(`${langData.EN.orderNumber} #151`)).toBeInTheDocument();
  expect(container.querySelector(".customer-orders-stat.is-pending strong")).toHaveTextContent("1");
  expect(container.querySelector(".customer-orders-stat.is-completed strong")).toHaveTextContent("2");

  fireEvent.click(filter("pending"));
  expect(search).toHaveValue("151");
  expect(screen.getByRole("status")).toHaveTextContent("No pending orders found.");
  fireEvent.click(filter("all"));
  expect(search).toHaveValue("151");
  expect(container.querySelectorAll(".customer-orders-card")).toHaveLength(1);
});

it("preserves customer loading, empty, and API error states", async () => {
  localStorage.setItem("user", JSON.stringify({ role: "customer" }));
  let resolveOrders;
  axios.get.mockReturnValueOnce(new Promise(resolve => { resolveOrders = resolve; }));
  const loadingPage = page("EN", "customer");
  expect(screen.getByText(langData.EN.loading)).toBeInTheDocument();
  await act(async () => resolveOrders({ data: [] }));
  expect(screen.getByText(langData.EN.noMatchingOrders)).toBeInTheDocument();
  loadingPage.unmount();

  vi.spyOn(console, "error").mockImplementation(() => {});
  axios.get.mockRejectedValueOnce({ response: { data: { message: "Orders unavailable" } } });
  page("EN", "customer");
  expect(await screen.findByRole("alert")).toHaveTextContent(langData.EN.failedToFetchOrders);
  expect(screen.queryByText(langData.EN.noMatchingOrders)).not.toBeInTheDocument();
});
