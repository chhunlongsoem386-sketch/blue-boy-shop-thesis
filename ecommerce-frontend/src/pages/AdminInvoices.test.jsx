// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axios from "axios";
import AdminInvoices from "./AdminInvoices";
import langData from "../lang";
vi.mock("axios",()=>({default:{get:vi.fn(),post:vi.fn(),put:vi.fn(),delete:vi.fn()}}));
const base={customer_name:"Invoice Customer",customer_phone:"012345678",customer_email:"long.invoice.customer@example.com",order_type:"online",discount_amount:"10.00",shipping_fee:"0.00"};
const orders=[
 {...base,id:153,created_at:"2026-10-19T12:00:00",status:"completed",is_checked:true,total_amount:"63.00",payment_method:"ABA"},
 {...base,id:152,created_at:"2026-10-18T12:00:00",status:"pending",is_checked:false,total_amount:"22.00",payment_method:"ACLEDA"},
 {...base,id:151,created_at:"2026-10-17T12:00:00",status:"cancelled",is_checked:true,total_amount:"40.00",payment_method:"KHQR"},
 {...base,id:150,created_at:"2026-10-16T12:00:00",status:"completed",is_checked:false,total_amount:"28.00",payment_method:"Cash",order_type:"walk_in",customer_name:"Walk-in Customer",customer_phone:null,customer_email:null},
 {...base,id:149,created_at:null,status:null,is_checked:false,total_amount:null,payment_method:null},
];
beforeEach(()=>{axios.get.mockResolvedValue({data:orders});});
afterEach(()=>{cleanup();vi.resetAllMocks();vi.restoreAllMocks();});
function page(lang="EN") { return render(<MemoryRouter><Routes>
 <Route path="/" element={<AdminInvoices lang={lang}/>} />
 <Route path="/admin/orders/153" element={<p>Invoice destination</p>} />
 </Routes></MemoryRouter>); }
