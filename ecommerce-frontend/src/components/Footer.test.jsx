// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import Footer from "./Footer";

beforeEach(() => {
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("hides the storefront footer on Verify Email while keeping it on normal shop routes", () => {
  const { container, unmount } = render(<MemoryRouter initialEntries={["/verify-email"]}><Footer lang="EN" /></MemoryRouter>);
  expect(container.querySelector("footer")).toBeNull();

  unmount();
  render(<MemoryRouter initialEntries={["/home"]}><Footer lang="EN" /></MemoryRouter>);
  expect(screen.getByRole("contentinfo")).toBeInTheDocument();
});
