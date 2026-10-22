// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ProfilePhotoCropper from "./ProfilePhotoCropper";
import langData from "../lang";

let image;
let drawImage;
beforeEach(() => {
  drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ clearRect: vi.fn(), drawImage });
  vi.stubGlobal("Image", class {
    constructor() {
      image = this;
      this.naturalWidth = 1200;
      this.naturalHeight = 600;
    }
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("preserves compact crop, zoom, reposition and reset at full export resolution", () => {
  const onReady = vi.fn();
  render(<ProfilePhotoCropper compact src="blob:photo" t={langData.EN} canvasRef={{ current: null }} onReady={onReady} onError={vi.fn()} />);
  act(() => image.onload());
  expect(onReady).toHaveBeenCalledWith(true);
  expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  const canvas = document.querySelector("canvas");
  expect(canvas).toHaveAttribute("width", "800");
  expect(canvas).toHaveAttribute("height", "800");
  fireEvent.input(screen.getByRole("slider"), { target: { value: "2" } });
  expect(drawImage).toHaveBeenLastCalledWith(image, 450, 150, 300, 300, 0, 0, 800, 800);
  fireEvent.keyDown(screen.getByRole("group"), { key: "ArrowLeft" });
  expect(drawImage).toHaveBeenLastCalledWith(image, 465, 150, 300, 300, 0, 0, 800, 800);
  fireEvent.click(screen.getByRole("button", { name: langData.EN.profileCropReset }));
  expect(screen.getByRole("slider")).toHaveValue("1");
  expect(drawImage).toHaveBeenLastCalledWith(image, 300, 0, 600, 600, 0, 0, 800, 800);
});

it("continues rejecting images over the existing dimension limit", () => {
  const onError = vi.fn();
  const onReady = vi.fn();
  render(<ProfilePhotoCropper compact src="blob:photo" t={langData.EN} canvasRef={{ current: null }} onReady={onReady} onError={onError} />);
  image.naturalWidth = 4097;
  act(() => image.onload());
  expect(onError).toHaveBeenCalledWith("profilePhotoDimensions");
  expect(onReady).not.toHaveBeenCalled();
  expect(drawImage).not.toHaveBeenCalled();
});
