// Presentation-only helpers. Never fetch, generate, or verify a payment here.
export function paymentOrderId(value) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const text = String(value);
  return /^[1-9][0-9]{0,15}$/.test(text) && Number.isSafeInteger(Number(text)) ? text : null;
}

export function qrFilename(orderId, merchantTranId) {
  const order = paymentOrderId(orderId);
  const reference = String(merchantTranId || "payment").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "payment";
  return order ? `bbs-order-${order}-qr.png` : `bbs-payment-${reference}-qr.png`;
}

function pngBytes(source) {
  const match = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/i.exec(source || "");
  if (!match) return null;
  try {
    const bytes = Uint8Array.from(atob(match[1]), char => char.charCodeAt(0));
    return [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte) ? bytes : null;
  } catch { return null; }
}

export function pngFileFromDataUri(source, filename) {
  const bytes = pngBytes(source);
  return bytes && typeof File === "function" ? new File([bytes], filename, { type: "image/png" }) : null;
}

export function qrDownloadSource(source) {
  if (typeof source !== "string") return null;
  if (pngBytes(source)) return source;
  try {
    const url = new URL(source);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export async function saveShareQr(source, orderId, reference, isCurrent = () => true) {
  const filename = qrFilename(orderId, reference);
  if (!isCurrent()) return "cancelled";
  try {
    const file = pngFileFromDataUri(source, filename);
    if (file && typeof navigator.share === "function" && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return "shared"; // Sharing completion does not prove the image was saved.
      } catch (error) {
        if (error?.name === "AbortError") return "cancelled";
      }
    }
  } catch { /* Optional WebView APIs can throw; keep the download fallback. */ }
  if (!isCurrent()) return "cancelled";
  const href = qrDownloadSource(source);
  if (!href) return "manual";
  const anchor = document.createElement("a");
  try {
    if (!("download" in anchor)) return "manual";
    anchor.href = href; anchor.download = filename; anchor.hidden = true;
    document.body.append(anchor); anchor.click();
    return "download"; // Browsers do not confirm download completion.
  } catch { return "manual"; }
  finally { anchor.remove(); }
}

export function paymentAmount(transaction) {
  const raw = transaction?.amount;
  const amount = (typeof raw === "string" || typeof raw === "number") && /^\d+(?:\.\d+)?$/.test(String(raw)) && Number.isFinite(Number(raw))
    ? Number(raw).toFixed(2) : "—";
  return `${transaction?.currency === "USD" ? "$" : ""}${amount}${transaction?.currency ? ` ${transaction.currency}` : ""}`;
}

export function paymentInfoText(transaction, t, statusLabel) {
  const order = paymentOrderId(transaction?.order_id);
  return ["Blue Boy Shop", ...(order ? [`${t.orderId}: #${order}`] : []),
    `${t.amount}: ${paymentAmount(transaction)}`,
    `${t.telegramQr.reference}: ${transaction.merchant_tran_id}`,
    `${t.paymentStatus}: ${statusLabel}`].join("\n");
}

export async function copyPaymentText(text) {
  try {
    if (typeof navigator.clipboard?.writeText !== "function") return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch { return false; }
}
