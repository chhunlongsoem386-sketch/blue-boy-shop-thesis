import { useEffect, useState } from "react";
import axios from "axios";
import { safeLocalStorageGet } from "../utils/safeStorage";
import { getTelegramSessionGeneration, getTelegramSessionUser, invalidateTelegramSessionIfCurrent } from "../utils/telegramSession";
import { getCartQuantity } from "../utils/cartQuantity";

// Presentation summary uses the same verified API cart as the Mini App header.
// Never use a cached localStorage user or an unrelated guest cart here.
export default function useTelegramCartSummary() {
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
      Promise.resolve().then(async () => {
        while (dirty && current()) {
          dirty = false;
          setResult(null);
          try {
            const { data } = await api.get("/cart", { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
            if (!current() || dirty) continue;
            if (!Array.isArray(data)) continue;
            const lines = data.map(item => {
              const quantity = Number(item?.quantity);
              const price = Number(item?.variant?.selling_price ?? item?.product?.selling_price ?? 0);
              return { quantity, price };
            });
            if (lines.some(line => !Number.isSafeInteger(line.quantity) || line.quantity < 0 || !Number.isFinite(line.price) || line.price < 0)) continue;
            const count = getCartQuantity(data);
            const total = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
            if (Number.isSafeInteger(count) && Number.isFinite(total)) setResult({ token, launch, generation, userId, email, count, total });
          } catch (error) {
            if (current() && error.response?.status === 401) invalidateTelegramSessionIfCurrent(token);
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
    && result.userId === userId && result.email === email ? result : null;
}
