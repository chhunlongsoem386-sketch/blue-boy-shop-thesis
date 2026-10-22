// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import axios from "axios";
import AdminCustomers from "./AdminCustomers";
import langData from "../lang";

vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../components/UserAvatar", () => ({ default: () => <div data-testid="avatar" /> }));

const customers = [
  {
    id: 10,
    user_id: 20,
    phone: "012345678",
    created_at: "2026-01-01T00:00:00Z",
    user: {
      id: 20,
      name: "Verified Customer",
      email: "verified@example.com",
      email_verified_at: "2026-01-02T00:00:00Z",
    },
  },
  {
    id: 11,
    user_id: 21,
    phone: "098765432",
    created_at: "2026-01-01T00:00:00Z",
    user: {
      id: 21,
      name: "Unverified Customer",
      email: "unverified@example.com",
      email_verified_at: null,
    },
  },
];

const renderPage = (lang = "EN") => render(
  <MemoryRouter>
    <AdminCustomers lang={lang} />
  </MemoryRouter>
);

describe("AdminCustomers email verification display", () => {
  beforeEach(() => {
    axios.get.mockImplementation((url) => Promise.resolve({
      data: url === "/admin/customers" ? customers : [],
    }));
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("uses non-null email_verified_at for the verified list icon and detail badge", async () => {
    renderPage();
    const table = await screen.findByRole("table");
    const email = within(table).getByText("verified@example.com");
    const row = email.closest("tr");

    expect(within(row).getByLabelText("Email: Verified")).toHaveClass("is-verified");
    fireEvent.click(within(row).getByRole("button", { name: "Details" }));

    const dialog = screen.getByRole("dialog", { name: "Verified Customer" });
    expect(within(dialog).getByText("Verified")).toHaveClass("is-verified");
    expect(within(dialog).getByText("verified@example.com")).toBeInTheDocument();
  });

  it("uses null email_verified_at for the unverified list icon and detail badge", async () => {
    renderPage();
    const table = await screen.findByRole("table");
    const email = within(table).getByText("unverified@example.com");
    const row = email.closest("tr");

    expect(within(row).getByLabelText("Email: Not Verified")).toHaveClass("is-unverified");
    fireEvent.click(within(row).getByRole("button", { name: "Details" }));

    const dialog = screen.getByRole("dialog", { name: "Unverified Customer" });
    expect(within(dialog).getByText("Not Verified")).toHaveClass("is-unverified");
  });

  it.each([
    ["EN", "Verified"],
    ["KH", "បានផ្ទៀងផ្ទាត់"],
    ["CN", "已验证"],
  ])("localizes the verified status in %s", async (lang, label) => {
    renderPage(lang);
    const table = await screen.findByRole("table");
    const row = within(table).getByText("verified@example.com").closest("tr");

    expect(within(row).getByLabelText(`${langData[lang].email}: ${label}`)).toBeInTheDocument();
  });
});

const recentOrders = Array.from({length:10},(_,i)=>({
  id:200+i,user_id:20,created_at:`2026-10-${String(i+1).padStart(2,"0")}T10:15:38Z`,total_amount:"10.00",status:i%2?"completed":"pending",
  customer_email:"snapshot@example.com",customer_phone:"011222333",telegram_number:"@bbs_customer",province:"Phnom Penh Capital",district_khan:"Saensok Khan",commune_sangkat:"Krang Thnong Sangkat",village:"Prey Khla",address_detail:"House 10",delivery_location:"Shop pickup",
}));
const detailedCustomers = [{...customers[0],notes:"Existing customer note"},customers[1]];
function cleanupPage(lang="EN") {
  return render(<MemoryRouter><Routes>
    <Route path="/" element={<AdminCustomers lang={lang} />} />
    <Route path="/admin/orders" element={<p>All orders destination</p>} />
    <Route path="/admin/orders/209" element={<p>Recent order destination</p>} />
  </Routes></MemoryRouter>);
}
const customerRows = () => [...screen.getByRole("table").querySelectorAll("tbody tr")];
const formatCount=(text,count,total=2)=>text.replace("{count}",count).replace("{total}",total);
function expectReadOnly() { for(const method of ["post","put","delete"]) expect(axios[method]).not.toHaveBeenCalled(); }
describe("Admin Customers compact list and detail",()=>{
  beforeEach(()=>{
    axios.get.mockImplementation(url=>Promise.resolve({data:url==="/admin/customers"?detailedCustomers:[...recentOrders,{id:999,user_id:999,total_amount:9999}]}));
  });
  afterEach(()=>{cleanup();vi.clearAllMocks();});
  it.each(["EN","KH","CN"])("preserves localized customer data and compact metrics in %s",async lang=>{
    const t=langData[lang]; const {container}=cleanupPage(lang); const table=await screen.findByRole("table");
    expect(screen.queryByText(t.customersPageDescription)).not.toBeInTheDocument();
    expect(screen.getAllByRole("heading",{name:t.customers})).toHaveLength(1);
    expect(screen.getByRole("heading",{name:t.adminCustomersSearchFilters})).toBeInTheDocument();
    expect(screen.getAllByText(formatCount(t.adminCustomersCount,2))).toHaveLength(1);
    expect([...container.querySelectorAll(".admin-customers-summary strong")].map(n=>n.textContent)).toEqual(["2","1","10","$100.00"]);
    expect(within(container.querySelector(".admin-customers-summary-grid")).getByText(t.adminCustomersWithOrders)).toBeInTheDocument(); expect(within(container.querySelector(".admin-customers-summary-grid")).getByText(t.adminCustomersTotalSpending)).toBeInTheDocument();
    expect(within(table).queryByText(/#20|#10|#21|#11/)).not.toBeInTheDocument();
    expect(container.querySelector(".admin-customers-mobile-list")).not.toHaveTextContent(t.userId);
    const row=within(customerRows()[0]);
    for(const text of ["Verified Customer","verified@example.com","012345678","@bbs_customer","10","$100.00",t.hasOrders]) expect(row.getByText(text,{exact:true})).toBeInTheDocument();
    expect(row.getByText("verified@example.com")).toHaveAttribute("title","verified@example.com");
    expect(row.getByRole("img",{name:`${t.email}: ${t.emailVerified}`})).toBeInTheDocument();
    const lastDate=new Date(recentOrders[9].created_at);
    expect(row.getByText(lastDate.toLocaleDateString(undefined,{year:"numeric",month:"short",day:"2-digit"}))).toBeInTheDocument();
    expect(row.getByText(lastDate.toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"}))).toBeInTheDocument();
    expect(within(customerRows()[1]).getByText(t.adminCustomersNotConnected)).toBeInTheDocument();
    fireEvent.click(row.getByRole("button",{name:t.details}));
    const dialog=screen.getByRole("dialog",{name:"Verified Customer"}); const detail=within(dialog);
    expect(detail.queryByText(t.customerDetail)).not.toBeInTheDocument(); expect(dialog.querySelector(".admin-customers-id-row")).toBeNull();
    expect(detail.getByTestId("avatar")).toBeInTheDocument(); expect(detail.getByText(t.emailVerified)).toHaveClass("is-verified");
    for(const text of ["012345678","@bbs_customer","Phnom Penh Capital","Saensok Khan","Krang Thnong Sangkat","Prey Khla","House 10","Shop pickup","Existing customer note"]) expect(detail.getByText(text,{exact:true})).toBeInTheDocument();
    const stats=dialog.querySelector(".admin-customers-summary-strip"); expect(stats).toHaveTextContent("10");expect(stats).toHaveTextContent("$100.00");
    const orderTable=detail.getByRole("table"); expect(orderTable.querySelectorAll("tbody tr")).toHaveLength(8);
    expect(within(orderTable).getByText("#209")).toBeInTheDocument(); expect(within(orderTable).queryByText("#201")).not.toBeInTheDocument();
    expect(within(orderTable).getAllByRole("link",{name:t.view})[0]).toHaveAttribute("href","/admin/orders/209");
    const refs=dialog.querySelector(".admin-customers-system-references"); fireEvent.click(within(refs).getByText(t.adminCustomersSystemReferences)); expect(refs).toHaveAttribute("open");
    expect(refs).toHaveTextContent(`${t.userId} #20`);expect(refs).toHaveTextContent(`${t.customerProfileId} #10`);
    expect(axios.get).toHaveBeenCalledTimes(2);expectReadOnly();
    fireEvent.click(detail.getByRole("button",{name:t.closeCustomerDetail})); expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("preserves search, status filter, metric filtering, clearing and refresh",async()=>{
    const t=langData.EN;const {container}=cleanupPage();await screen.findByRole("table");
    for(const query of ["Verified Customer","verified@example.com","012345678","@bbs_customer","Prey Khla"]) {
      fireEvent.change(screen.getByLabelText(t.searchCustomers),{target:{value:query}});expect(customerRows().length).toBeGreaterThan(0);
      fireEvent.click(screen.getByRole("button",{name:t.clearFilters}));expect(customerRows()).toHaveLength(2);
    }
    for(const value of ["has_orders","no_orders"]) {
      fireEvent.change(screen.getByLabelText(t.customerStatus),{target:{value}});expect(customerRows()).toHaveLength(1);
      expect(screen.getByText(formatCount(t.adminCustomersFilteredCount,1))).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button",{name:t.clearFilters}));
    }
    fireEvent.click(container.querySelectorAll("button.admin-customers-summary")[1]); expect(customerRows()).toHaveLength(1);
    fireEvent.click(container.querySelectorAll("button.admin-customers-summary")[0]); expect(customerRows()).toHaveLength(2);
    fireEvent.change(screen.getByLabelText(t.searchCustomers),{target:{value:"no match"}});expect(screen.getByText(t.noCustomersFound)).toBeInTheDocument();fireEvent.click(screen.getByRole("button",{name:t.clearFilters}));
    expect(axios.get).toHaveBeenCalledTimes(2);fireEvent.click(screen.getByRole("button",{name:t.refreshData}));await screen.findByRole("table");expect(axios.get).toHaveBeenCalledTimes(4);expectReadOnly();
  });
  it("shows compact zero-order details and preserves mobile opening/closing",async()=>{
    const {container}=cleanupPage();await screen.findByRole("table");
    fireEvent.click(within(container.querySelectorAll(".admin-customer-mobile-card")[1]).getByRole("button",{name:langData.EN.details}));
    const dialog=screen.getByRole("dialog");expect(within(dialog).getByText(langData.EN.noOrdersYet)).toBeInTheDocument();expect(within(dialog).queryByRole("table")).not.toBeInTheDocument();
    const stats=dialog.querySelector(".admin-customers-summary-strip"); expect([...stats.querySelectorAll("strong")].map(n=>n.textContent)).toEqual(["0","$0.00","—"]);
    expect(within(dialog).getByText(langData.EN.adminCustomersNotConnected)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button",{name:langData.EN.close,exact:true}));expect(screen.queryByRole("dialog")).not.toBeInTheDocument();expectReadOnly();
  });
  it.each(["one","all"])("preserves %s order navigation",async destination=>{
    cleanupPage();await screen.findByRole("table");fireEvent.click(within(customerRows()[0]).getByRole("button",{name:langData.EN.details}));
    const dialog=within(screen.getByRole("dialog"));
    fireEvent.click(destination==="all"?dialog.getByRole("link",{name:langData.EN.viewOrders}):within(dialog.getByRole("table")).getAllByRole("link",{name:langData.EN.view})[0]);
    expect(screen.getByText(destination==="all"?"All orders destination":"Recent order destination")).toBeInTheDocument();expectReadOnly();
  });
});
