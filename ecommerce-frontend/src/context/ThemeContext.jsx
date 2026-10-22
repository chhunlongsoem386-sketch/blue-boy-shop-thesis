import { useState, useSyncExternalStore } from "react";
import { createThemeStore } from "../utils/theme.js";
import { ThemeContext } from "./useTheme.js";

export function ThemeProvider({ children }) {
  const [store] = useState(() => createThemeStore());
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  return (
    <ThemeContext.Provider value={{ ...snapshot, setThemePreference: store.setThemePreference }}>
      {children}
    </ThemeContext.Provider>
  );
}
