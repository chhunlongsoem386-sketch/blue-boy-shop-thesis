// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it } from "vitest";
import CustomerCartReminder from "./CustomerCartReminder";

const labels = { cartLabel: "Cart", totalLabel: "Total", viewCartLabel: "View Cart" };
afterEach(cleanup);

it("renders cart quantity, total, and the supplied destination", () => {
  render(<MemoryRouter><CustomerCartReminder count={2} total={35} {...labels} /></MemoryRouter>);
  expect(screen.getByRole("complementary", { name: "Cart: 2, Total: $35.00" })).toBeInTheDocument();
  expect(screen.getByText("Cart (2)")).toBeInTheDocument();
  expect(screen.getByText(/35\.00/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "View Cart: 2" })).toHaveAttribute("href", "/cart");
});

it("keeps the action link and responsive class for a narrow Mini App width", () => {
  window.innerWidth = 320;
  render(<MemoryRouter><CustomerCartReminder count={2} total={35} className="telegram-cart-reminder" to="/telegram-app/cart" {...labels} /></MemoryRouter>);
  const reminder = screen.getByRole("complementary", { name: "Cart: 2, Total: $35.00" });
  expect(reminder).toHaveClass("customer-cart-reminder", "telegram-cart-reminder");
  expect(screen.getByRole("link", { name: "View Cart: 2" })).toHaveAttribute("href", "/telegram-app/cart");
});

it("hides when the cart is empty", () => {
  const { container } = render(<MemoryRouter><CustomerCartReminder count={0} total={0} {...labels} /></MemoryRouter>);
  expect(container.querySelector(".customer-cart-reminder")).toBeNull();
});
