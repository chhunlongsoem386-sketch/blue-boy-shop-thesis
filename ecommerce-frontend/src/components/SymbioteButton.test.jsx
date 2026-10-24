// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SymbioteButton from "./SymbioteButton";
import { nearestEdge } from "../utils/symbioteGeometry";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  [{ x: 150, y: 80 }, "top"],
  [{ x: 150, y: 220 }, "bottom"],
  [{ x: 80, y: 125 }, "left"],
  [{ x: 220, y: 125 }, "right"],
  [{ x: 82, y: 82 }, "left"],
  [{ x: 218, y: 82 }, "right"],
  [{ x: 82, y: 168 }, "left"],
  [{ x: 218, y: 168 }, "right"],
])("anchors the effect to the nearest edge at %j", (point, expected) => {
  expect(nearestEdge({ x: 100, y: 100, width: 100, height: 50 }, point)).toBe(expected);
});

it("keeps native form-submit behavior and renders its localized child content", () => {
  const onSubmit = vi.fn(event => event.preventDefault());
  render(<form onSubmit={onSubmit}><SymbioteButton type="submit" className="login-submit"><span>បញ្ចូល</span></SymbioteButton></form>);
  const button = screen.getByRole("button", { name: "បញ្ចូល" });
  expect(button).toHaveAttribute("type", "submit");
  expect(button).toHaveClass("login-submit");
  fireEvent.click(button);
  expect(onSubmit).toHaveBeenCalledOnce();
});

it("preserves disabled and loading behavior", () => {
  const onSubmit = vi.fn(event => event.preventDefault());
  const { rerender } = render(<form onSubmit={onSubmit}><SymbioteButton type="submit" disabled>Sign In</SymbioteButton></form>);
  const button = screen.getByRole("button", { name: "Sign In" });
  expect(button).toBeDisabled();
  fireEvent.click(button);
  expect(onSubmit).not.toHaveBeenCalled();

  rerender(<form onSubmit={onSubmit}><SymbioteButton type="submit" loading>Working</SymbioteButton></form>);
  expect(screen.getByRole("button", { name: "Working" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Working" })).toHaveAttribute("aria-busy", "true");
});

it("falls back to a normal working button when 2D canvas initialization fails", () => {
  const contextSpy = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  const onSubmit = vi.fn(event => event.preventDefault());
  const { container } = render(<form onSubmit={onSubmit}><SymbioteButton type="submit">Sign In</SymbioteButton></form>);
  const button = screen.getByRole("button", { name: "Sign In" });
  const canvas = button.querySelector("canvas");
  expect(canvas).toHaveAttribute("aria-hidden", "true");
  expect(getComputedStyle(canvas).pointerEvents).toBe("none");
  button.getBoundingClientRect = () => ({ left: 100, top: 100, right: 200, bottom: 150, width: 100, height: 50 });
  fireEvent.pointerMove(window, { clientX: 150, clientY: 125, pointerType: "mouse" });
  expect(contextSpy).toHaveBeenCalledOnce();
  fireEvent.click(button);
  expect(container.querySelector("form")).toBeInTheDocument();
  expect(button).toBeEnabled();
  expect(onSubmit).toHaveBeenCalledOnce();
});

it("does not initialize the canvas when reduced motion is requested", () => {
  vi.stubGlobal("matchMedia", vi.fn(query => ({
    matches: query === "(prefers-reduced-motion: reduce)",
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })));
  const contextSpy = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
  const { unmount } = render(<SymbioteButton>Sign In</SymbioteButton>);
  const button = screen.getByRole("button", { name: "Sign In" });
  button.getBoundingClientRect = () => ({ left: 100, top: 100, right: 200, bottom: 150, width: 100, height: 50 });
  fireEvent.pointerMove(window, { clientX: 150, clientY: 125, pointerType: "mouse" });
  expect(contextSpy).not.toHaveBeenCalled();
  unmount();
});

it("does not start desktop proximity physics for touch pointer events", () => {
  const contextSpy = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
  render(<SymbioteButton>Sign In</SymbioteButton>);
  const button = screen.getByRole("button", { name: "Sign In" });
  button.getBoundingClientRect = () => ({ left: 100, top: 100, right: 200, bottom: 150, width: 100, height: 50 });
  fireEvent.pointerMove(window, { clientX: 150, clientY: 125, pointerType: "touch" });
  expect(contextSpy).not.toHaveBeenCalled();
});

it("cancels its animation and removes the pointer listener on unmount", () => {
  const context = {};
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context);
  const request = vi.spyOn(window, "requestAnimationFrame").mockReturnValue(71);
  const cancel = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  const add = vi.spyOn(window, "addEventListener");
  const remove = vi.spyOn(window, "removeEventListener");
  const view = render(<SymbioteButton>Sign In</SymbioteButton>);
  const button = screen.getByRole("button", { name: "Sign In" });
  button.getBoundingClientRect = () => ({ left: 100, top: 100, right: 200, bottom: 150, width: 100, height: 50 });
  fireEvent.pointerMove(window, { clientX: 150, clientY: 125, pointerType: "mouse" });
  expect(request).toHaveBeenCalledOnce();
  const canvas = button.querySelector("canvas");
  expect(canvas.style.width).toBe("148px");
  expect(canvas.style.height).toBe("98px");
  const pointerListener = add.mock.calls.find(([type]) => type === "pointermove")?.[1];
  expect(pointerListener).toBeTypeOf("function");
  view.unmount();
  expect(cancel).toHaveBeenCalledWith(71);
  expect(remove).toHaveBeenCalledWith("pointermove", pointerListener);
});

it("retracts and hides the effect after the pointer leaves", () => {
  const context = {
    setTransform: vi.fn(), clearRect: vi.fn(), save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(),
    moveTo: vi.fn(), lineTo: vi.fn(), arcTo: vi.fn(), closePath: vi.fn(), clip: vi.fn(), fill: vi.fn(), stroke: vi.fn(),
    quadraticCurveTo: vi.fn(), bezierCurveTo: vi.fn(),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  };
  const frames = [];
  let frameId = 0;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context);
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(callback => {
    frames.push(callback);
    frameId += 1;
    return frameId;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  render(<SymbioteButton>Sign In</SymbioteButton>);
  const button = screen.getByRole("button", { name: "Sign In" });
  button.getBoundingClientRect = () => ({ left: 100, top: 100, right: 200, bottom: 150, width: 100, height: 50 });
  fireEvent.pointerMove(window, { clientX: 105, clientY: 125, pointerType: "mouse" });
  const canvas = button.querySelector("canvas");
  expect(canvas.style.visibility).toBe("visible");

  let time = 1000;
  for (let index = 0; index < 45 && frames.length; index += 1) {
    const frame = frames.shift();
    frame(time);
    time += 16;
    if (index === 0) fireEvent.pointerOut(window, { relatedTarget: null });
  }

  expect(canvas.style.visibility).toBe("hidden");
});
