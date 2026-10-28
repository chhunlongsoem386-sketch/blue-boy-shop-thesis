// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { useState } from "react";
import { TelegramLanguageProvider } from "../context/TelegramLanguageContext";
import TelegramMiniAppHeader from "./TelegramMiniAppHeader";
import langData from "../lang";

const mockCartSummary = vi.hoisted(() => ({ value: { count: 2, total: 30 } }));
vi.mock("../hooks/useTelegramCartSummary", () => ({ default: () => mockCartSummary.value }));
vi.mock("./TelegramLanguageSelector", () => ({ default: () => <button type="button">Language</button> }));
vi.mock("./TelegramLogoutButton", () => ({ default: ({ label }) => <button type="button">{label}</button> }));
vi.mock("./UserAvatar", () => ({ default: () => <span aria-hidden="true">Avatar</span> }));
vi.mock("../utils/telegramSession", () => ({
  getTelegramSessionUser: () => ({ role: "customer", name: "BBS Customer", email: "customer@example.com" }),
}));

function Harness({ initialLang, theme = "light", initialPath = "/telegram-app/shop" }) {
  const [lang, setLang] = useState(initialLang);
  return <TelegramLanguageProvider lang={lang} setLang={setLang}><MemoryRouter initialEntries={[initialPath]}><div className="telegram-mini-app-shell" data-telegram-theme={theme}>
    <Routes>
      <Route path="/telegram-app/shop" element={<><TelegramMiniAppHeader /><p>Shop</p></>} />
      <Route path="/telegram-app/product/:id" element={<><TelegramMiniAppHeader /><p>Product</p></>} />
      <Route path="/telegram-app/cart" element={<><TelegramMiniAppHeader /><p>Cart page</p></>} />
      <Route path="/telegram-app/profile" element={<p>Telegram profile destination</p>} />
    </Routes>
  </div></MemoryRouter></TelegramLanguageProvider>;
}

afterEach(() => { cleanup(); vi.clearAllMocks(); mockCartSummary.value = { count: 2, total: 30 }; });

it.each(["EN", "KH", "CN"])("shows a localized Telegram-connected status link in the account menu (%s)", async lang => {
  render(<Harness initialLang={lang} />);
  fireEvent.click(screen.getByRole("button", { name: "BBS Customer" }));
  const link = screen.getByRole("link", { name: langData[lang].telegramConnectedMenuStatus });
  expect(link).toHaveAttribute("href", "/telegram-app/profile");
  expect(link.querySelector(".bi-telegram")).toHaveAttribute("aria-hidden", "true");
  expect(link.querySelector(".bi-check-circle-fill")).toHaveAttribute("aria-hidden", "true");
  fireEvent.click(link);
  expect(screen.getByText("Telegram profile destination")).toBeInTheDocument();
});

it("preserves the existing account-management menu without adding quick disconnect", () => {
  render(<Harness initialLang="EN" />);
  fireEvent.click(screen.getByRole("button", { name: "BBS Customer" }));
  const panel = document.querySelector(".telegram-mini-app-header__account-panel");
  expect(within(panel).getByRole("link", { name: langData.EN.myOrders })).toHaveAttribute("href", "/telegram-app/orders");
  expect(within(panel).getByRole("link", { name: langData.EN.telegramAccountsTitle })).toHaveAttribute("href", "/telegram-app/profile");
  expect(within(panel).queryByText(langData.EN.telegramManageDisconnect)).not.toBeInTheDocument();
});

it.each(["EN", "KH", "CN"])("shows a localized Mini App cart reminder on storefront routes (%s)", lang => {
  render(<Harness initialLang={lang} />);
  const reminder = document.querySelector(".telegram-cart-reminder");
  expect(reminder).toBeInTheDocument();
  expect(within(reminder).getByText(new RegExp(`${langData[lang].cart} \\(2\\)`))).toBeInTheDocument();
  expect(within(reminder).getByText("$30.00")).toBeInTheDocument();
  expect(within(reminder).getByRole("link", { name: new RegExp(langData[lang].viewCart) })).toHaveAttribute("href", "/telegram-app/cart");
});

it("shows the reminder on product detail and hides it on the Telegram Cart page", () => {
  const { unmount } = render(<Harness initialLang="EN" initialPath="/telegram-app/product/54" />);
  const reminder = document.querySelector(".telegram-cart-reminder");
  expect(reminder).toHaveClass("customer-cart-reminder");
  expect(within(reminder).getByRole("link", { name: /View Cart/ })).toHaveAttribute("href", "/telegram-app/cart");
  unmount();
  render(<Harness initialLang="EN" initialPath="/telegram-app/cart" />);
  expect(document.querySelector(".telegram-cart-reminder")).toBeNull();
});

it("hides the reminder when the Telegram cart is empty", () => {
  mockCartSummary.value = { count: 0, total: 0 };
  render(<Harness initialLang="EN" />);
  expect(document.querySelector(".telegram-cart-reminder")).toBeNull();
});

it.each(["light", "dark"])("keeps the connected status readable in Telegram %s theme", theme => {
  render(<Harness initialLang="EN" theme={theme} />);
  fireEvent.click(screen.getByRole("button", { name: "BBS Customer" }));
  const status = screen.getByRole("link", { name: langData.EN.telegramConnectedMenuStatus });
  expect(status.closest(".telegram-mini-app-shell")).toHaveAttribute("data-telegram-theme", theme);
  expect(getComputedStyle(status).color).not.toBe("");
  expect(getComputedStyle(status).backgroundColor).not.toBe("");
});
