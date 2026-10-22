import { expect, it, vi } from "vitest";
import { readyTelegram, subscribeTelegramEvent } from "./telegramBridge";
it.each([undefined, {}, { ready: null }, { ready: "unsupported" }, { ready: () => { throw new Error("bridge"); } }])("ready failure is nonessential: %j", webApp => {
  expect(() => readyTelegram(webApp)).not.toThrow();
});
it.each([undefined, {}, { onEvent: "unsupported" }, { onEvent: () => { throw new Error("bridge"); } }])("missing/throwing event registration is safe: %j", webApp => {
  const stop = subscribeTelegramEvent(webApp, "activated", vi.fn()); expect(stop).toBeTypeOf("function"); expect(stop).not.toThrow();
});
it.each([undefined, "unsupported", () => { throw new Error("bridge"); }])("cleanup tolerates unavailable/throwing offEvent", offEvent => {
  const app = { onEvent: vi.fn(), offEvent };
  const stop = subscribeTelegramEvent(app, "themeChanged", vi.fn()); expect(stop).not.toThrow(); expect(stop).not.toThrow();
});
it("preserves this, handler identity, normal ready behavior and one cleanup", () => {
  const handler = vi.fn(); const app = { onEvent: vi.fn(), offEvent: vi.fn(), ready: vi.fn() };
  const stop = subscribeTelegramEvent(app, "themeChanged", handler); readyTelegram(app); stop(); stop();
  expect(app.onEvent).toHaveBeenCalledExactlyOnceWith("themeChanged", handler);
  expect(app.offEvent).toHaveBeenCalledExactlyOnceWith("themeChanged", handler);
  expect(app.ready).toHaveBeenCalledOnce(); expect(app.ready.mock.contexts[0]).toBe(app);
});
