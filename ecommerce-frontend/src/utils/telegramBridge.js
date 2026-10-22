// Read bridge properties without caching: an unavailable launch is not identity.
// This guards local reads only, never validation/authentication requests.
export function safeTelegramRead(read, fallback) {
  try { return read() ?? fallback; }
  catch { return fallback; }
}

// Optional UI enhancements only. Never use these guards for authentication APIs.
export function readyTelegram(webApp) {
  try { if (typeof webApp?.ready === "function") webApp.ready(); }
  catch { /* A native bridge failure must not block the customer UI. */ }
}

export function subscribeTelegramEvent(webApp, event, handler) {
  let attempted = false;
  try {
    if (typeof webApp?.onEvent === "function") {
      attempted = true;
      webApp.onEvent(event, handler);
    }
  } catch { /* Keep the current state without the optional live enhancement. */ }
  return () => {
    if (!attempted) return;
    attempted = false;
    try { if (typeof webApp?.offEvent === "function") webApp.offEvent(event, handler); }
    catch { /* Cleanup is best effort on limited WebViews. */ }
  };
}
