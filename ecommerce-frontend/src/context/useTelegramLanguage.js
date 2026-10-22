import { createContext, useContext } from "react";

export const TelegramLanguageContext = createContext(null);

export function useTelegramLanguage() {
  const language = useContext(TelegramLanguageContext);
  if (!language) throw new Error("useTelegramLanguage requires TelegramLanguageProvider");
  return language;
}
