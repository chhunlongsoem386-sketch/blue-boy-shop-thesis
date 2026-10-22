// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter, useLocation } from "react-router-dom";
import { TelegramLanguageProvider } from "../context/TelegramLanguageContext";
import langData from "../lang";
import TelegramFeaturedCarousel from "./TelegramFeaturedCarousel";

beforeEach(() => {
  // jsdom does not expose PointerEvent; retain the coordinates and pointer identity.
  class TestPointerEvent extends MouseEvent {
    constructor(type, options) { super(type, options); this.pointerId = options.pointerId ?? 1; this.pointerType = options.pointerType ?? "touch"; this.isPrimary = options.isPrimary ?? true; }
  }
  vi.stubGlobal("PointerEvent", TestPointerEvent);
});
const originalMatchMedia = Object.getOwnPropertyDescriptor(window, "matchMedia");
const originalHidden = Object.getOwnPropertyDescriptor(document, "hidden");
afterEach(() => {
  cleanup(); vi.useRealTimers(); vi.unstubAllGlobals();
  if (originalMatchMedia) Object.defineProperty(window, "matchMedia", originalMatchMedia);
  else delete window.matchMedia;
  if (originalHidden) Object.defineProperty(document, "hidden", originalHidden);
  else delete document.hidden;
});
const item = (id, overrides = {}) => ({ id, name: `Product ${id}`, is_active: true, image_url: `/storage/${id}.jpg`, selling_price: 65, original_price: 95, category: { name: "Men's Clothes" }, ...overrides });
const products = [item(49), item(50), item(51)];
function Location() { return <p data-testid="location">{useLocation().pathname}</p>; }
function setup(items = products, code = "EN") {
  const view = (items, code) => <MemoryRouter initialEntries={["/telegram-app/shop"]}>
    <TelegramLanguageProvider lang={code} setLang={() => {}}><TelegramFeaturedCarousel products={items} /></TelegramLanguageProvider><Location />
  </MemoryRouter>;
  const result = render(view(items, code));
  return { ...result, update: (items, code = "EN") => result.rerender(view(items, code)) };
}
const next = () => fireEvent.click(screen.getByRole("button", { name: "Next" }));
const previous = () => fireEvent.click(screen.getByRole("button", { name: "Previous" }));
const productLink = () => screen.getByRole("link");
const swipe = (dx, dy = 0, pointerType = "touch") => {
  const link = productLink();
  fireEvent.pointerDown(link, { pointerId: 7, pointerType, clientX: 100, clientY: 100, button: 0 });
  fireEvent.pointerUp(link, { pointerId: 7, pointerType, clientX: 100 + dx, clientY: 100 + dy, button: 0 });
};

