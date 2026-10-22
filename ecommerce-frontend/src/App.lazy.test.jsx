// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import axios from "axios";
import App from "./App";
import TelegramStartupErrorBoundary from "./components/TelegramStartupErrorBoundary";
import TelegramEntryRoute from "./pages/TelegramEntryRoute";

const loaded = vi.hoisted(() => ({ pages: [], resolveHome: null, entryComponent: null, entryRoute: null, failure: null }));
vi.mock("./pages/TelegramEntryRoute", async importOriginal => {
  const actual = await importOriginal();
  loaded.entryRoute = vi.fn(actual.default);
  return { ...actual, default: loaded.entryRoute };
});
vi.mock("./ProductAdmin", async () => {
  loaded.pages.push("ProductAdmin");
  await new Promise(resolve => { loaded.resolveHome = resolve; });
  return { default: ({ mode }) => <p>Products {mode}</p> };
});
vi.mock("./pages/Dashboard", () => { loaded.pages.push("Dashboard"); return { default: () => <p>Dashboard route</p> }; });
vi.mock("./pages/Invoice", () => { loaded.pages.push("Invoice"); return { default: ({ mode }) => <p>Invoice {mode || "customer"}</p> }; });
vi.mock("./pages/AdminReports", () => { loaded.pages.push("Reports"); return { default: () => <p>Reports route</p> }; });
vi.mock("./pages/AdminInvoices", () => { loaded.pages.push("AdminInvoices"); return { default: () => <p>Invoices route</p> }; });
vi.mock("./pages/Login", () => ({ default: () => <p>Login route</p> }));
vi.mock("./pages/Checkout", () => ({ default: () => <p>Checkout route</p> }));
vi.mock("./pages/CheckoutShippingAddress", () => ({
  CheckoutShippingAddress: () => <p>Address selection route</p>,
  CheckoutShippingAddressEditor: () => <p>Address editor route</p>,
}));
vi.mock("./pages/AbaPayment", () => ({ default: () => <p>ABA route</p> }));
vi.mock("./pages/PaymentSimulator", () => ({ default: () => <p>Simulator route</p> }));
vi.mock("./pages/TelegramMiniApp", async importOriginal => {
  const actual = await importOriginal();
  loaded.entryComponent = vi.fn(() => {
    if (loaded.failure === "outer") throw new Error("private-token private-initData private-challenge https://private.test");
    if (loaded.failure === "internal") return <TelegramStartupErrorBoundary errorCode="BBS-ENTRY-GOOGLE"><FailingChild /></TelegramStartupErrorBoundary>;
    return <p>Telegram entry test render</p>;
  });
  return { ...actual, default: loaded.entryComponent };
});
vi.mock("./pages/TelegramProductDetail", () => ({ default: () => <p>Telegram product route</p> }));
vi.mock("./pages/TelegramCheckout", () => ({ default: () => <p>Telegram checkout route</p> }));
vi.mock("./pages/TelegramAbaPayment", () => ({ default: () => <p>Telegram payment route</p> }));
vi.mock("./components/Navbar", () => ({ default: () => <nav>Website navbar</nav> }));
vi.mock("./components/Footer", () => ({ default: () => <footer>Website footer</footer> }));
vi.mock("./layouts/AdminLayout", () => ({ default: ({ children }) => <main>{children}</main> }));
vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn(), create: vi.fn() } }));

afterEach(() => { cleanup(); localStorage.clear(); window.history.replaceState({}, "", "/"); loaded.failure = null; vi.restoreAllMocks(); vi.clearAllMocks(); });
function FailingChild() {
  throw new Error("private-token private-initData private-challenge https://private.test");
}
async function navigate(path, text) {
  await act(async () => { window.history.pushState({}, "", path); window.dispatchEvent(new PopStateEvent("popstate")); });
  await screen.findByText(text);
}
function signedIn(role) {
  const user = { id: 1, role };
  localStorage.setItem("token", `${role}-token`);
  localStorage.setItem("user", JSON.stringify(user));
  axios.get.mockResolvedValue({ data: user });
}

