import { useEffect, useState } from "react";
import axios from "axios";
import { safeLocalStorageGet } from "../utils/safeStorage";
import { getTelegramSessionGeneration, getTelegramSessionUser, invalidateTelegramSessionIfCurrent } from "../utils/telegramSession";

// Presentation only: the Shop's existing bootstrap establishes the binding.
// Never use a cached localStorage user or a guest cart to supply this count.
export default function useTelegramCartCount() {
  const [, refreshSession] = useState(0);
  const [result, setResult] = useState(null);
  const user = getTelegramSessionUser();
  const userId = user?.role === "customer" ? user.id : null;
  const email = user?.email;
  const token = safeLocalStorageGet("token");
  const launch = window.Telegram?.WebApp?.initData;
  const generation = getTelegramSessionGeneration();

  useEffect(() => {
    if (!token || !launch || !userId || typeof axios.create !== "function") return undefined;
    let active = true;
    let running = false;
    let dirty = false;
    const controller = new AbortController();
    const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
    const current = () => {
      const customer = getTelegramSessionUser();
      return active && Boolean(token && launch && userId) && getTelegramSessionGeneration() === generation
        && safeLocalStorageGet("token") === token && window.Telegram?.WebApp?.initData === launch
        && customer?.role === "customer" && customer.id === userId && customer.email === email;
    };
    const request = () => {
      if (!current()) return;
      dirty = true;
      if (running) return;
      running = true;
      // Coalesce paired events; a mutation during a read gets one follow-up read.
      Promise.resolve().then(async () => {
        while (dirty && current()) {
          dirty = false;
          setResult(null);
          try {
            const { data } = await api.get("/cart", { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
            if (!current() || dirty) continue;
            if (!Array.isArray(data)) continue;
            const quantities = data.map(item => Number(item?.quantity));
            if (quantities.some(quantity => !Number.isSafeInteger(quantity) || quantity < 0)) continue;
            const count = quantities.reduce((total, quantity) => total + quantity, 0);
            if (Number.isSafeInteger(count)) setResult({ token, launch, generation, userId, email, count });
          } catch (error) {
            if (current() && error.response?.status === 401) invalidateTelegramSessionIfCurrent(token);
            // An optional badge must not block browsing or redirect to /login.
          }
        }
        running = false;
      });
    };
    const changed = () => {
      refreshSession(value => value + 1);
      request();
    };
    window.addEventListener("userChanged", changed);
    window.addEventListener("telegramSessionVerified", changed);
    window.addEventListener("cartUpdated", changed);
    window.addEventListener("storage", changed);
    request();
    return () => {
      active = false;
      controller.abort();
      window.removeEventListener("userChanged", changed);
      window.removeEventListener("telegramSessionVerified", changed);
      window.removeEventListener("cartUpdated", changed);
      window.removeEventListener("storage", changed);
    };
  }, [token, launch, generation, userId, email]);

  return userId && result?.token === token && result.launch === launch && result.generation === generation
    && result.userId === userId && result.email === email ? result.count : null;
}
