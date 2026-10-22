// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { playAddToCart, playError, playPlaceOrderSuccess, playSelection, setSoundEnabled, SOUND_PREFERENCE_KEY } from "./sounds";

let audioInstances;
class MockAudio {
  constructor(source) { this.source = source; this.play = vi.fn(() => Promise.reject(new Error("autoplay blocked"))); this.pause = vi.fn(); this.currentTime = 0; audioInstances.push(this); }
}

beforeEach(() => {
  audioInstances = [];
  vi.stubGlobal("Audio", MockAudio);
  localStorage.clear();
});
afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });

describe("shared sound helper", () => {
  it("suppresses all helper playback while the shared preference is off", () => {
    setSoundEnabled(false);
    playSelection(); playAddToCart(); playError(); playPlaceOrderSuccess();
    expect(localStorage.getItem(SOUND_PREFERENCE_KEY)).toBe("off");
    expect(audioInstances).toHaveLength(0);
  });

  it("keeps the UI safe when a WebView rejects Audio.play", async () => {
    setSoundEnabled(true);
    expect(() => playSelection()).not.toThrow();
    expect(audioInstances[0].source).toBe("/sounds/select.wav");
    await Promise.resolve();
    expect(() => playError()).not.toThrow();
  });
});
