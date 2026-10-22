// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { useEffect } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import TelegramStartupErrorBoundary from "./TelegramStartupErrorBoundary";
import { markTelegramStartup, observeTelegramSetup } from "../utils/telegramStartup";
import TelegramActivationLayout from "./TelegramActivationLayout";
import TelegramMiniApp from "../pages/TelegramMiniApp";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axios from "axios";

vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn() } }));
const html = readFileSync("index.html", "utf8");
const earlyScript = html.match(/<script id="bbs-startup-diagnostics">([\s\S]*?)<\/script>/)[1];
const secret = "private-token initData=private-launch challenge_secret=private-challenge user@example.test password";
let domains = [];
function early(path = "/telegram-app", root = true) {
  const dom = new JSDOM(root ? '<div id="root"></div>' : "", { url: `https://bbs.example${path}`, runScripts: "outside-only" });
  domains.push(dom);
  dom.window.eval(earlyScript);
  return dom.window;
}
function install() {
  window.history.replaceState({}, "", "/telegram-app");
  window.eval(earlyScript);
}
function Crashes({ effect = false }) {
  useEffect(() => { if (effect) throw new Error(secret); }, [effect]);
  if (!effect) throw new Error(secret);
  return <p>Before failure</p>;
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  axios.create.mockReturnValue({ post: vi.fn().mockResolvedValue({ data: { valid: false } }) });
});
afterEach(() => {
  cleanup(); domains.forEach(dom => dom.window.close()); domains = [];
  delete window.__BBS_STARTUP_STAGE__; delete window.__BBS_STARTUP_DIAGNOSTICS__;
  delete window.Telegram; localStorage.clear(); sessionStorage.clear();
  window.history.replaceState({}, "", "/"); vi.restoreAllMocks();
});
it("installs the classic diagnostic before theme, Telegram SDK and application scripts", () => {
  expect(html.indexOf('id="bbs-startup-diagnostics"')).toBeLessThan(html.indexOf("bbs-theme-init"));
  expect(html.indexOf('id="bbs-startup-diagnostics"')).toBeLessThan(html.indexOf("telegram-web-app.js"));
  expect(earlyScript).not.toMatch(/\?\.|\b(?:const|let)\b|=>/);
});
it.each(["error", "unhandledrejection"])("ignores unrelated %s without inspecting error contents or telemetry", type => {
  const browser = early();
  browser.fetch = vi.fn(); browser.navigator.sendBeacon = vi.fn();
  const xhr = vi.spyOn(browser.XMLHttpRequest.prototype, "open");
  const log = vi.spyOn(browser.console, "error");
  const event = new browser.Event(type, { cancelable: true });
  const inspect = vi.fn(() => { throw new Error("must not read error contents"); });
  for (const key of ["error", "reason", "message", "filename"]) Object.defineProperty(event, key, { get: inspect });
  browser.dispatchEvent(event);
  expect(browser.document.body.textContent).not.toContain("BBS-STARTUP");
  expect(browser.__BBS_STARTUP_STAGE__).toBe("BOOT");
  expect(event.defaultPrevented).toBe(false);
  expect(inspect).not.toHaveBeenCalled(); expect(browser.fetch).not.toHaveBeenCalled();
  expect(browser.navigator.sendBeacon).not.toHaveBeenCalled(); expect(xhr).not.toHaveBeenCalled(); expect(log).not.toHaveBeenCalled();
});
it("installs no global fatal listeners or DOM fallback", () => {
  const browser = early();
  const addWindow = vi.spyOn(browser, "addEventListener");
  const addDocument = vi.spyOn(browser.document, "addEventListener");
  browser.eval(earlyScript);
  expect(addWindow).not.toHaveBeenCalled(); expect(addDocument).not.toHaveBeenCalled();
  expect(browser.__BBS_STARTUP_DIAGNOSTICS__.hasFailed).toBeUndefined();
  expect(earlyScript).not.toContain("BBS-STARTUP");
  expect(earlyScript).not.toContain("getElementById");
});
it.each(["BOOT", "REACT_MOUNTED", "TELEGRAM_SETUP", "READY"])("unrelated events cannot overwrite the root at %s", stage => {
  const browser = early(); browser.__BBS_STARTUP_DIAGNOSTICS__.mark(stage);
  browser.document.getElementById("root").textContent = "Existing root content";
  browser.dispatchEvent(new browser.ErrorEvent("error", { message: secret, error: new Error(secret) }));
  browser.dispatchEvent(new browser.Event("unhandledrejection"));
  browser.document.dispatchEvent(new browser.Event("DOMContentLoaded"));
  expect(browser.document.getElementById("root").textContent).toBe("Existing root content");
});
it("retains the direct main entry with no Step 17G bootstrap mechanism", () => {
  expect(html).toContain('<script type="module" src="/src/main.jsx"></script>');
  expect(html).not.toContain("bootstrap.js");
  expect(existsSync("src/bootstrap.js")).toBe(false);
  expect(existsSync("src/bootstrap.test.js")).toBe(false);
  expect(readFileSync("vite.config.js", "utf8")).not.toContain("bbs-bootstrap-script-failure");
  const main = readFileSync("src/main.jsx", "utf8");
  expect(main).not.toContain("hasFailed");
  expect(main).not.toMatch(/import\s*\(/);
});
it("does not install on website routes, hide images or replace a successful startup", () => {
  const website = early("/home"); expect(website.__BBS_STARTUP_DIAGNOSTICS__).toBeUndefined();
  const browser = early();
  browser.document.getElementById("root").textContent = "Working UI";
  const image = browser.document.createElement("img"); browser.document.body.appendChild(image);
  image.dispatchEvent(new browser.Event("error", { bubbles: true }));
  expect(browser.document.getElementById("root").textContent).toBe("Working UI");
  browser.__BBS_STARTUP_DIAGNOSTICS__.mark("READY");
  browser.dispatchEvent(new browser.Event("unhandledrejection"));
  expect(browser.document.getElementById("root").textContent).toBe("Working UI");
});
it("normal React startup renders children unchanged and reaches READY", () => {
  install(); render(<TelegramStartupErrorBoundary><p>Normal application</p></TelegramStartupErrorBoundary>);
  expect(screen.getByText("Normal application")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(window.__BBS_STARTUP_STAGE__).toBe("READY");
});
it.each([false, true])("React render/mount exception displays only BBS-RENDER (effect=%s)", effect => {
  install(); render(<TelegramStartupErrorBoundary><Crashes effect={effect} /></TelegramStartupErrorBoundary>, { onCaughtError: () => {} });
  expect(screen.getByRole("alert")).toHaveTextContent("BBS-RENDER");
  expect(document.body.textContent).not.toContain(secret);
  expect(document.body.textContent).not.toContain("Error:");
  expect(document.body.textContent).not.toContain("Crashes");
  expect(axios.create).not.toHaveBeenCalled();
});
it.each(["ready", "themeChanged", "activated"])("survives an unsupported Telegram %s setup call", broken => {
  install();
  window.Telegram = { WebApp: { platform: "tdesktop", colorScheme: "dark", ready: () => { if (broken === "ready") throw new Error(secret); },
    onEvent: event => { if (event === broken) throw new Error(secret); }, offEvent: vi.fn(), initDataUnsafe: {} } };
  render(<TelegramStartupErrorBoundary><MemoryRouter initialEntries={["/telegram-app"]}><Routes>
    <Route element={<TelegramActivationLayout lang="EN" setLang={vi.fn()} />}><Route path="/telegram-app" element={<TelegramMiniApp />} /></Route>
  </Routes></MemoryRouter></TelegramStartupErrorBoundary>, { onCaughtError: () => {} });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(window.__BBS_STARTUP_STAGE__).toBe("READY");
  expect(document.body.textContent).not.toContain(secret);
});
it("Chrome preview still shows the normal entry with no Telegram object", () => {
  install(); render(<TelegramStartupErrorBoundary><MemoryRouter initialEntries={["/telegram-app"]}><Routes>
    <Route element={<TelegramActivationLayout lang="EN" setLang={vi.fn()} />}><Route path="/telegram-app" element={<TelegramMiniApp />} /></Route>
  </Routes></MemoryRouter></TelegramStartupErrorBoundary>);
  expect(screen.getByRole("heading", { name: "Blue Boy Shop" })).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument(); expect(window.__BBS_STARTUP_STAGE__).toBe("READY");
});
it("stage helper is inert when diagnostics are not installed", () => {
  markTelegramStartup("TELEGRAM_SETUP"); expect(window.__BBS_STARTUP_STAGE__).toBeUndefined();
});

it("still diagnoses an unexpected setup error without displaying its cause", () => {
  function UnexpectedSetup() {
    useEffect(() => { observeTelegramSetup(() => { throw new Error(secret); }); }, []);
    return null;
  }
  install(); render(<TelegramStartupErrorBoundary><UnexpectedSetup /></TelegramStartupErrorBoundary>, { onCaughtError: () => {} });
  expect(screen.getByRole("alert")).toHaveTextContent("BBS-TELEGRAM");
  expect(document.body.textContent).not.toContain(secret);
});

it.each(["BBS-PROVIDER", "BBS-APP", "BBS-ACTIVATION", "BBS-LANGUAGE", "BBS-ENTRY"])("nearest fixed boundary reports %s without exposing error/stack contents", errorCode => {
  install();
  render(<TelegramStartupErrorBoundary><TelegramStartupErrorBoundary errorCode={errorCode}><Crashes /></TelegramStartupErrorBoundary></TelegramStartupErrorBoundary>, { onCaughtError: () => {} });
  expect(screen.getByRole("alert")).toHaveTextContent(errorCode);
  expect(document.body.textContent).not.toContain("BBS-RENDER");
  expect(document.body.textContent).not.toContain(secret);
  expect(document.body.textContent).not.toContain("Crashes");
});
it("arbitrary errorCode props are never displayed", () => {
  install(); render(<TelegramStartupErrorBoundary errorCode={secret}><Crashes /></TelegramStartupErrorBoundary>, { onCaughtError: () => {} });
  expect(screen.getByRole("alert")).toHaveTextContent("BBS-RENDER");
  expect(document.body.textContent).not.toContain(secret);
});
it("successful nested boundaries add neither DOM nor startup-stage effects", () => {
  install(); const marker = vi.spyOn(window.__BBS_STARTUP_DIAGNOSTICS__, "mark");
  const view = render(<TelegramStartupErrorBoundary errorCode="BBS-ENTRY"><p>Unchanged UI</p></TelegramStartupErrorBoundary>);
  expect(view.container.innerHTML).toBe("<p>Unchanged UI</p>");
  expect(marker).not.toHaveBeenCalled();
});
