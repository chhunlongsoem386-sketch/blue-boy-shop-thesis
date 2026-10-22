// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axios from "axios";
import AdminWalkInSale from "./AdminWalkInSale";
import langData from "../lang";
import { notify } from "../utils/notify";
import { WALK_IN_CART_HANDOFF_KEY } from "../utils/checkout";
vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../utils/notify", () => ({ notify: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
const products = [
  { id: 1, name: "Shoes", product_code: "SH-1", selling_price: 15, stock: 10, image_url: "/shoe.png", variants: [
    { id: 11, variant_sku: "SH-1-BLK-39", color: "Black", size: "39", is_active: true, stock_quantity: 4, selling_price: 20 },
    { id: 12, variant_sku: "Inactive", is_active: false, stock_quantity: 20, selling_price: 30 },
  ] },
  { id: 2, name: "Hat", product_code: "HAT", selling_price: 5, stock: 3, variants: [] },
];
beforeEach(() => {
  localStorage.setItem("user", JSON.stringify({role:"admin"}));
  axios.get.mockResolvedValue({data:products}); axios.post.mockResolvedValue({data:{order:{id:153}}});
});
afterEach(() => { cleanup(); localStorage.clear(); vi.resetAllMocks(); vi.restoreAllMocks(); });
function page(lang="EN") {
  return render(<MemoryRouter initialEntries={["/admin/orders/walk-in"]}><Routes>
    <Route path="/admin/orders/walk-in" element={<AdminWalkInSale lang={lang} />} />
    <Route path="/admin/orders" element={<p>Orders destination</p>} />
    <Route path="/admin/orders/153/detail" element={<p>Sale detail destination</p>} />
    <Route path="/home" element={<p>Home destination</p>} />
  </Routes></MemoryRouter>);
}
async function ready(lang="EN") { const result=page(lang); await screen.findByRole("option",{name:"HAT - Hat"}); return result; }
function selectProduct(id=1,quantity=2,lang="EN",variant=11) {
  const t=langData[lang]; fireEvent.change(screen.getByLabelText(t.product),{target:{value:String(id)}});
  if(id===1 && variant) fireEvent.change(screen.getByLabelText(t.variant),{target:{value:String(variant)}});
  fireEvent.change(screen.getByLabelText(t.quantity),{target:{value:String(quantity)}});
}
function add(id=1,quantity=2,lang="EN") { selectProduct(id,quantity,lang); fireEvent.click(screen.getByRole("button",{name:langData[lang].addSaleItem})); }
it.each(["EN","KH","CN"])("renders compact localized panels, optional fields and payment logos in %s", async lang=>{
  const t=langData[lang]; const {container}=await ready(lang);
  expect(screen.getByRole("heading",{name:t.createWalkInSale,level:1})).toBeInTheDocument();
  expect(screen.queryByText(t.walkInSaleDescription)).not.toBeInTheDocument();
  for(const text of [t.walkInSaleDetails,t.customer,t.addProduct,t.orderSummary]) expect(screen.getByRole("heading",{name:text})).toBeInTheDocument();
  expect(container.querySelectorAll(".admin-walk-in-sale-grid > .admin-panel")).toHaveLength(2);
  expect(screen.getByLabelText(t.walkInCustomerNameOptional)).not.toBeRequired(); expect(screen.getByLabelText(t.walkInPhoneOptional)).not.toBeRequired();
  expect(screen.getByText(t.walkInNoItemsAdded).closest(".walk-in-empty")).toBeInTheDocument(); expect(screen.getByText(t.walkInAddProductHint)).toBeInTheDocument();
  expect(screen.getByRole("button",{name:t.createSale})).toBeDisabled();
  const payment=screen.getByRole("group",{name:t.paymentMethod});
  expect(within(payment).getAllByRole("radio")).toHaveLength(4);
  expect(within(payment).getByRole("radio",{name:t.paymentCash})).toBeChecked();
  for(const method of ["ABA","ACLEDA","KHQR"]) {
    const radio=within(payment).getByRole("radio",{name:method}); expect(radio.closest("label").querySelector("img")).toHaveAttribute("src",`/assets/brands/${method.toLowerCase()}.png`);
    fireEvent.click(radio); expect(radio).toBeChecked(); expect(radio.closest("label")).toHaveClass("is-selected"); expect(payment.querySelectorAll(".is-selected")).toHaveLength(1);
  }
  add(1,2,lang); expect(screen.getByText("2 × $20.00")).toBeInTheDocument(); expect(screen.getByRole("button",{name:t.createSale})).toBeEnabled();
  expect(axios.post).not.toHaveBeenCalled(); expect(axios.put).not.toHaveBeenCalled();
});
it("preserves variants, stock limits, row totals, merging and removal",async()=>{
  const t=langData.EN; const {container}=await ready(); selectProduct();
  expect(screen.queryByRole("option",{name:"Inactive"})).not.toBeInTheDocument();
  expect(screen.getByLabelText(t.quantity)).toHaveAttribute("min","1"); expect(screen.getByLabelText(t.quantity)).toHaveAttribute("max","4");
  expect(container.querySelector(".walk-in-sale-stock-row")).toHaveTextContent("$20.00");
  fireEvent.click(screen.getByRole("button",{name:t.addSaleItem}));
  expect(screen.getByLabelText(t.product)).toHaveValue(""); expect(screen.getByLabelText(t.quantity)).toHaveValue(1);
  add(1,1); add(2,2);
  expect(container.querySelectorAll(".walk-in-sale-items article")).toHaveLength(2);
  expect(screen.getByText("3 × $20.00")).toBeInTheDocument(); expect(screen.getByText("SH-1-BLK-39 / Black / 39")).toBeInTheDocument();
  expect(container.querySelectorAll(".walk-in-line-total")[0]).toHaveTextContent("$60.00");
  expect(container.querySelector(".walk-in-sale-total")).toHaveTextContent("$70.00");
  const thumbnail=container.querySelector(".walk-in-item-thumbnail img"); expect(thumbnail).toHaveAttribute("src","/shoe.png"); fireEvent.error(thumbnail); expect(thumbnail).not.toBeVisible();
  expect(container.querySelectorAll(".walk-in-item-thumbnail .bi-box-seam")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button",{name:`${t.remove}: Shoes`})); expect(container.querySelector(".walk-in-sale-total")).toHaveTextContent("$10.00");
  fireEvent.click(screen.getByRole("button",{name:`${t.remove}: Hat`})); expect(screen.getByRole("button",{name:t.createSale})).toBeDisabled(); expect(screen.getByText(t.walkInNoItemsAdded)).toBeInTheDocument();
});
it("retains missing-product/variant and aggregate-stock errors",async()=>{
  const t=langData.EN; const {container}=await ready(); fireEvent.click(screen.getByRole("button",{name:t.addSaleItem})); expect(notify.error).toHaveBeenLastCalledWith(t.selectProduct);
  selectProduct(1,1,"EN",null); fireEvent.click(screen.getByRole("button",{name:t.addSaleItem})); expect(notify.error).toHaveBeenLastCalledWith(t.selectVariant);
  add(1,5); expect(notify.error).toHaveBeenLastCalledWith(t.cannotAddMoreThanAvailableStock); expect(container.querySelectorAll(".walk-in-sale-items article")).toHaveLength(0);
  add(1,3); add(1,2); expect(notify.error).toHaveBeenLastCalledWith(t.cannotAddMoreThanAvailableStock); expect(screen.getByText("3 × $20.00")).toBeInTheDocument(); expect(axios.post).not.toHaveBeenCalled();
});
it.each(["Cash","ABA","ACLEDA","KHQR"])("submits existing %s value and anonymous customer payload without online payment requests",async method=>{
  await ready(); add(); fireEvent.click(screen.getByRole("radio",{name:method})); fireEvent.click(screen.getByRole("button",{name:langData.EN.createSale}));
  await screen.findByText("Sale detail destination");
  expect(axios.post).toHaveBeenCalledExactlyOnceWith("/orders/walk-in",{
    customer_name:undefined,customer_phone:undefined,locale:"EN",payment_method:method,
    cart:[{id:1,product_variant_id:11,quantity:2,options:{color:"Black",size:"39"}}],
  });
  expect(axios.get).toHaveBeenCalledExactlyOnceWith("/products"); expect(axios.put).not.toHaveBeenCalled(); expect(axios.delete).not.toHaveBeenCalled();
  expect(notify.success).toHaveBeenCalledWith(langData.EN.walkInSaleCreatedSuccessfully);
});
it("preserves contact trimming, current locale, product-level item payload and pending-submit disable",async()=>{
  await ready("KH"); add(2,2,"KH"); const t=langData.KH;
  fireEvent.change(screen.getByLabelText(t.walkInCustomerNameOptional),{target:{value:"  Sok  "}}); fireEvent.change(screen.getByLabelText(t.walkInPhoneOptional),{target:{value:"  012345678  "}});
  let resolve; axios.post.mockReturnValueOnce(new Promise(r=>{resolve=r;})); fireEvent.click(screen.getByRole("button",{name:t.createSale}));
  const pending=screen.getByRole("button",{name:t.loading}); expect(pending).toBeDisabled(); fireEvent.click(pending);
  expect(axios.post).toHaveBeenCalledExactlyOnceWith("/orders/walk-in",{customer_name:"Sok",customer_phone:"012345678",locale:"KH",payment_method:"Cash",cart:[{id:2,product_variant_id:null,quantity:2,options:{color:null,size:null}}]});
  await act(async()=>resolve({data:{order:{id:153}}})); expect(screen.getByText("Sale detail destination")).toBeInTheDocument();
});
it.each(["stock","generic"])("preserves %s submission failure and selected items",async kind=>{
  vi.spyOn(console,"error").mockImplementation(()=>{}); await ready(); add();
  const data=kind==="stock"?{error_code:"insufficient_stock",stock_error:{variant_sku:"SH-1-BLK-39",selected_color:"Black",selected_size:"39",required_quantity:2,available_stock:1}}:{message:"Sale rejected"};
  axios.post.mockRejectedValueOnce({response:{data}}); fireEvent.click(screen.getByRole("button",{name:langData.EN.createSale}));
  await waitFor(()=>expect(notify.error).toHaveBeenCalled()); expect(screen.getByRole("button",{name:langData.EN.createSale})).toBeEnabled(); expect(screen.getByText("2 × $20.00")).toBeInTheDocument();
  if(kind==="stock") expect(notify.error.mock.calls[0][0]).toContain("SH-1-BLK-39"); else expect(notify.error).toHaveBeenCalledWith("Sale rejected");
  expect(screen.queryByText("Sale detail destination")).not.toBeInTheDocument();
});
it("preserves staff cart handoff and Back to Orders",async()=>{
  localStorage.setItem("user",JSON.stringify({role:"staff"})); localStorage.setItem(WALK_IN_CART_HANDOFF_KEY,JSON.stringify({items:[{product_id:1,product_variant_id:11,quantity:2}]}));
  await ready(); await screen.findByText("2 × $20.00"); expect(localStorage.getItem(WALK_IN_CART_HANDOFF_KEY)).toBeNull(); expect(notify.info).toHaveBeenCalledWith(langData.EN.cartTransferredToWalkInSale);
  fireEvent.click(screen.getByRole("link",{name:langData.EN.backToOrders})); expect(screen.getByText("Orders destination")).toBeInTheDocument(); expect(axios.post).not.toHaveBeenCalled();
});
it("preserves loading disable and load failure feedback",async()=>{
  vi.spyOn(console,"error").mockImplementation(()=>{}); let reject; axios.get.mockReturnValueOnce(new Promise((_,r)=>{reject=r;})); page();
  expect(screen.getByRole("button",{name:langData.EN.addSaleItem})).toBeDisabled();
  await act(async()=>reject(new Error("Failed"))); expect(notify.error).toHaveBeenCalledWith(langData.EN.failedToLoadProducts || langData.EN.failedToFetchOrders); expect(screen.getByRole("button",{name:langData.EN.createSale})).toBeDisabled();
});
it("preserves customer access restriction",async()=>{
  localStorage.setItem("user",JSON.stringify({role:"customer"})); page(); await screen.findByText("Home destination"); expect(axios.post).not.toHaveBeenCalled();
});
it.each(["EN", "KH", "CN"])("shows a localized selection preview only for a valid selection in %s", async lang => {
  const t=langData[lang]; const {container}=await ready(lang);
  expect(container.querySelector(".walk-in-selected-preview")).toBeNull();
  selectProduct(1,1,lang,null); expect(container.querySelector(".walk-in-selected-preview")).toBeNull();
  fireEvent.change(screen.getByLabelText(t.variant),{target:{value:"11"}});
  const preview=container.querySelector(".walk-in-selected-preview");
  expect(within(preview).getByRole("img",{name:"Shoes / Black / 39"})).toHaveAttribute("src","/shoe.png");
  for(const text of ["Shoes","SH-1-BLK-39","Black","39","4","$20.00",t.sku,t.color,t.size,t.availableStock,t.unitPrice]) expect(within(preview).getByText(text,{exact:true})).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(t.variant),{target:{value:""}}); expect(container.querySelector(".walk-in-selected-preview")).toBeNull();
  selectProduct(2,1,lang); expect(container.querySelector(".walk-in-selected-preview")).toHaveTextContent("HAT");
  fireEvent.change(screen.getByLabelText(t.product),{target:{value:""}}); expect(container.querySelector(".walk-in-selected-preview")).toBeNull();
  expect(axios.get).toHaveBeenCalledExactlyOnceWith("/products"); expect(axios.post).not.toHaveBeenCalled();
});
it("prefers variant images and updates preview image, attributes, stock and price immediately", async()=>{
  const second={id:13,variant_sku:"SH-1-BROWN-43",color:"Brown",size:"43",is_active:true,stock_quantity:6,selling_price:28,image_url:"/brown.png"};
  axios.get.mockResolvedValueOnce({data:[{...products[0],variants:[{...products[0].variants[0],image_url:"/black.png"},second]},products[1]]});
  const {container}=await ready(); selectProduct();
  expect(within(container.querySelector(".walk-in-selected-preview")).getByRole("img")).toHaveAttribute("src","/black.png");
  fireEvent.change(screen.getByLabelText(langData.EN.variant),{target:{value:"13"}});
  const preview=within(container.querySelector(".walk-in-selected-preview"));
  expect(preview.getByRole("img",{name:"Shoes / Brown / 43"})).toHaveAttribute("src","/brown.png");
  for(const value of ["SH-1-BROWN-43","Brown","43","6","$28.00"]) expect(preview.getByText(value,{exact:true})).toBeInTheDocument();
  expect(preview.queryByText("Black")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:langData.EN.addSaleItem}));
  expect(container.querySelector(".walk-in-selected-preview")).toBeNull();
  expect(within(container.querySelector(".walk-in-sale-items")).getByRole("img",{name:"Shoes / Brown / 43"})).toHaveAttribute("src","/brown.png");
  expect(screen.getByText("2 × $28.00")).toBeInTheDocument(); expect(axios.post).not.toHaveBeenCalled();
});
it("falls back from failed variant image to product image then decorative placeholder, and accepts a new source",async()=>{
  axios.get.mockResolvedValueOnce({data:[{...products[0],variants:[{...products[0].variants[0],image_url:"/broken-variant.png"}]},{...products[1],image_url:"/hat.png"}]});
  const {container}=await ready(); selectProduct(); const preview=within(container.querySelector(".walk-in-selected-preview"));
  fireEvent.error(preview.getByRole("img")); expect(preview.getByRole("img")).toHaveAttribute("src","/shoe.png");
  fireEvent.error(preview.getByRole("img")); expect(preview.queryByRole("img")).not.toBeInTheDocument();
  expect(container.querySelector(".walk-in-selected-preview .bi-box-seam")).toHaveAttribute("aria-hidden","true");
  selectProduct(2,1); expect(within(container.querySelector(".walk-in-selected-preview")).getByRole("img",{name:"Hat"})).toHaveAttribute("src","/hat.png");
});
it("keeps a placeholder in preview and summary when no image exists",async()=>{
  const {container}=await ready(); selectProduct(2,1);
  const preview=container.querySelector(".walk-in-selected-preview"); expect(within(preview).queryByRole("img")).not.toBeInTheDocument(); expect(preview.querySelector(".bi-box-seam")).toHaveAttribute("aria-hidden","true");
  fireEvent.click(screen.getByRole("button",{name:langData.EN.addSaleItem}));
  expect(container.querySelector(".walk-in-sale-items .bi-box-seam")).toBeInTheDocument(); expect(screen.getByText("1 × $5.00")).toBeInTheDocument();
});
