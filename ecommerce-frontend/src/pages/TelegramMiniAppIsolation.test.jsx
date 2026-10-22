// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { useEffect } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import TelegramMiniApp from "./TelegramMiniApp";
import TelegramStartupErrorBoundary from "../components/TelegramStartupErrorBoundary";
import { TelegramLanguageProvider } from "../context/TelegramLanguageContext";
import { clearTelegramSessionBinding } from "../utils/telegramSession";

const fault = vi.hoisted(() => ({ layer: null, effect: false, secret: "private-token initData=secret challenge=secret password=secret" }));
function FaultGate({ layer, children }) {
  useEffect(() => { if (fault.layer === layer && fault.effect) throw new Error(fault.secret); }, [layer]);
  if (fault.layer === layer && !fault.effect) throw new Error(fault.secret);
  return children;
}
vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } }, create: vi.fn() } }));
vi.mock("react-router-dom", async importOriginal => {
  const actual = await importOriginal();
  return { ...actual, useLocation: () => {
    if (fault.layer === "RUNTIME") throw new Error(fault.secret);
    return actual.useLocation();
  } };
});
vi.mock("../components/TelegramLanguageSelector", async importOriginal => {
  const { default: Actual } = await importOriginal();
  return { default: props => <FaultGate layer="LANGUI"><Actual {...props} /></FaultGate> };
});
vi.mock("../components/TelegramGoogleLink", async importOriginal => {
  const { default: Actual } = await importOriginal();
  return { default: props => <FaultGate layer="GOOGLE"><Actual {...props} /></FaultGate> };
});
vi.mock("../context/useTelegramLanguage", async importOriginal => {
  const actual = await importOriginal();
  return { ...actual, useTelegramLanguage: () => {
    const value = actual.useTelegramLanguage();
    return { ...value, t: new Proxy(value.t, { get(target, key) {
      const keys = { SHELL: "blueBoyShop", STATE: "telegramOpeningShop", LINK: "password", LOGIN: "telegramWelcomeBack" };
      if (keys[fault.layer] === key) throw new Error(fault.secret);
      return target[key];
    } }) };
  } };
});
vi.mock("../components/TelegramStartupErrorBoundary", async importOriginal => {
  const { default: Actual } = await importOriginal();
  return { default: props => {
    if (fault.layer === "OUTSIDE" && props.errorCode === "BBS-ENTRY-RUNTIME") throw new Error(fault.secret);
    return <Actual {...props} />;
  } };
});

let post;
beforeEach(() => {
  fault.layer = null; fault.effect = false;
  vi.stubEnv("VITE_TELEGRAM_TECHNICAL_DETAILS", undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
  post = vi.fn(async url => {
    if (url === "/telegram-mini-app/validate") return { data: { valid: true } };
    if (url === "/telegram-mini-app/link-status") return { data: { valid: true, linked: fault.layer === "LOGIN", account: { name: "Customer", email: "customer@example.test" } } };
    throw new Error("Unexpected request");
  });
  axios.create.mockReturnValue({ post });
  window.Telegram = { WebApp: { platform: "tdesktop", initData: "signed-launch", initDataUnsafe: {}, colorScheme: "dark", ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
});
afterEach(() => {
  cleanup(); clearTelegramSessionBinding(); localStorage.clear(); sessionStorage.clear();
  delete window.Telegram; vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.clearAllMocks();
});
function entry() {
  return render(<MemoryRouter initialEntries={[{ pathname: "/telegram-app", state: { telegramConnectExisting: fault.layer === "LINK" } }]}>
    <TelegramLanguageProvider lang="EN" setLang={vi.fn()}>
      <TelegramStartupErrorBoundary errorCode="BBS-ENTRY"><TelegramMiniApp /></TelegramStartupErrorBoundary>
    </TelegramLanguageProvider>
  </MemoryRouter>, { onCaughtError: () => {} });
}
it.each(["RUNTIME", "LANGUI", "GOOGLE", "LINK", "LOGIN", "SHELL", "STATE", "OUTSIDE"])("isolates the actual %s subtree with a fixed safe code", async layer => {
  fault.layer = layer;
  entry();
  const alert = await screen.findByRole("alert");
  const code = layer === "OUTSIDE" ? "BBS-ENTRY" : layer === "RUNTIME" ? "BBS-RUNTIME-ROUTER" : `BBS-ENTRY-${layer}`;
  expect(alert.textContent).toBe(`Blue Boy ShopUnable to load the Mini App.Error code: ${code}Please close and reopen the Mini App.`);
  expect(document.body.textContent).not.toContain(fault.secret);
  expect(document.body.textContent).not.toContain("FaultGate");
  expect(post.mock.calls.every(([url]) => ["/telegram-mini-app/validate", "/telegram-mini-app/link-status"].includes(url))).toBe(true);
});
it.each(["LANGUI", "GOOGLE"])("also isolates %s mount failures", async layer => {
  fault.layer = layer; fault.effect = true;
  entry();
  expect(await screen.findByRole("alert")).toHaveTextContent(`BBS-ENTRY-${layer}`);
  expect(document.body.textContent).not.toContain(fault.secret);
});
it("keeps the normal unlinked entry, theme and validation sequence unchanged", async () => {
  entry();
  expect(await screen.findByText("Shop and manage your orders directly in Telegram.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Browse Products" })).toHaveAttribute("href", "/telegram-app/shop");
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(post.mock.calls.map(([url]) => url)).toEqual(["/telegram-mini-app/validate", "/telegram-mini-app/link-status"]);
});
