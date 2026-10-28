// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import useTelegramCartSummary from "./useTelegramCartSummary";

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("axios", () => ({
  default: {
    defaults: { baseURL: "https://api.example.test/api" },
    create: vi.fn(() => ({ get: mocks.get })),
  },
}));
vi.mock("../utils/safeStorage", () => ({ safeLocalStorageGet: key => key === "token" ? "verified-token" : null }));
vi.mock("../utils/telegramSession", () => ({
  getTelegramSessionGeneration: () => 1,
  getTelegramSessionUser: () => ({ id: 7, role: "customer", email: "customer@example.test" }),
  invalidateTelegramSessionIfCurrent: vi.fn(),
}));

beforeEach(() => {
  window.Telegram = { WebApp: { initData: "verified-init-data" } };
  mocks.get.mockResolvedValue({ data: [
    { quantity: 2, product: { selling_price: 10 }, variant: { selling_price: 12 } },
    { quantity: 3, product: { selling_price: 5 }, variant: null },
  ] });
});
afterEach(() => { cleanup(); delete window.Telegram; vi.clearAllMocks(); });

it("summarizes the verified Telegram cart using quantity sum and the Cart page variant price rule", async () => {
  const { result } = renderHook(() => useTelegramCartSummary());
  await waitFor(() => expect(result.current).toMatchObject({ count: 5, total: 39 }));
  expect(mocks.get).toHaveBeenCalledWith("/cart", expect.objectContaining({
    headers: { Authorization: "Bearer verified-token" },
  }));
});
