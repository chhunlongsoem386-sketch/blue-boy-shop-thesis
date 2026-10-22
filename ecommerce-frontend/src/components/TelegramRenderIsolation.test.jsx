// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { useEffect } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import App from "../App";
import TelegramStartupErrorBoundary from "./TelegramStartupErrorBoundary";
import axios from "axios";

const fault = vi.hoisted(() => ({ layer: null, mount: false }));
const secret = "token=private initData=private challenge_secret=private password=private https://private.example";
function FaultGate({ layer, children }) {
  useEffect(() => { if (fault.layer === layer && fault.mount) throw new Error(secret); }, [layer]);
  if (fault.layer === layer && !fault.mount) throw new Error(secret);
  return children;
}
vi.mock("./TelegramActivationLayout", async original => {
  const { default: Actual } = await original();
  return { default: props => <FaultGate layer="ACTIVATION"><Actual {...props} /></FaultGate> };
});
vi.mock("../context/TelegramLanguageContext", async original => {
  const { TelegramLanguageProvider: Actual } = await original();
  return { TelegramLanguageProvider: props => <FaultGate layer="LANGUAGE"><Actual {...props} /></FaultGate> };
});
vi.mock("../pages/TelegramMiniApp", () => ({ default: () => <FaultGate layer="ENTRY"><p>Normal entry content</p></FaultGate> }));
vi.mock("axios", () => ({ default: { defaults: { headers: { common: {} } }, create: vi.fn() } }));
beforeEach(() => {
  fault.layer = null; fault.mount = false; vi.clearAllMocks();
  window.history.replaceState({}, "", "/telegram-app"); localStorage.setItem("lang", "EN");
});
afterEach(() => { cleanup(); localStorage.clear(); window.history.replaceState({}, "", "/"); });
function start() {
  render(<TelegramStartupErrorBoundary><TelegramStartupErrorBoundary errorCode="BBS-PROVIDER"><TelegramStartupErrorBoundary errorCode="BBS-APP"><App /></TelegramStartupErrorBoundary></TelegramStartupErrorBoundary></TelegramStartupErrorBoundary>, { onCaughtError: () => {} });
}
it.each(["ACTIVATION", "LANGUAGE", "ENTRY"].flatMap(layer => [false, true].map(mount => [layer, mount])))("actual route hierarchy isolates %s (mount=%s)", (layer, mount) => {
  fault.layer = layer; fault.mount = mount; start();
  const fallback = screen.getByRole("alert");
  expect(fallback).toHaveTextContent(`Error code: BBS-${layer}`);
  expect(document.body.textContent).not.toContain(secret);
  expect(document.body.textContent).not.toContain("FaultGate");
  expect(document.body.textContent).not.toContain("BBS-RENDER");
  expect(screen.getAllByRole("alert")).toHaveLength(1);
  expect(axios.create).not.toHaveBeenCalled();
});
it("normal nested routes preserve entry rendering and navigation location", () => {
  start(); expect(screen.getByText("Normal entry content")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(window.location.pathname).toBe("/telegram-app"); expect(axios.create).not.toHaveBeenCalled();
});
