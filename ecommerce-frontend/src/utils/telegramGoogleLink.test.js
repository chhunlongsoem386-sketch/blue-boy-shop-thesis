// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import axios from "axios";
import { clearTelegramGooglePending, readTelegramGooglePending, saveTelegramGooglePending, TELEGRAM_GOOGLE_PENDING_KEY, TELEGRAM_GOOGLE_MAX_TTL_SECONDS, telegramGoogleBrowserUrl, TELEGRAM_GOOGLE_DESTINATION_ERROR } from "./telegramGoogleLink";

const response = { challenge_id: "a".repeat(64), challenge_secret: "b".repeat(64), browser_start_url: `https://api-bbs.teamkh.com/auth/google/telegram/${"a".repeat(64)}`, expires_in: 300 };
axios.defaults.baseURL = "/api";
beforeEach(() => vi.stubEnv("VITE_TELEGRAM_GOOGLE_LINK_ORIGIN", "https://api-bbs.teamkh.com"));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); clearTelegramGooglePending(); sessionStorage.clear(); localStorage.clear(); });

it("stores exactly credentials and expiry in sessionStorage only", () => {
  const result = saveTelegramGooglePending({ ...response, token: "never", user_id: 99, init_data: "never", account: { email: "never" } });
  expect(JSON.parse(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY))).toEqual(result.intent);
  expect(Object.keys(result.intent)).toEqual(["challenge_id", "challenge_secret", "expires_at"]);
  expect(localStorage.length).toBe(0);
  expect(readTelegramGooglePending()).toEqual({ kind: "pending", intent: result.intent });
});
it.each([
  { browser_start_url: "https://attacker.test/auth/google/telegram/" + "a".repeat(64) },
  { browser_start_url: response.browser_start_url + "?secret=" + response.challenge_secret },
  { browser_start_url: response.browser_start_url + "#secret" },
  { browser_start_url: "javascript:alert(1)" },
  { browser_start_url: "https://api-bbs.teamkh.com/auth/google/redirect" },
  { browser_start_url: "https://user:password@api.example.test/auth/google/telegram/" + "a".repeat(64) },
  { expires_in: 0 }, { expires_in: TELEGRAM_GOOGLE_MAX_TTL_SECONDS + 1 }, { challenge_secret: "bad" }, { challenge_id: "bad" },
])("rejects malformed or non-allowlisted browser start data: %j", override => {
  expect(() => saveTelegramGooglePending({ ...response, ...override })).toThrow();
  expect(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).toBeNull();
});
it("preserves a pending challenge for the configured 15-minute lifetime", () => {
  const now = Date.now();
  vi.spyOn(Date, "now").mockReturnValue(now);
  const { intent } = saveTelegramGooglePending({ ...response, expires_in: TELEGRAM_GOOGLE_MAX_TTL_SECONDS });
  expect(intent.expires_at).toBe(now + TELEGRAM_GOOGLE_MAX_TTL_SECONDS * 1000);
  expect(readTelegramGooglePending()).toEqual({ kind: "pending", intent });
});
it("detects expired and lost context without guessing credentials", () => {
  const { intent } = saveTelegramGooglePending(response);
  vi.spyOn(Date, "now").mockReturnValue(intent.expires_at);
  expect(readTelegramGooglePending().kind).toBe("expired");
  sessionStorage.removeItem(TELEGRAM_GOOGLE_PENDING_KEY);
  expect(readTelegramGooglePending()).toEqual({ kind: "lost" });
  sessionStorage.setItem(TELEGRAM_GOOGLE_PENDING_KEY, "broken");
  expect(readTelegramGooglePending()).toEqual({ kind: "lost" });
});
it("keeps an in-memory fallback when sessionStorage cannot be written", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
  const { intent } = saveTelegramGooglePending(response);
  expect(readTelegramGooglePending()).toEqual({ kind: "pending", intent });
  clearTelegramGooglePending();
  expect(readTelegramGooglePending()).toEqual({ kind: "none" });
});
it("does not clear a newer attempt on an old result", () => {
  saveTelegramGooglePending(response);
  clearTelegramGooglePending("c".repeat(64));
  expect(readTelegramGooglePending().kind).toBe("pending");
});

it("accepts the configured auth origin independently of the frontend and relative API origin", () => {
  vi.stubGlobal("window", { location: { origin: "https://bbs.teamkh.com" } });
  const { intent, url } = saveTelegramGooglePending(response);
  expect(url).toBe(response.browser_start_url);
  expect(telegramGoogleBrowserUrl(intent)).toBe(url);
  vi.stubEnv("VITE_TELEGRAM_GOOGLE_LINK_ORIGIN", "https://staging.example.com/");
  expect(telegramGoogleBrowserUrl(intent)).toBe(`https://staging.example.com/auth/google/telegram/${intent.challenge_id}`);
});

it.each([
  undefined, "", "not a URL", "http://api-bbs.teamkh.com", "//api-bbs.teamkh.com",
  "https://api-bbs.teamkh.com/path", "https://api-bbs.teamkh.com?x=1",
  "https://api-bbs.teamkh.com#fragment", "https://user:pass@api-bbs.teamkh.com",
  "https://api-bbs.teamkh.com?", "https://api-bbs.teamkh.com#",
  "https://api-bbs.teamkh.com/../", " https://api-bbs.teamkh.com",
])("fails closed for invalid trusted origin %s", configured => {
  vi.stubEnv("VITE_TELEGRAM_GOOGLE_LINK_ORIGIN", configured);
  expect(() => saveTelegramGooglePending(response)).toThrow(expect.objectContaining({ code: TELEGRAM_GOOGLE_DESTINATION_ERROR }));
  expect(telegramGoogleBrowserUrl(response)).toBeNull();
  expect(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).toBeNull();
  expect(readTelegramGooglePending().kind).toBe("none");
});

it.each([
  `https://evil.example.com/auth/google/telegram/${response.challenge_id}`,
  `https://api-bbs.teamkh.com.evil.example/auth/google/telegram/${response.challenge_id}`,
  `https://bbs.teamkh.com/auth/google/telegram/${response.challenge_id}`,
  response.browser_start_url.replace("https:", "http:"),
  response.browser_start_url.replace("https://", "https://user:pass@"),
  response.browser_start_url.replace(response.challenge_id, "c".repeat(64)),
  response.browser_start_url.replace("/auth/", "/unexpected/../auth/"),
  response.browser_start_url + "?", response.browser_start_url + "#", "malformed",
])("rejects untrusted browser destinations with a stable local error: %s", browser_start_url => {
  expect(() => saveTelegramGooglePending({ ...response, browser_start_url })).toThrow(expect.objectContaining({ code: TELEGRAM_GOOGLE_DESTINATION_ERROR }));
  expect(sessionStorage.getItem(TELEGRAM_GOOGLE_PENDING_KEY)).toBeNull();
  expect(readTelegramGooglePending().kind).toBe("none");
});