it("renders the Telegram entry through its production wrapper without isolation UI", () => {
  expect(loaded.pages).toEqual([]);
  window.history.replaceState({}, "", "/telegram-app");
  render(<App />);
  const child = screen.getByText("Telegram entry test render");
  expect(child).toBeInTheDocument();
  expect(loaded.entryRoute).toHaveBeenCalled();
  expect(loaded.entryComponent).toHaveBeenCalled();
  expect(window.location.pathname).toBe("/telegram-app");
  expect(document.body).not.toHaveTextContent(/ISOLATION-|Telegram iOS isolation|Telegram entry bootstrap OK/);
  expect(document.querySelector("[data-isolation-exports], [data-isolation-entry-component]")).toBeNull();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  expect(screen.queryByText("Website navbar")).not.toBeInTheDocument();
  expect(axios.get).not.toHaveBeenCalled();
  expect(axios.post).not.toHaveBeenCalled();
  expect(axios.create).not.toHaveBeenCalled();
  expect(loaded.pages).toEqual([]);
});

it.each([
  ["outer", "BBS-ENTRY"],
  ["internal", "BBS-ENTRY-GOOGLE"],
])("preserves the safe %s boundary fallback without exposing exception details", (failure, code) => {
  loaded.failure = failure;
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.history.replaceState({}, "", "/telegram-app");
  // Render without App's outer boundary to verify the route's local protection.
  render(<TelegramEntryRoute />, { onCaughtError: () => {} });
  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent("Blue Boy Shop");
  expect(alert).toHaveTextContent(`Error code: ${code}`);
  expect(document.body).not.toHaveTextContent(/ISOLATION-|Telegram iOS isolation/);
  for (const secret of ["private-token", "private-initData", "private-challenge", "https://private.test"]) {
    expect(document.body).not.toHaveTextContent(secret);
  }
});

it("keeps other pages lazy, with a localized fallback and no Admin/PDF/chart startup", async () => {
  expect(loaded.pages).toEqual([]);
  localStorage.setItem("lang", "EN");
  window.history.replaceState({}, "", "/home");
  render(<App />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading...");
  await act(async () => { await vi.waitFor(() => expect(loaded.resolveHome).toBeTypeOf("function")); loaded.resolveHome(); });
  await screen.findByText("Products shop");
  expect(loaded.pages).toEqual(["ProductAdmin"]);
  await navigate("/telegram-app", "Telegram entry test render");
  expect(loaded.pages).toEqual(["ProductAdmin"]);
  expect(screen.queryByText("Website navbar")).not.toBeInTheDocument();
  await navigate("/telegram-app/product/49", "Telegram product route");
  expect(loaded.pages).not.toContain("Dashboard");
  expect(loaded.pages).not.toContain("Invoice");
  expect(loaded.pages).not.toContain("Reports");
  await navigate("/login", "Login route");
  expect(screen.getByText("Website navbar")).toBeInTheDocument();
});

it("preserves Admin authorization and selected Admin/Invoice route props", async () => {
  window.history.replaceState({}, "", "/dashboard");
  render(<App />);
  await screen.findByText("Login route");
  expect(loaded.pages).not.toContain("Dashboard");
  signedIn("admin");
  await navigate("/dashboard", "Dashboard route");
  expect(axios.get).toHaveBeenCalledWith("/me");
  await navigate("/admin/invoices", "Invoices route");
  await navigate("/admin/orders/134", "Invoice admin");
  await navigate("/admin/reports", "Reports route");
});

it("preserves customer guards, named address exports and payment route destinations", async () => {
  signedIn("customer");
  window.history.replaceState({}, "", "/checkout");
  render(<App />);
  await screen.findByText("Checkout route");
  await navigate("/checkout/shipping-address", "Address selection route");
  await navigate("/checkout/shipping-address/new", "Address editor route");
  await navigate("/aba-payment/reference", "ABA route");
  await navigate("/payment-simulator/reference", "Simulator route");
  await navigate("/orders/134", "Invoice customer");
  await navigate("/telegram-app/checkout", "Telegram checkout route");
  await navigate("/telegram-app/payment/reference", "Telegram payment route");
  expect(screen.queryByText("Website navbar")).not.toBeInTheDocument();
});