it("preserves catalog order and selects at most eight active products with usable image URLs", () => {
  const items = [item(99, { is_active: false }), item(98, { image_url: "" }), item(97, { image_url: "   " }), item(96, { image_url: null }), item(95, { image_url: 1 }), item(94, { image_url: "javascript:alert(1)" }), ...Array.from({ length: 10 }, (_, i) => item(20 - i))];
  setup(items);
  expect(screen.getAllByRole("button", { name: /^Page / })).toHaveLength(8);
  for (let i = 0; i < 8; i++) {
    expect(productLink()).toHaveAttribute("href", `/telegram-app/product/${20 - i}`);
    next();
  }
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/20");
});
it("one slide hides arrows and indicators", () => {
  setup([item(49)]);
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/49");
});
it("next, previous and dots select products and indicate the current slide", () => {
  setup();
  next(); expect(productLink()).toHaveAttribute("href", "/telegram-app/product/50");
  previous(); expect(productLink()).toHaveAttribute("href", "/telegram-app/product/49");
  previous(); expect(productLink()).toHaveAttribute("href", "/telegram-app/product/51");
  fireEvent.click(screen.getByRole("button", { name: "Page 2" }));
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/50");
  expect(screen.getByRole("button", { name: "Page 2" })).toHaveAttribute("aria-current", "true");
  expect(screen.getByRole("button", { name: "Page 3" })).not.toHaveAttribute("aria-current");
});
it.each(["mouse", "touch", "pen"])("horizontal %s swipe changes slides and suppresses the generated click", pointerType => {
  setup();
  swipe(-70, 10, pointerType);
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/50");
  fireEvent.click(productLink(), { detail: 1 });
  expect(screen.getByTestId("location")).toHaveTextContent("/telegram-app/shop");
  swipe(70, 0, pointerType);
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/49");
});
it("does not slide for vertical scroll or a short drag, and never prevents pointer scrolling", () => {
  setup();
  const event = new PointerEvent("pointerdown", { pointerId: 7, clientX: 100, clientY: 100, button: 0, bubbles: true, cancelable: true });
  fireEvent(productLink(), event);
  expect(event.defaultPrevented).toBe(false);
  fireEvent.pointerUp(productLink(), { pointerId: 7, clientX: 120, clientY: 200 });
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/49");
  fireEvent.click(productLink(), { detail: 1 });
  expect(screen.getByTestId("location")).toHaveTextContent("/telegram-app/shop");
  swipe(-30);
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/49");
});
it("cancelled pointer gestures cannot change slides or open products", () => {
  setup();
  fireEvent.pointerDown(productLink(), { pointerId: 7, clientX: 100, clientY: 100 });
  fireEvent.pointerCancel(productLink(), { pointerId: 7 });
  fireEvent.pointerUp(productLink(), { pointerId: 7, clientX: 0, clientY: 100 });
  fireEvent.click(productLink(), { detail: 1 });
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/49");
  expect(screen.getByTestId("location")).toHaveTextContent("/telegram-app/shop");
});
it("keyboard arrows work and a keyboard link activation still works after a swipe", () => {
  setup();
  fireEvent.keyDown(productLink(), { key: "ArrowRight" });
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/50");
  fireEvent.keyDown(productLink(), { key: "ArrowLeft" });
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/49");
  swipe(-70);
  fireEvent.click(productLink(), { detail: 0 });
  expect(screen.getByTestId("location")).toHaveTextContent("/telegram-app/product/50");
});
it.each(["product", "Shop now"])("clicking %s opens the exact Telegram product route", target => {
  setup(); next();
  fireEvent.click(target === "product" ? screen.getByAltText("Product 50") : screen.getByText("Shop now"), { detail: 1 });
  expect(screen.getByTestId("location")).toHaveTextContent("/telegram-app/product/50");
});
it("uses website price formatting and Math.round discount calculation without descriptions", () => {
  setup([item(49, { description: "Not for the carousel" })]);
  expect(screen.getByText("$65.00")).toBeInTheDocument();
  expect(screen.getByText("$95.00").tagName).toBe("DEL");
  expect(screen.getByText("-32%")).toBeInTheDocument();
  expect(screen.queryByText("Not for the carousel")).not.toBeInTheDocument();
});
it.each([null, 0, 60, 65, "invalid", Infinity])("omits invalid/nonhigher original price %s", original_price => {
  setup([item(49, { original_price })]);
  expect(document.querySelector("del")).toBeNull();
  expect(document.querySelector(".telegram-featured__discount")).toBeNull();
});
it("does not render NaN prices and provides an image error fallback", () => {
  setup([item(49, { selling_price: "invalid" })]);
  expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
  fireEvent.error(screen.getByAltText("Product 49"));
  expect(screen.getByRole("img", { name: langData.EN.noProductImage })).toBeInTheDocument();
});
it("translates EN/KH/CN controls/categories live while keeping product, price and slide unchanged", () => {
  const view = setup(); next();
  for (const code of ["EN", "KH", "CN"]) {
    view.update(products, code);
    const t = langData[code];
    expect(screen.getByRole("region", { name: t.homeSlideshow })).toBeInTheDocument();
    expect(screen.getByText(t.categoryMensClothes)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: `${t.shopNow}: Product 50` })).toHaveAttribute("href", "/telegram-app/product/50");
    for (const name of [t.previous, t.next, `${t.page} 2`]) expect(screen.getByRole("button", { name })).toBeInTheDocument();
    expect(screen.getByText("$65.00")).toBeInTheDocument();
  }
});
it("empty or wholly ineligible products render no carousel shell", () => {
  const view = setup([]);
  expect(screen.queryByRole("region")).not.toBeInTheDocument();
  view.update([item(49, { image_url: null }), item(50, { is_active: false })]);
  expect(screen.queryByRole("region")).not.toBeInTheDocument();
});
it("falls back to the first eligible product if the selected product disappears", () => {
  const view = setup(); next();
  view.update([item(60), item(61)]);
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/60");
  next(); expect(productLink()).toHaveAttribute("href", "/telegram-app/product/61");
});
it("automatically advances every five seconds and wraps from the last slide to the first", () => {
  vi.useFakeTimers(); setup();
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/49");
  act(() => vi.advanceTimersByTime(4999));
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/49");
  act(() => vi.advanceTimersByTime(1));
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/50");
  act(() => vi.advanceTimersByTime(10000));
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/51");
  act(() => vi.advanceTimersByTime(5000));
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/49");
});
it("gives a manually selected slide a fresh five-second interval", () => {
  vi.useFakeTimers(); setup();
  act(() => vi.advanceTimersByTime(4000));
  next();
  act(() => vi.advanceTimersByTime(4999));
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/50");
  act(() => vi.advanceTimersByTime(1));
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/51");
});
it("pauses while hovered or actively touched, then resumes with a fresh interval", () => {
  vi.useFakeTimers(); setup();
  const region = screen.getByRole("region");
  act(() => vi.advanceTimersByTime(4000));
  fireEvent.pointerEnter(region, { pointerType: "mouse" });
  act(() => vi.advanceTimersByTime(10000));
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/49");
  fireEvent.pointerLeave(region, { pointerType: "mouse" });
  act(() => vi.advanceTimersByTime(5000));
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/50");

  fireEvent.pointerDown(productLink(), { pointerId: 7, pointerType: "touch", clientX: 100, clientY: 100 });
  act(() => vi.advanceTimersByTime(10000));
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/50");
  fireEvent.pointerUp(productLink(), { pointerId: 7, pointerType: "touch", clientX: 100, clientY: 100 });
  act(() => vi.advanceTimersByTime(5000));
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/51");
});
it("pauses while the document is hidden and restarts when it becomes visible", () => {
  vi.useFakeTimers();
  Object.defineProperty(document, "hidden", { configurable: true, value: true });
  setup();
  act(() => vi.advanceTimersByTime(15000));
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/49");
  Object.defineProperty(document, "hidden", { configurable: true, value: false });
  fireEvent(document, new Event("visibilitychange"));
  act(() => vi.advanceTimersByTime(4999));
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/49");
  act(() => vi.advanceTimersByTime(1));
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/50");
});
it("respects reduced-motion preference while keeping manual controls available", () => {
  vi.useFakeTimers();
  Object.defineProperty(window, "matchMedia", { configurable: true, value: vi.fn(() => ({ matches: true })) });
  setup();
  act(() => vi.advanceTimersByTime(15000));
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/49");
  next();
  expect(productLink()).toHaveAttribute("href", "/telegram-app/product/50");
});
it("cleans up its timer on unmount and does not create one for a single slide", () => {
  vi.useFakeTimers();
  const view = setup();
  expect(vi.getTimerCount()).toBe(1);
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
  setup([item(49)]);
  expect(vi.getTimerCount()).toBe(0);
});
