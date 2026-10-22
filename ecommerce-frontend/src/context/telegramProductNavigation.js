import { createContext, useContext, useState } from "react";
import { parseTelegramStartParam } from "../utils/telegramStartParam";
import { safeTelegramRead } from "../utils/telegramBridge";

// Navigation only. One instance belongs to the persistent Telegram layout;
// never store launch data or consumption in browser storage/auth state.
export function createTelegramProductNavigation() {
  let continuation = parseTelegramStartParam(safeTelegramRead(() => window.Telegram?.WebApp?.initDataUnsafe?.start_param));
  let handled = false;
  let abandoned = false;
  return {
    destination(googleProductId) {
      if (abandoned) return null;
      return continuation || parseTelegramStartParam(`product_${googleProductId}`);
    },
    claimAutomatic() {
      if (handled || abandoned || !continuation) return false;
      handled = true;
      return true;
    },
    consume() { continuation = null; handled = true; abandoned = true; },
    continueProduct(id) {
      const target = parseTelegramStartParam(`product_${id}`);
      if (!target) return;
      continuation = target; handled = true; abandoned = false;
    },
    visited(id) { if (continuation?.productId === id) handled = true; },
    activate(target) {
      // The caller has already required a genuinely changed, valid source.
      continuation = target; handled = true; abandoned = false;
    },
  };
}

export const TelegramProductNavigationContext = createContext(null);
export function useTelegramProductNavigation() {
  const shared = useContext(TelegramProductNavigationContext);
  // Standalone entry/component rendering gets an isolated lifetime too. In the
  // application all Telegram routes share the layout-owned instance.
  const [navigation] = useState(() => shared || createTelegramProductNavigation());
  return navigation;
}
