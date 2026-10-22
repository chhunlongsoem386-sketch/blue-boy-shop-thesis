import { subscribeTelegramEvent, readyTelegram } from "../utils/telegramBridge";
import { useTelegramTheme } from "../context/telegramTheme";
import { safeLocalStorageGet } from "../utils/safeStorage.js";
import { useEffect, useState } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import { getTelegramSessionUser, verifyTelegramSession } from "../utils/telegramSession";
import { getCategoryDisplayName } from "../lang";
import ShopProductCard from "../components/ShopProductCard";
import TelegramFeaturedCarousel from "../components/TelegramFeaturedCarousel";
import { useTelegramLanguage } from "../context/useTelegramLanguage";
import "./telegram-mini-app.css";
import "./telegram-shop.css";

const sameSession = session => {
  const user = getTelegramSessionUser();
  return safeLocalStorageGet("token") === session.token && window.Telegram?.WebApp?.initData === session.launch
    && (!session.user || (user?.role === "customer" && user.id === session.user.id && user.email === session.user.email));
};

export default function TelegramShop() {
  const { t } = useTelegramLanguage();
  const [webApp] = useState(() => window.Telegram?.WebApp);
  const { theme } = useTelegramTheme();
  const [catalog, setCatalog] = useState({ status: "loading", products: [], categories: [] });
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const connected = Boolean(webApp?.platform && webApp.platform !== "unknown");

  useEffect(() => { if (webApp) readyTelegram(webApp); }, [webApp]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    // Public catalog requests must not inherit stored auth or login redirects.
    const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
    Promise.all([api.get("/products", { signal: controller.signal }), api.get("/categories", { signal: controller.signal })])
      .then(([products, categories]) => {
        if (!Array.isArray(products.data) || !Array.isArray(categories.data)) throw new Error("Invalid catalog");
        if (active) setCatalog({ status: "ready", products: products.data, categories: categories.data });
      })
      .catch(() => { if (active) setCatalog({ status: "error", products: [], categories: [] }); });
    return () => { active = false; controller.abort(); };
  }, [attempt]);

  useEffect(() => {
    let active = true;
    const session = { token: safeLocalStorageGet("token"), launch: window.Telegram?.WebApp?.initData };
    const changed = () => {
      if (sameSession(session)) return;
      active = false;
    };
    window.addEventListener("userChanged", changed);
    window.addEventListener("storage", changed);
    window.addEventListener("focus", changed);
    document.addEventListener("visibilitychange", changed);
    const stopActivation = subscribeTelegramEvent(webApp, "activated", changed);
    const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
    const load = async () => {
      let token;
      try {
        token = await verifyTelegramSession(api);
        if (!active) return;
        if (token !== session.token || !sameSession(session)) { changed(); return; }
        session.user = getTelegramSessionUser();
        // The shared header and cart badge need a refresh after verification;
        // this is separate from an actual account-change event.
        window.dispatchEvent(new Event("telegramSessionVerified"));
      } catch {
        // Authentication/network failures must not interrupt public browsing.
      }
    };
    if (session.token) load();
    return () => {
      active = false;
      window.removeEventListener("userChanged", changed);
      window.removeEventListener("storage", changed);
      window.removeEventListener("focus", changed);
      document.removeEventListener("visibilitychange", changed);
      stopActivation();
    };
  }, [webApp]);

  const products = catalog.products.filter((product) => product.is_active
    && (product.name || "").toLowerCase().includes(search.trim().toLowerCase())
    && (category === "all" || String(product.category_id ?? product.category?.id) === category));

  return (
    <main className="telegram-mini-app telegram-shop" data-telegram-theme={connected ? theme : undefined}>
      <div className="telegram-shop__content">
        <TelegramFeaturedCarousel products={catalog.products} />
        <label htmlFor="telegram-product-search">{t.searchProducts}</label>
        <input id="telegram-product-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
        <div className="telegram-shop__categories" role="group" aria-label={t.filterCategory}>
          <button type="button" aria-pressed={category === "all"} onClick={() => setCategory("all")}>{t.all}</button>
          {catalog.categories.map((item) => <button key={item.id} type="button" aria-pressed={category === String(item.id)} onClick={() => setCategory(String(item.id))}>{getCategoryDisplayName(item.name, t)}</button>)}
        </div>
        {catalog.status === "loading" ? <p role="status">{t.loadingProducts}</p>
          : catalog.status === "error" ? <div role="alert"><p>{t.failedToLoadProducts}</p><button type="button" onClick={() => { setCatalog({ status: "loading", products: [], categories: [] }); setAttempt((value) => value + 1); }}>{t.retry}</button></div>
            : products.length === 0 ? <p role="status">{t.noProductsFound}{(search.trim() || category !== "all") ? ` ${t.productSearchSuggestion}` : ""}</p>
              : <div className="telegram-shop__grid">{products.map((product) => <Link key={product.id} className="telegram-shop__card-link" to={`/telegram-app/product/${product.id}`}><ShopProductCard product={product} /></Link>)}</div>}
      </div>
    </main>
  );
}
