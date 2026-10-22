import { createTelegramProductNavigation, TelegramProductNavigationContext } from "../context/telegramProductNavigation";
import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { parseTelegramStartParam, telegramDestinationKey, telegramDestinationPath } from "../utils/telegramStartParam";
import { TelegramLanguageProvider } from "../context/TelegramLanguageContext";
import { observeTelegramSetup } from "../utils/telegramStartup";
import { safeTelegramRead, subscribeTelegramEvent } from "../utils/telegramBridge";
import TelegramStartupErrorBoundary from "./TelegramStartupErrorBoundary";
import TelegramMiniAppHeader from "./TelegramMiniAppHeader";
import "./telegram-mini-app-header.css";
import TelegramMiniAppLayoutContext from "../context/TelegramMiniAppLayoutContext";
import { syncTelegramNativeTheme, useTelegramTheme } from "../context/telegramTheme";

// Keep the listener mounted across Telegram routes. Launch hints are navigation only.
export default function TelegramActivationLayout({ lang, setLang }) {
  const navigate = useNavigate();
  const [productNavigation] = useState(createTelegramProductNavigation);
  const { theme, preference } = useTelegramTheme();
  const webApp = safeTelegramRead(() => window.Telegram?.WebApp);
  const platform = safeTelegramRead(() => webApp?.platform);
  const connected = Boolean(platform && platform !== "unknown");
  const { pathname } = useLocation();
  useEffect(() => {
    // Shop is an explicit browsing destination, including Continue Shopping
    // links from cart/orders/payment. Other route changes retain continuation.
    if (pathname === "/telegram-app/shop") productNavigation.consume();
  }, [pathname, productNavigation]);
  const languageInitialized = useRef(false);
  useEffect(() => {
    if (languageInitialized.current) return;
    languageInitialized.current = true;
    let saved;
    try { saved = localStorage.getItem("lang"); }
    catch { /* A blocked preference store must not prevent initial rendering. */ }
    if (["EN", "KH", "CN"].includes(saved)) return;

    // Unverified Telegram metadata is only a display hint, never an identity proof.
    const hint = window.Telegram?.WebApp?.initDataUnsafe?.user?.language_code;
    const language = typeof hint === "string" ? hint.trim().toLowerCase().split("-")[0] : "";
    const resolved = language === "en" ? "EN" : language === "zh" ? "CN" : "KH";
    setLang(resolved);
    try { localStorage.setItem("lang", resolved); }
    catch { /* Keep the in-memory choice when WebView storage is unavailable. */ }
  }, [setLang]);
  const sources = useRef(null);
  const lastHandled = useRef(null);
  const activationRequest = useRef(0);
  useEffect(() => {
    const webApp = window.Telegram?.WebApp;
    if (!webApp) return;
    let active = true;
    const readSources = () => [
      webApp.initDataUnsafe?.start_param,
      new URLSearchParams(window.location.search).get("tgWebAppStartParam"),
    ];
    if (!sources.current) {
      sources.current = readSources();
      // Initial routing remains the responsibility of TelegramMiniApp.
      lastHandled.current = telegramDestinationKey(parseTelegramStartParam(sources.current[0]));
    }
    const activated = () => {
      const requestId = ++activationRequest.current;
      const current = readSources();
      const previous = sources.current;
      sources.current = current;
      // Validate the signed launch first. Parse changed start parameters only
      // after the backend accepts this exact initData payload.
      const changedSources = current.filter((raw, index) => raw !== previous[index] && typeof raw === "string" && raw.length > 0);
      if (changedSources.length === 0) return;
      const launch = safeTelegramRead(() => webApp.initData, "");
      if (!launch) return;
      const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
      api.post("/telegram-mini-app/validate", { init_data: launch }).then(({ data }) => {
        if (!active || requestId !== activationRequest.current || data?.valid !== true
          || safeTelegramRead(() => webApp.initData, "") !== launch) return;
        // Prefer an updated WebApp hint; an updated URL can override a stale hint.
        const targetEntry = changedSources.map(raw => ({ raw, target: parseTelegramStartParam(raw) })).find(entry => entry.target);
        const target = targetEntry?.target;
        const targetKey = telegramDestinationKey(target);
        const targetPath = telegramDestinationPath(target);
        if (!targetKey || targetKey === lastHandled.current) return;
        const latest = readSources();
        if (!latest.includes(targetEntry.raw)) return;
        lastHandled.current = targetKey;
        productNavigation.activate(target);
        if (targetPath !== pathname) navigate(targetPath, { replace: true });
      }).catch(() => {});
    };
    const cleanup = observeTelegramSetup(() => subscribeTelegramEvent(webApp, "activated", activated));
    return () => { active = false; cleanup?.(); };
  }, [navigate, pathname, productNavigation]);
  useEffect(() => { syncTelegramNativeTheme(webApp, theme, preference); }, [webApp, theme, preference]);
  return <TelegramStartupErrorBoundary errorCode="BBS-LANGUAGE"><TelegramLanguageProvider lang={lang} setLang={setLang}><TelegramProductNavigationContext.Provider value={productNavigation}><TelegramMiniAppLayoutContext.Provider value><div className="telegram-mini-app-shell" data-telegram-theme={connected ? theme : undefined} data-telegram-theme-preference={preference}><TelegramMiniAppHeader theme={theme} connected={connected} /><Outlet /></div></TelegramMiniAppLayoutContext.Provider></TelegramProductNavigationContext.Provider></TelegramLanguageProvider></TelegramStartupErrorBoundary>;
}
