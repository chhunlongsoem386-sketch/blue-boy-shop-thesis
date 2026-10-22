import { afterEach, expect, it, vi } from "vitest";
import { clearPendingRegistration, getPendingRegistration, setPendingRegistration } from "./pendingRegistration";

afterEach(() => { clearPendingRegistration(); vi.restoreAllMocks(); });
it("keeps only minimum memory metadata, never passwords or other response fields", () => {
  vi.spyOn(Date, "now").mockReturnValue(1000);
  const pending = setPendingRegistration({ challenge_token: "challenge", retry_after: 75, password: "secret", password_confirmation: "secret", token: "auth", code: "verificationDeliveryFailed" }, "email@example.com");
  expect(pending).toEqual({ token: "challenge", email: "email@example.com", resendAt: 76000, deliveryFailed: true });
  expect(getPendingRegistration()).toBe(pending);
  clearPendingRegistration(); expect(getPendingRegistration()).toBeNull();
});
it("a replacement rotates challenge metadata without retaining the previous token", () => {
  setPendingRegistration({ challenge_token: "old", retry_after: 60 }, "old@example.com");
  setPendingRegistration({ challenge_token: "new", retry_after: 60 }, "new@example.com");
  expect(getPendingRegistration()).toMatchObject({ token: "new", email: "new@example.com", deliveryFailed: false });
});
