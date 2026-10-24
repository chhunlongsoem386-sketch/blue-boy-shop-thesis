// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const captured = vi.hoisted(() => ({ element: null, options: null, fail: false, providerFail: false }));
vi.mock("react-dom/client", async original => {
  const actual = await original();
  return { ...actual, default: { ...actual.default, createRoot: (_node, options) => {
    captured.options = options;
    return { render: element => { captured.element = element; } };
  } } };
});
vi.mock("./App", () => ({ default: () => {
  if (captured.fail) throw new Error("private-auth-data");
  return <p>Existing App content</p>;
} }));
vi.mock("./context/ThemeContext.jsx", () => ({ ThemeProvider: ({ children }) => {
  if (captured.providerFail) throw new Error("private-provider-data");
  return children;
} }));
vi.mock("react-toastify", () => ({ ToastContainer: () => null }));
vi.mock("axios", () => ({ default: { defaults: { headers: { common: {} } }, interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } } } }));
const script = readFileSync("index.html", "utf8").match(/<script id="bbs-startup-diagnostics">([\s\S]*?)<\/script>/)[1];
let listeners;
beforeEach(() => {
  vi.resetModules(); captured.element = null; captured.options = null; captured.fail = false; captured.providerFail = false;
  localStorage.clear(); listeners = [];
  const add = window.addEventListener.bind(window);
  vi.spyOn(window, "addEventListener").mockImplementation((...args) => { listeners.push(args); add(...args); });
  const addDocument = document.addEventListener.bind(document);
  vi.spyOn(document, "addEventListener").mockImplementation((...args) => { listeners.push(["document", ...args]); addDocument(...args); });
  document.body.innerHTML = '<div id="root"></div>';
});
afterEach(() => {
  cleanup();
  for (const args of listeners) {
    if (args[0] === "document") document.removeEventListener(...args.slice(1));
    else window.removeEventListener(...args);
  }
  vi.restoreAllMocks(); localStorage.clear();
  delete window.__BBS_STARTUP_STAGE__; delete window.__BBS_STARTUP_DIAGNOSTICS__;
  window.history.replaceState({}, "", "/");
});
function startAt(path) { window.history.replaceState({}, "", path); window.eval(script); }
it.each(["/telegram-app", "/home"])("main preserves successful App rendering at %s", async path => {
  startAt(path); await import("./main.jsx");
  render(captured.element, { onCaughtError: captured.options?.onCaughtError });
  expect(screen.getByText("Existing App content")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(Boolean(captured.options?.onCaughtError)).toBe(path === "/telegram-app");
});
it("main wraps App failures in the Telegram-only safe boundary", async () => {
  startAt("/telegram-app"); captured.fail = true;
  await import("./main.jsx"); render(captured.element, { onCaughtError: captured.options.onCaughtError });
  expect(screen.getByRole("alert")).toHaveTextContent("BBS-APP");
  expect(document.body.textContent).not.toContain("private-auth-data");
});
it("main wraps website App failures in the localized reload boundary", async () => {
  startAt("/home"); captured.fail = true;
  localStorage.setItem("lang", "EN");
  vi.spyOn(console, "error").mockImplementation(() => {});
  await import("./main.jsx"); render(captured.element, { onCaughtError: () => {} });
  expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
  expect(screen.getByRole("button", { name: "Reload page" })).toBeInTheDocument();
  expect(document.body.textContent).not.toContain("private-auth-data");
});
it("main renders normally when startup token storage is blocked", async () => {
  startAt("/telegram-app");
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
  await import("./main.jsx");
  render(captured.element, { onCaughtError: captured.options.onCaughtError });
  expect(screen.getByText("Existing App content")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(window.__BBS_STARTUP_STAGE__).toBe("READY");
});
it("main does not consult a legacy failed-state mount gate", async () => {
  startAt("/telegram-app");
  const hasFailed = vi.fn(() => true);
  window.__BBS_STARTUP_DIAGNOSTICS__.hasFailed = hasFailed;
  await import("./main.jsx");
  expect(hasFailed).not.toHaveBeenCalled();
  render(captured.element, { onCaughtError: captured.options.onCaughtError });
  expect(screen.getByText("Existing App content")).toBeInTheDocument();
});

it("main isolates a failed ThemeProvider from App and the outer fallback", async () => {
  startAt("/telegram-app"); captured.providerFail = true;
  await import("./main.jsx"); render(captured.element, { onCaughtError: captured.options.onCaughtError });
  expect(screen.getByRole("alert")).toHaveTextContent("BBS-PROVIDER");
  expect(document.body.textContent).not.toContain("private-provider-data");
  expect(document.body.textContent).not.toContain("BBS-APP");
  expect(document.body.textContent).not.toContain("BBS-RENDER");
});

it.each(["window-error", "unhandled-rejection", "telegram-sdk", "vite-hmr"])("React still mounts after an early %s", async source => {
  startAt("/telegram-app");
  const rejection = source === "unhandled-rejection" || source === "vite-hmr";
  const event = rejection ? new Event("unhandledrejection", { cancelable: true }) : new ErrorEvent("error", {
    message: "synthetic unrelated failure", filename: source === "telegram-sdk" ? "https://telegram.org/js/telegram-web-app.js" : "https://other.example/script.js", cancelable: true,
  });
  window.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);
  expect(document.getElementById("root").textContent).toBe("");
  await import("./main.jsx");
  expect(captured.element).not.toBeNull();
  render(captured.element, { onCaughtError: captured.options.onCaughtError });
  expect(screen.getByText("Existing App content")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(window.__BBS_STARTUP_STAGE__).toBe("READY");
});
