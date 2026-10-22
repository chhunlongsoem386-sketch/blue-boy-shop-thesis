import axios from "axios";
import { getCartItemOptions } from "./checkout.js";

const pendingKey = "bbs.google.pending";
const hex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
export const clearGoogleAttempt = () => sessionStorage.removeItem(pendingKey);
export function getGoogleAttempt() {
  try {
    const pending = JSON.parse(sessionStorage.getItem(pendingKey));
    return pending && pending.expires > Date.now() ? pending : null;
  } catch { return null; }
}
export function customerRedirect(path) {
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return null;
  const pathname = path.split(/[?#]/)[0];
  return /^\/(home|cart|checkout|products|product|category|orders|order-history|invoice)(\/|$)/.test(pathname) ? path : null;
}
export async function startGoogle(redirectTo) {
  const { data } = await axios.get("/auth/google/config");
  const redirect = new URL(data.redirect_url);
  if (!["https:", "http:"].includes(redirect.protocol) || redirect.pathname !== "/auth/google/redirect") throw new Error("googleUnavailable");
  const verifier = hex(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = hex(new Uint8Array(digest));
  sessionStorage.setItem(pendingKey, JSON.stringify({ verifier, redirectTo: customerRedirect(redirectTo), expires: Date.now() + 10 * 60 * 1000 }));
  redirect.searchParams.set("challenge", challenge);
  window.location.assign(redirect.href);
}

export async function finishGoogleLogin(data, redirectTo) {
  if (typeof data.token !== "string" || !data.token || data.user?.role !== "customer") throw new Error("googleFailed");
  localStorage.setItem("token", data.token);
  localStorage.setItem("user", JSON.stringify(data.user));
  axios.defaults.headers.common.Authorization = `Bearer ${data.token}`;
  let cart = [];
  try { cart = JSON.parse(localStorage.getItem("cart")) || []; } catch { /* Preserve malformed guest cart instead of blocking login. */ }
  if (!Array.isArray(cart)) cart = [];
  if (cart.length > 0) {
    try {
      await axios.post("/cart/merge", {
        items: cart.map(item => ({
          id: item.product_id || item.id,
          product_variant_id: item.product_variant_id || item.variant?.id || null,
          quantity: item.quantity || item.qty || 1,
          options: getCartItemOptions(item),
        })),
      });
      localStorage.removeItem("cart");
    } catch { /* Same as password login: keep the guest cart when merging fails. */ }
  }
  window.dispatchEvent(new Event("userChanged"));
  clearGoogleAttempt();
  return customerRedirect(redirectTo) || (cart.length > 0 ? "/cart" : "/home");
}
