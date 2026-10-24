// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ApplicationErrorBoundary from "./ApplicationErrorBoundary";

function FailingPage() {
  throw new Error("private component stack must not be shown");
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

it("shows a localized reload fallback without exposing stack details", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  localStorage.setItem("lang", "KH");
  render(<ApplicationErrorBoundary><FailingPage /></ApplicationErrorBoundary>, { onCaughtError: () => {} });
  expect(screen.getByRole("alert")).toHaveTextContent("មានបញ្ហាមួយបានកើតឡើង");
  expect(screen.getByRole("button", { name: "ផ្ទុកទំព័រឡើងវិញ" })).toBeInTheDocument();
  expect(document.body.textContent).not.toContain("private component stack");
  expect(document.body.textContent).not.toContain("Error:");
});
