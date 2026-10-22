// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { copyPaymentText, paymentAmount, paymentInfoText, paymentOrderId, pngFileFromDataUri, qrDownloadSource, qrFilename, saveShareQr } from "./paymentQrActions";
import langData from "../lang";
const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=";
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function browser(overrides = {}) { vi.stubGlobal("navigator", overrides); }
it("uses only validated order IDs or sanitized transaction filenames", () => {
  expect(qrFilename(136, "BBS-123")).toBe("bbs-order-136-qr.png");
  expect(qrFilename(null, "../BBS?123")).toBe("bbs-payment-BBS-123-qr.png");
  for (const value of [0, -1, "01", "1/2", true, {}, "9007199254740992"]) expect(paymentOrderId(value)).toBeNull();
});
it("preserves exact PNG bytes", async () => {
  const file = pngFileFromDataUri(png, "qr.png");
  expect(file.name).toBe("qr.png"); expect(file.type).toBe("image/png");
  const bytes = await new Promise(resolve => { const reader = new FileReader(); reader.onload = () => resolve(new Uint8Array(reader.result)); reader.readAsArrayBuffer(file); });
  expect([...bytes]).toEqual([...atob(png.split(",")[1])].map(char => char.charCodeAt(0)));
  expect(pngFileFromDataUri("data:image/png;base64,aGVsbG8=", "qr.png")).toBeNull();
});
it("shares a file on supported clients without triggering a download", async () => {
  const share = vi.fn().mockResolvedValue(); const canShare = vi.fn().mockReturnValue(true);
  browser({ share, canShare }); const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  expect(await saveShareQr(png, 136, "BBS")).toBe("shared");
  expect(share).toHaveBeenCalledExactlyOnceWith({ files: [expect.objectContaining({ name: "bbs-order-136-qr.png", type: "image/png" })] });
  expect(click).not.toHaveBeenCalled();
});
it.each([false, "throw"])("falls back to exact-image download when sharing is unsupported: %s", async mode => {
  browser({ canShare: () => { if (mode) throw new Error("bridge unavailable"); return false; }, share: vi.fn() });
  let link;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () { link = { href: this.href, name: this.download }; });
  expect(await saveShareQr(png, 136, "BBS")).toBe("download");
  expect(link).toEqual({ href: png, name: "bbs-order-136-qr.png" });
  expect(document.querySelector("a[download]")).toBeNull();
});
it("cancellation neither downloads nor reports success", async () => {
  browser({ canShare: () => true, share: vi.fn().mockRejectedValue({ name: "AbortError" }) });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click");
  expect(await saveShareQr(png, 136, "BBS")).toBe("cancelled"); expect(click).not.toHaveBeenCalled();
});
it("shows manual fallback when the WebView blocks sharing and download", async () => {
  browser({ canShare: () => true, share: vi.fn().mockRejectedValue(new Error("blocked")) });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => { throw new Error("blocked"); });
  expect(await saveShareQr(png, 136, "BBS")).toBe("manual");
});
it("does not download a previous payment after a delayed share failure", async () => {
  let reject, current = true;
  browser({ canShare: () => true, share: () => new Promise((_, fail) => { reject = fail; }) });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click");
  const save = saveShareQr(png, 136, "BBS", () => current); current = false; reject(new Error("blocked"));
  expect(await save).toBe("cancelled"); expect(click).not.toHaveBeenCalled();
});
it("allows HTTPS image download without fetching and rejects unsafe sources", () => {
  expect(qrDownloadSource("https://example.com/qr.png")).toBe("https://example.com/qr.png");
  for (const value of ["javascript:alert(1)", "http://example.com/qr", "https://user:pass@example.com/qr", "data:text/html,hello", "data:image/png;base64,invalid", null]) expect(qrDownloadSource(value)).toBeNull();
});
it.each(["EN", "KH", "CN"])("composes only safe customer-facing fields in %s", code => {
  const t = langData[code], transaction = { order_id: 136, merchant_tran_id: "BBS-123", amount: "118.00", currency: "USD", token: "secret", customer_email: "private", request_payload: { secret: true }, qr_string: "raw" };
  expect(paymentInfoText(transaction, t, t.paymentSimulatorStatus_pending)).toBe(`Blue Boy Shop\n${t.orderId}: #136\n${t.amount}: $118.00 USD\n${t.telegramQr.reference}: BBS-123\n${t.paymentStatus}: ${t.paymentSimulatorStatus_pending}`);
  expect(paymentAmount({ amount: "0.00", currency: "USD" })).toBe("$0.00 USD");
});
it("copies text only after explicit invocation and handles unsupported/rejected clipboard", async () => {
  const writeText = vi.fn().mockResolvedValue(); browser({ clipboard: { writeText } });
  expect(await copyPaymentText("#136")).toBe(true); expect(writeText).toHaveBeenCalledExactlyOnceWith("#136");
  writeText.mockRejectedValue(new Error("denied")); expect(await copyPaymentText("#136")).toBe(false);
  browser(); expect(await copyPaymentText("#136")).toBe(false);
});
