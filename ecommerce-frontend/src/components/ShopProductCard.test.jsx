// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import ShopProductCard from "./ShopProductCard";
import { TelegramLanguageProvider } from "../context/TelegramLanguageContext";
import langData from "../lang";

afterEach(cleanup);
it("translates image fallback live and preserves database name, prices and discount", () => {
  const product = { name: "Original DB name", image_url: "/photo.jpg", selling_price: 20, original_price: 25 };
  const view = lang => <TelegramLanguageProvider lang={lang} setLang={() => {}}><ShopProductCard product={product} /></TelegramLanguageProvider>;
  const { rerender } = render(view("EN"));
  expect(screen.getByAltText(product.name)).toHaveAttribute("src", product.image_url);
  fireEvent.error(screen.getByAltText(product.name));
  for (const lang of ["EN", "KH", "CN"]) {
    rerender(view(lang));
    expect(screen.getByRole("img", { name: langData[lang].noProductImage })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: product.name })).toBeInTheDocument();
    expect(screen.getByText("$20.00")).toBeInTheDocument();
    expect(screen.getByText("$25.00")).toBeInTheDocument();
    expect(screen.getByText("-20%")).toBeInTheDocument();
  }
});

it.each([
  ["EN", "Premium everyday cotton shirt with an exceptionally long product name for comfortable shopping"],
  ["KH", "អាវបុរសគុណភាពខ្ពស់សម្រាប់ពាក់ប្រចាំថ្ងៃ មានផាសុកភាព និងការរចនាដ៏ស្រស់ស្អាត"],
  ["CN", "优质日常舒适纯棉男士衬衫超长商品名称用于检查完整名称及两行显示"],
])("keeps the full long %s product name accessible while the visual heading can clamp", (lang, name) => {
  render(<TelegramLanguageProvider lang={lang} setLang={() => {}}><ShopProductCard product={{ name, image_url: "/shirt.jpg", selling_price: 22, original_price: 30 }} /></TelegramLanguageProvider>);
  const heading = screen.getByRole("heading", { name });
  expect(heading).toHaveAttribute("title", name);
  expect(heading).toHaveTextContent(name);
  expect(screen.getByAltText(name)).toHaveAttribute("loading", "lazy");
  expect(screen.getByText("$22.00").tagName).toBe("STRONG");
  expect(screen.getByText("$30.00").tagName).toBe("DEL");
  expect(screen.getByText("-27%")).toHaveClass("telegram-shop__discount");
  const card = screen.getByRole("article");
  expect(card.querySelector(".telegram-shop__card-media")).toContainElement(screen.getByAltText(name));
  expect(card.querySelector(".telegram-shop__card-meta")).toContainElement(screen.getByText("-27%"));
});

it.each([undefined, 0, 20, 22])("renders a product without a discount when original price is %s", original_price => {
  render(<TelegramLanguageProvider lang="EN" setLang={() => {}}><ShopProductCard product={{ name: "Everyday shirt", selling_price: 22, original_price }} /></TelegramLanguageProvider>);
  expect(screen.getByRole("heading", { name: "Everyday shirt" })).toBeInTheDocument();
  expect(screen.getByText("$22.00")).toBeInTheDocument();
  expect(document.querySelector("del")).toBeNull();
  expect(document.querySelector(".telegram-shop__discount")).toBeNull();
  expect(document.querySelector(".telegram-shop__card-meta")).toBeEmptyDOMElement();
  expect(screen.getByRole("img", { name: langData.EN.noProductImage })).toHaveTextContent("E");
});

it("retains the existing rounded discount calculation", () => {
  render(<TelegramLanguageProvider lang="EN" setLang={() => {}}><ShopProductCard product={{ name: "Shirt", selling_price: 65, original_price: 95 }} /></TelegramLanguageProvider>);
  expect(screen.getByText("-32%")).toBeInTheDocument();
});

it("recovers from a failed image when the product image URL changes", () => {
  const view = image_url => <TelegramLanguageProvider lang="EN" setLang={() => {}}><ShopProductCard product={{ name: "Shirt", image_url, selling_price: 22 }} /></TelegramLanguageProvider>;
  const { rerender } = render(view("/first.jpg"));
  fireEvent.error(screen.getByAltText("Shirt"));
  expect(screen.getByRole("img", { name: langData.EN.noProductImage })).toBeInTheDocument();
  rerender(view("/replacement.jpg"));
  expect(screen.getByAltText("Shirt")).toHaveAttribute("src", "/replacement.jpg");
  expect(screen.queryByRole("img", { name: langData.EN.noProductImage })).not.toBeInTheDocument();
});
