// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import langData from "../lang";
import Wishlist from "./Wishlist";

vi.mock("axios", () => ({ default: { get: vi.fn(), delete: vi.fn() } }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const savedProduct = {
  id: 54,
  name: "BBS Shirt",
  product_code: "BBS-CL-054",
  selling_price: "22.00",
  original_price: "30.00",
  image_url: "/storage/products/shirt.jpg",
};

function CurrentPath() {
  const location = useLocation();
  return <output data-testid="current-path">{location.pathname}</output>;
}

function renderWishlist(lang = "EN") {
  return render(
    <MemoryRouter initialEntries={["/wishlist"]}>
      <Routes>
        <Route path="/wishlist" element={<Wishlist lang={lang} />} />
        <Route path="/product/54" element={<p>Product Detail destination</p>} />
        <Route path="/home" element={<p>Shop destination</p>} />
      </Routes>
      <CurrentPath />
    </MemoryRouter>
  );
}

beforeEach(() => {
  axios.get.mockResolvedValue({ data: [savedProduct] });
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  delete axios.defaults;
});

it("shows saved product details and opens its existing Product Detail route", async () => {
  axios.defaults = { baseURL: "https://api.example.test/api" };
  const { container } = renderWishlist();

  const productLink = await screen.findByRole("link", { name: /BBS Shirt/ });
  expect(productLink).toHaveAttribute("href", "/product/54");
  expect(productLink).toHaveTextContent("BBS-CL-054");
  expect(productLink).toHaveTextContent("$22.00");
  expect(container.querySelector(".customer-wishlist-image-wrap img")).toHaveAttribute(
    "src",
    "https://api.example.test/storage/products/shirt.jpg"
  );

  fireEvent.click(productLink);
  expect(await screen.findByText("Product Detail destination")).toBeInTheDocument();
});

it("shows the localized empty state and continue-shopping link", async () => {
  axios.get.mockResolvedValue({ data: [] });
  for (const lang of ["EN", "KH", "CN"]) {
    const view = renderWishlist(lang);
    expect(await screen.findByRole("heading", { name: langData[lang].wishlistEmptyTitle })).toBeInTheDocument();
    expect(screen.getByText(langData[lang].wishlistEmptyMessage)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: langData[lang].cartUi.continueShopping })).toHaveAttribute("href", "/home");
    view.unmount();
  }
});

it("removes a saved product and shows an empty state after a successful response", async () => {
  axios.delete.mockResolvedValue({});
  renderWishlist();
  await screen.findByRole("link", { name: /BBS Shirt/ });
  fireEvent.click(screen.getByRole("button", { name: langData.EN.removeFromWishlist }));

  await waitFor(() => expect(axios.delete).toHaveBeenCalledExactlyOnceWith("/me/wishlist/54"));
  expect(await screen.findByRole("heading", { name: langData.EN.wishlistEmptyTitle })).toBeInTheDocument();
  expect(toast.success).toHaveBeenCalledWith(langData.EN.removedFromWishlist);
});

it("restores a product when the remove request fails", async () => {
  axios.delete.mockRejectedValue(new Error("request failed"));
  renderWishlist();
  await screen.findByRole("link", { name: /BBS Shirt/ });
  fireEvent.click(screen.getByRole("button", { name: langData.EN.removeFromWishlist }));

  expect(await screen.findByRole("link", { name: /BBS Shirt/ })).toBeInTheDocument();
  expect(toast.error).toHaveBeenCalledWith(langData.EN.wishlistUpdateFailed);
});

it("shows localized loading and failure states", async () => {
  let rejectRequest;
  axios.get.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectRequest = reject; }));
  renderWishlist("KH");
  expect(screen.getByText(langData.KH.wishlistLoading)).toHaveAttribute("role", "status");
  rejectRequest(new Error("request failed"));

  expect(await screen.findByRole("alert")).toHaveTextContent(langData.KH.wishlistLoadFailed);
});
