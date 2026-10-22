import { createTelegramProductNavigation, TelegramProductNavigationContext } from "../context/telegramProductNavigation";
import { useState } from "react";
import { fireEvent, render as testingRender, screen, within } from "@testing-library/react";
import { TelegramLanguageProvider } from "../context/TelegramLanguageContext";

export function render(ui) {
  function LanguageOwner({ children }) {
    const [productNavigation] = useState(createTelegramProductNavigation);
    const [lang, setLang] = useState("EN");
    return <TelegramLanguageProvider lang={lang} setLang={setLang}>
      <select aria-label="Test language" value={lang} onChange={event => setLang(event.target.value)}>
        {["EN", "KH", "CN"].map(code => <option key={code}>{code}</option>)}
      </select>
      <TelegramProductNavigationContext.Provider value={productNavigation}>{children}</TelegramProductNavigationContext.Provider>
    </TelegramLanguageProvider>;
  }
  return testingRender(ui, { wrapper: LanguageOwner });
}
export const changeLanguage = code => fireEvent.change(screen.getByLabelText("Test language"), { target: { value: code } });

// Exercise the image-based selector through the same visible controls as a customer.
export function selectTelegramLanguage(code, trigger = screen.getByRole("combobox")) {
  fireEvent.click(trigger);
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: code }));
}
