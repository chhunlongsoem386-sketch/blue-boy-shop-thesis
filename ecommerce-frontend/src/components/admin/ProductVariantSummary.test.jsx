// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import langData from "../../lang";
import ProductVariantSummary, { ProductVariantToggle } from "./ProductVariantSummary";

it("renders read-only variant fields, text status, and inactive state in a semantic table", () => {
  const t = langData.EN;
  render(<ProductVariantSummary
    id="shirt-variants"
    t={t}
    variants={[
      {
        id: 1,
        variant_sku: "SHIRT-S",
        color: "White",
        size: "S",
        stock_quantity: 5,
        stockStatusKey: "low",
      },
      {
        id: 2,
        variant_sku: "SHIRT-M",
        color: "Blue",
        size: "M",
        stock_quantity: 0,
        stockStatusKey: "out",
        is_active: false,
      },
    ]}
  />);

  const table = screen.getByRole("table", { name: `${t.productVariants}: 2` });
  expect(table).toHaveAttribute("id", "shirt-variants");
  expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
    t.variantSku,
    t.variantColor,
    t.variantSize,
    t.stock,
    t.status,
  ]);
  expect(screen.getByRole("row", { name: /SHIRT-S/ })).toHaveTextContent(t.lowStock);
  expect(screen.getByRole("row", { name: /SHIRT-M/ })).toHaveTextContent(t.outOfStock);
  expect(screen.getByRole("row", { name: /SHIRT-M/ })).toHaveTextContent(t.inactiveVariant);
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

it("exposes a keyboard-focusable disclosure control wired to the product row state", () => {
  const onToggle = vi.fn();
  render(<ProductVariantToggle
    count={4}
    t={langData.EN}
    expanded={false}
    controls="product-variants-4"
    onToggle={onToggle}
  />);

  const toggle = screen.getByRole("button", { name: "Product Variants: 4" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(toggle).toHaveAttribute("aria-controls", "product-variants-4");
  toggle.focus();
  expect(toggle).toHaveFocus();
  fireEvent.click(toggle);
  expect(onToggle).toHaveBeenCalledOnce();
});
