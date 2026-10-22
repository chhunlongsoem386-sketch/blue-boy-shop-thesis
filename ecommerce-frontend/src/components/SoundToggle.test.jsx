// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SoundToggle from "./SoundToggle";
import { SOUND_PREFERENCE_KEY } from "../utils/sounds";

vi.mock("../utils/sounds", async importOriginal => {
  const actual = await importOriginal();
  return { ...actual, playSelection: vi.fn() };
});
import { playSelection } from "../utils/sounds";

const translations = { sound: "Sound", soundOn: "Sound On", soundOff: "Sound Off", muteSound: "Mute", unmuteSound: "Unmute" };
beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); });
afterEach(() => { cleanup(); localStorage.clear(); });

describe("SoundToggle", () => {
  it("persists off/on in the shared sound key and uses the explicit On gesture for one selection confirmation", () => {
    render(<SoundToggle t={translations} mode="segmented" activateOnEnable />);
    fireEvent.click(screen.getByRole("button", { name: "Sound Off" }));
    expect(localStorage.getItem(SOUND_PREFERENCE_KEY)).toBe("off");
    expect(playSelection).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Sound On" }));
    expect(localStorage.getItem(SOUND_PREFERENCE_KEY)).toBe("on");
    expect(playSelection).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Sound On" }));
    expect(playSelection).toHaveBeenCalledTimes(1);
  });

  it("does not add an activation sound to the website control", () => {
    render(<SoundToggle t={translations} mode="segmented" />);
    fireEvent.click(screen.getByRole("button", { name: "Sound Off" }));
    fireEvent.click(screen.getByRole("button", { name: "Sound On" }));
    expect(playSelection).not.toHaveBeenCalled();
    expect(localStorage.getItem(SOUND_PREFERENCE_KEY)).toBe("on");
  });

  it("uses the first explicit Sound On tap as a single activation even when sound starts enabled", () => {
    render(<SoundToggle t={translations} mode="segmented" activateOnEnable />);
    fireEvent.click(screen.getByRole("button", { name: "Sound On" }));
    fireEvent.click(screen.getByRole("button", { name: "Sound On" }));
    expect(playSelection).toHaveBeenCalledTimes(1);
  });
});