const rows=()=>[...screen.getByRole("table").querySelectorAll("tbody tr")];
const countText=(text,count,total=5)=>text.replace("{count}",count).replace("{total}",total);
const readOnly=()=>{for(const method of ["post","put","delete"])expect(axios[method]).not.toHaveBeenCalled();};
it.each(["EN","KH","CN"])("preserves invoice metrics and localized row values in %s",async lang=>{
 const t=langData[lang];const {container}=page(lang);const table=await screen.findByRole("table");
 expect(screen.getAllByRole("heading",{name:t.invoices})).toHaveLength(1);expect(screen.queryByText(t.invoicesPageDescription)).not.toBeInTheDocument();
 expect(screen.getByRole("heading",{name:t.adminInvoicesSearchFilters})).toBeInTheDocument();expect(screen.getAllByText(countText(t.adminInvoicesCount,5))).toHaveLength(1);
 const summaries=container.querySelector(".admin-invoices-summary-grid");expect([...summaries.querySelectorAll("strong")].map(n=>n.textContent)).toEqual(["5","2","2","$153.00"]);
 expect(within(summaries).getByText(t.completed)).toBeInTheDocument();expect(within(summaries).getByText(t.pending)).toBeInTheDocument();
 expect(within(table).getAllByRole("columnheader").map(n=>n.textContent)).toEqual([t.invoice,t.customer,t.orderId,t.totalAmount,t.payment,t.status,t.date,t.action]);
 const first=within(rows()[0]);
 for(const value of ["INV-2026-0153","#153",base.customer_name,base.customer_phone,base.customer_email,"$63.00",t.paymentAba,t.paymentChecked,t.completed])expect(first.getByText(value,{exact:true})).toBeInTheDocument();
 expect(first.getAllByText("#153")).toHaveLength(1);expect(first.getByText(base.customer_email)).toHaveAttribute("title",base.customer_email);
 expect(first.getByText(new Date(orders[0].created_at).toLocaleDateString(undefined,{year:"numeric",month:"short",day:"2-digit"}))).toBeInTheDocument();
 expect(first.getByText(t.paymentChecked)).toHaveClass("is-checked");expect(first.getByText(t.completed)).toHaveClass("bg-success");
 expect(within(rows()[1]).getByText(t.paymentNotChecked)).toBeInTheDocument();expect(within(rows()[1]).getByText(t.pending)).toHaveClass("bg-warning");
 expect(within(rows()[2]).getByText(t.cancelled)).toHaveClass("bg-danger");
 const walk=within(rows()[3]);expect(walk.getByText(t.walkInCustomer)).toBeInTheDocument();expect(walk.getByText(t.noPhone)).toBeInTheDocument();expect(walk.getByText(t.paymentCash)).toBeInTheDocument();expect(walk.queryByText(base.customer_email)).not.toBeInTheDocument();
 expect(within(rows()[4]).getByText("$0.00")).toBeInTheDocument();
 for(const [i,row] of rows().entries())for(const action of [t.view,t.adminInvoicesPrint]) {
  const link=within(row).getByRole("link",{name:action});expect(link).toHaveAttribute("href",`/admin/orders/${orders[i].id}`);expect(link).not.toHaveAttribute("aria-disabled","true");expect(link).not.toHaveClass("disabled");
 }
 const mobile=container.querySelectorAll(".admin-invoice-mobile-card");expect(mobile).toHaveLength(5);
 expect(within(mobile[0]).getByText(t.paymentChecked)).toHaveClass("is-checked");
 for(const action of [t.view,t.adminInvoicesPrint])expect(within(mobile[0]).getByRole("link",{name:action})).toHaveAttribute("href","/admin/orders/153");
 readOnly();
});
it("preserves search, status, verification, date boundaries and clear filters",async()=>{
 const t=langData.EN;page();await screen.findByRole("table");const clear=()=>fireEvent.click(screen.getByRole("button",{name:t.clearFilters}));
 expect(screen.queryByRole("button",{name:t.clearFilters})).not.toBeInTheDocument();
 for(const query of ["INV-2026-0153","#153","153",base.customer_name,base.customer_email,base.customer_phone]) {
  fireEvent.change(screen.getByLabelText(t.searchInvoices),{target:{value:query}});expect(rows().length).toBeGreaterThan(0);clear();expect(rows()).toHaveLength(5);
 }
 for(const [label,value,count] of [[t.status,"completed",2],[t.status,"pending",2],[t.status,"cancelled",1],[t.paymentVerification,"checked",2],[t.paymentVerification,"unchecked",3]]) {
  fireEvent.change(screen.getByLabelText(label),{target:{value}});expect(rows()).toHaveLength(count);expect(screen.getByText(countText(t.adminInvoicesFilteredCount,count))).toBeInTheDocument();clear();
 }
 fireEvent.change(screen.getByLabelText(t.dateFrom),{target:{value:"2026-10-19"}});fireEvent.change(screen.getByLabelText(t.dateTo),{target:{value:"2026-10-19"}});
 // The existing filter deliberately retains undated orders.
 expect(rows()).toHaveLength(2);expect(within(rows()[0]).getByText("#153")).toBeInTheDocument();clear();
 expect(screen.getByLabelText(t.dateFrom)).toHaveValue("");expect(screen.getByLabelText(t.dateTo)).toHaveValue("");
 fireEvent.change(screen.getByLabelText(t.searchInvoices),{target:{value:"nothing matches"}});expect(screen.getByText(t.noInvoicesFound)).toBeInTheDocument();expect(screen.queryByRole("table")).not.toBeInTheDocument();
 expect(screen.getByText("$153.00")).toBeInTheDocument();expect(axios.get).toHaveBeenCalledExactlyOnceWith("/orders");readOnly();
});
it("refreshes through the existing endpoint without changing records",async()=>{
 page();await screen.findByRole("table");fireEvent.click(screen.getByRole("button",{name:langData.EN.refreshData}));await screen.findByRole("table");expect(axios.get).toHaveBeenCalledTimes(2);expect(axios.get).toHaveBeenLastCalledWith("/orders");readOnly();
});
it.each(["view","adminInvoicesPrint"])("keeps %s navigation unchanged without triggering payment/printing requests",async key=>{
 page();await screen.findByRole("table");fireEvent.click(within(rows()[0]).getByRole("link",{name:langData.EN[key]}));expect(screen.getByText("Invoice destination")).toBeInTheDocument();expect(axios.get).toHaveBeenCalledTimes(1);readOnly();
});
it("preserves empty, loading and fetch-error feedback",async()=>{
 vi.spyOn(console,"error").mockImplementation(()=>{});axios.get.mockRejectedValueOnce(new Error("Unavailable"));page();expect(screen.getByText(langData.EN.loading)).toBeInTheDocument();
 await screen.findByText(langData.EN.failedToLoadInvoices);expect(screen.getByText(langData.EN.noInvoicesFound)).toBeInTheDocument();expect(screen.queryByRole("table")).not.toBeInTheDocument();readOnly();
});
