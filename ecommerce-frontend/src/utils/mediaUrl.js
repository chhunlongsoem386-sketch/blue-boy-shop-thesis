import axios from "axios";

const PASSTHROUGH_URL = /^(?:https?:|data:|blob:|\/\/)/i;

/** Resolve Laravel storage paths against the configured API origin. */
export function resolveBackendMediaUrl(url) {
  if (url == null || url === "" || typeof url !== "string") return url;
  if (PASSTHROUGH_URL.test(url)) return url;

  const mediaPath = url.replace(/^\/+/, "");
  if (!/^storage\//i.test(mediaPath)) return url;

  const configuredApiBase = axios?.defaults?.baseURL;
  if (!configuredApiBase) return `/${mediaPath}`;

  try {
    const pageOrigin = typeof window === "undefined" ? "http://localhost" : window.location.origin;
    const base = new URL(configuredApiBase, pageOrigin);
    const backendPath = base.pathname
      .replace(/\/api\/?$/i, "")
      .replace(/\/+$/, "");
    return `${base.origin}${backendPath}/${mediaPath}`;
  } catch {
    return `/${mediaPath}`;
  }
}

