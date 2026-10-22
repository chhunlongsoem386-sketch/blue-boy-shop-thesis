// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPortal } from "react-dom";
import langData from "../lang";
import { setTelegramThemePreference, syncTelegramNativeTheme, TELEGRAM_THEME_STORAGE_KEY, useTelegramTheme } from "./telegramTheme";

function Demo({ lang = "EN" }) {
  const { preference, theme, setPreference } = useTelegramTheme();
  return <main data-telegram-theme={theme} data-testid="mini-app">
    <p>{preference}:{theme}</p>
    <button onClick={() => setPreference("light")}>{langData[lang].lightMode}</button>
    <button onClick={() => setPreference("dark")}>{langData[lang].darkMode}</button>
    <button onClick={() => setPreference("telegram")}>{langData[lang].followTelegram}</button>
    {createPortal(<div data-telegram-theme={theme} data-testid="theme-portal" />, document.body)}
  </main>;
}

let listeners;
let webApp;
const fireThemeChanged = () => act(() => listeners.themeChanged?.forEach(callback => callback()));

beforeEach(() => {
  localStorage.clear();
  listeners = { themeChanged: new Set() };
  webApp = {
    colorScheme: "light",
    platform: "ios",
    onEvent: vi.fn((event, callback) => listeners[event]?.add(callback)),
    offEvent: vi.fn((event, callback) => listeners[event]?.delete(callback)),
    isVersionAtLeast: vi.fn(version => version === "6.9" || version === "7.10" || version === "6.1"),
    setHeaderColor: vi.fn(), setBackgroundColor: vi.fn(), setBottomBarColor: vi.fn(),
    themeParams: { bg_color: "#eeeeee", bottom_bar_bg_color: "#dddddd" },
  };
  window.Telegram = { WebApp: webApp };
});
afterEach(() => { cleanup(); delete window.Telegram; localStorage.clear(); });

describe("Telegram Mini App theme preference", () => {
  it("defaults to Follow Telegram and follows both Telegram schemes", () => {
    render(<Demo />);
    expect(screen.getByTestId("mini-app")).toHaveAttribute("data-telegram-theme", "light");
    expect(screen.getByText("telegram:light")).toBeInTheDocument();
    webApp.colorScheme = "dark"; fireThemeChanged();
    expect(screen.getByTestId("mini-app")).toHaveAttribute("data-telegram-theme", "dark");
    expect(screen.getByTestId("theme-portal")).toHaveAttribute("data-telegram-theme", "dark");
    webApp.colorScheme = "light"; fireThemeChanged();
    expect(screen.getByTestId("mini-app")).toHaveAttribute("data-telegram-theme", "light");
  });

  it.each([["light", "dark"], ["dark", "light"]])("manual %s stays active when Telegram changes to %s", (manual, telegram) => {
    render(<Demo />);
    act(() => setTelegramThemePreference(manual));
    webApp.colorScheme = telegram; fireThemeChanged();
    expect(screen.getByTestId("mini-app")).toHaveAttribute("data-telegram-theme", manual);
    expect(screen.getByTestId("theme-portal")).toHaveAttribute("data-telegram-theme", manual);
  });

  it("persists the Telegram-only preference and follows the current scheme immediately", () => {
    const { unmount } = render(<Demo />);
    webApp.colorScheme = "dark"; fireThemeChanged();
    fireEvent.click(screen.getByRole("button", { name: "Light Mode" }));
    expect(localStorage.getItem(TELEGRAM_THEME_STORAGE_KEY)).toBe("light");
    expect(localStorage.getItem("bbs.theme")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Follow Telegram" }));
    expect(screen.getByTestId("mini-app")).toHaveAttribute("data-telegram-theme", "dark");
    unmount(); render(<Demo />);
    expect(screen.getByText("telegram:dark")).toBeInTheDocument();
  });

  it.each([["EN", "Follow Telegram"], ["KH", "តាម Telegram"], ["CN", "跟随 Telegram"]])("renders the %s Follow Telegram label", (lang, label) => {
    render(<Demo lang={lang} />);
    expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
  });

  it("synchronizes native colors only through available versioned APIs", () => {
    syncTelegramNativeTheme(webApp, "dark", "dark");
    expect(webApp.setHeaderColor).toHaveBeenCalledWith("#0b1220");
    expect(webApp.setBackgroundColor).toHaveBeenCalledWith("#0b1220");
    expect(webApp.setBottomBarColor).toHaveBeenCalledWith("#0b1220");
    syncTelegramNativeTheme(webApp, "light", "telegram");
    expect(webApp.setHeaderColor).toHaveBeenLastCalledWith("bg_color");
    expect(webApp.setBackgroundColor).toHaveBeenLastCalledWith("#eeeeee");
    expect(webApp.setBottomBarColor).toHaveBeenLastCalledWith("#dddddd");
    webApp.isVersionAtLeast.mockReturnValue(false);
    syncTelegramNativeTheme(webApp, "dark", "dark");
    expect(webApp.setHeaderColor).toHaveBeenLastCalledWith("bg_color");
    expect(webApp.setBottomBarColor).toHaveBeenCalledTimes(2);
  });
});
