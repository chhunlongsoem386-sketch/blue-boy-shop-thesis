import { useCallback, useMemo } from "react";
import langData from "../lang";
import { TelegramLanguageContext } from "./useTelegramLanguage";

// App remains the sole language owner; this provider only exposes it to Telegram routes.
export function TelegramLanguageProvider({ lang, setLang, children }) {
  const selectLanguage = useCallback(code => {
    if (!["EN", "KH", "CN"].includes(code)) return;
    setLang(code);
    try { localStorage.setItem("lang", code); }
    catch { /* Keep switching usable when WebView storage is unavailable. */ }
  }, [setLang]);
  const value = useMemo(() => ({ lang, setLang: selectLanguage, t: langData[lang] || langData.EN }), [lang, selectLanguage]);
  return <TelegramLanguageContext.Provider value={value}>{children}</TelegramLanguageContext.Provider>;
}
