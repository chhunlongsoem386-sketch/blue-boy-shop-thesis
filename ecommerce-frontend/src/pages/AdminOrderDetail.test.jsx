// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axios from "axios";
import langData from "../lang";
import AdminOrderDetail from "./AdminOrderDetail";

vi.mock("axios", () => ({ default: { get: vi.fn(), put: vi.fn() } }));
vi.mock("../utils/notify", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

const order = {
  id: 134,
  status: "pending",
  created_at: "2026-09-29T10:00:00Z",
  updated_at: "2026-09-29T10:00:00Z",
  customer_name: "BBS Customer",
  customer_phone: "012345678",
  customer_email: "customer@example.test",
  order_type: "online",
  payment_method: "ABA",
  is_checked: false,
  items: [{ id: 1, product_name: "Snapshot item", product_code: "BBS-001", quantity: 1, price: 20 }],
  subtotal_amount: 20,
  discount_amount: 0,
  shipping_fee: 0,
  total_amount: 20,
};

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("keeps Admin Order Detail status controls and admin actions available", async () => {
  axios.get.mockImplementation(url => Promise.resolve({ data: url === "/products" ? [] : order }));
  const t = langData.EN;
  render(<MemoryRouter initialEntries={["/admin/orders/134/detail"]}>
    <Routes><Route path="/admin/orders/:id/detail" element={<AdminOrderDetail lang="EN" />} /></Routes>
  </MemoryRouter>);

  expect(await screen.findByText("Snapshot item")).toBeInTheDocument();
  expect(screen.getByRole("combobox", { name: t.updateOrderStatusAria.replace("{id}", 134) })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: t.markPaymentChecked })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: t.orderActions })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: t.viewInvoice })).toHaveAttribute("href", "/admin/orders/134");
  expect(screen.getAllByRole("link", { name: t.printInvoice })[0]).toHaveAttribute("href", "/admin/orders/134");
  expect(screen.getAllByRole("link", { name: t.downloadPdf })[0]).toHaveAttribute("href", "/admin/orders/134");
});
