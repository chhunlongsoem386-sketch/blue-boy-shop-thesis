// @vitest-environment jsdom
import { selectTelegramLanguage } from "../testUtils/telegramLanguage";
import "@testing-library/jest-dom/vitest";
import { StrictMode, useEffect, useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import axios from "axios";
import { TelegramLanguageProvider } from "./TelegramLanguageContext";
import { useTelegramLanguage } from "./useTelegramLanguage";
import TelegramActivationLayout from "../components/TelegramActivationLayout";
import TelegramLanguageSelector from "../components/TelegramLanguageSelector";
import { getTelegramSessionUser, primeTelegramSessionBinding, clearTelegramSessionBinding, verifyTelegramSession } from "../utils/telegramSession";
import { readTelegramCheckoutDraft, saveTelegramCheckoutDraft } from "../utils/telegramCheckoutDraft";
import langData from "../lang";

vi.mock("axios", () => ({ default: { defaults: { baseURL: "/api", headers: { common: {} } } } }));
afterEach(() => { cleanup(); clearTelegramSessionBinding(); localStorage.clear(); sessionStorage.clear(); delete window.Telegram; vi.restoreAllMocks(); });
const user = { id: 28, email: "customer@example.test", role: "customer" };
const draft = { selectedAddressId: 3, shippingMethod: "J&T Express", deliveryLocation: "Branch", deliveryNote: "Keep note", paymentMethod: "ABA" };

function Probe({ onMount = () => {}, api }) {
  const { lang, setLang, t } = useTelegramLanguage();
  const location = useLocation();
  const [value, setValue] = useState("Unsaved form data");
  const [verified, setVerified] = useState(false);
  useEffect(() => {
    onMount();
    if (api) verifyTelegramSession(api).then(() => setVerified(true));
  }, [onMount, api]);
  return <><p data-testid="dictionary">{t === (langData[lang] || langData.EN) ? "same dictionary" : "wrong dictionary"}</p>
    <p>{t.checkout}</p><output>{lang}</output><p data-testid="route">{location.pathname}|{location.key}</p>
    <input aria-label="Draft field" value={value} onChange={event => setValue(event.target.value)} />
    <Link to="/telegram-app/orders">Orders route</Link>
    <button onClick={() => setLang("invalid")}>Invalid selection</button><p>{verified ? "Verified" : "Waiting"}</p></>;
}
function Owner({ path = "/telegram-app/shop", onMount, api, initialLang }) {
  const [lang, setLang] = useState(() => initialLang ?? (localStorage.getItem("lang") || "KH"));
  return <MemoryRouter initialEntries={[path]}><Routes>
    <Route element={<TelegramActivationLayout lang={lang} setLang={setLang} />}>
      <Route path="/telegram-app/*" element={<Probe onMount={onMount} api={api} />} />
    </Route>
  </Routes></MemoryRouter>;
}

function telegramHint(languageCode) {
  const hint = vi.fn(() => languageCode);
  const userHint = {};
  Object.defineProperty(userHint, "language_code", { get: hint, configurable: true });
  window.Telegram = { WebApp: { platform: "ios", initData: "language-launch", colorScheme: "dark",
    initDataUnsafe: { user: userHint }, onEvent: vi.fn(), offEvent: vi.fn() } };
  return hint;
}

it("exposes the existing dictionary and owner state without a separate language store", () => {
  const onMount = vi.fn(); render(<Owner onMount={onMount} />);
  expect(screen.getByTestId("dictionary")).toHaveTextContent("same dictionary");
  expect(screen.getByText(langData.KH.checkout)).toBeInTheDocument();
  selectTelegramLanguage("EN", screen.getByRole("combobox"));
  expect(screen.getByText(langData.EN.checkout)).toBeInTheDocument();
  expect(localStorage.getItem("lang")).toBe("EN"); expect(onMount).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByText("Invalid selection"));
  expect(screen.getByRole("combobox")).toHaveTextContent("EN"); expect(localStorage.getItem("lang")).toBe("EN");
});

it("corrects an invalid saved code from Telegram's display hint", () => {
  localStorage.setItem("lang", "invalid"); telegramHint("en"); render(<Owner />);
  expect(screen.getByText(langData.EN.checkout)).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("EN");
  expect(localStorage.getItem("lang")).toBe("EN");
});

it.each([["EN", "km"], ["KH", "zh"], ["CN", "en"]])("saved %s wins without reading Telegram %s or rewriting storage", (saved, code) => {
  localStorage.setItem("lang", saved);
  const hint = telegramHint(code);
  const write = vi.spyOn(Storage.prototype, "setItem");
  render(<Owner />);
  expect(screen.getByRole("combobox")).toHaveTextContent(saved);
  expect(screen.getByText(langData[saved].checkout)).toBeInTheDocument();
  expect(localStorage.getItem("lang")).toBe(saved);
  expect(hint).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
});

it.each([
  ["en", "EN"], ["en-US", "EN"], ["en-GB", "EN"], [" EN-aU ", "EN"],
  ["km", "KH"], ["km-KH", "KH"], ["KM-other", "KH"],
  ["zh", "CN"], ["zh-CN", "CN"], ["zh-Hans", "CN"], ["zh-TW", "CN"], ["zh-Hant", "CN"], [" Zh-anything ", "CN"],
  ["fr", "KH"], ["english", "KH"], ["en_US", "KH"], ["", "KH"], [undefined, "KH"], [null, "KH"], [42, "KH"],
])("maps first-launch Telegram hint %s to %s", (hintCode, expected) => {
  const hint = telegramHint(hintCode);
  const write = vi.spyOn(Storage.prototype, "setItem");
  render(<Owner />);
  expect(screen.getByRole("combobox")).toHaveTextContent(expected);
  expect(screen.getByText(langData[expected].checkout)).toBeInTheDocument();
  expect(localStorage.getItem("lang")).toBe(expected);
  expect(hint).toHaveBeenCalledOnce();
  expect(write).toHaveBeenCalledExactlyOnceWith("lang", expected);
});

it.each(["invalid", "en", " KH "])("replaces invalid saved preference %s with KH when the hint is unsupported", saved => {
  localStorage.setItem("lang", saved); telegramHint("fr"); render(<Owner />);
  expect(screen.getByRole("combobox")).toHaveTextContent("KH");
  expect(localStorage.getItem("lang")).toBe("KH");
});

it("uses and saves KH when Telegram has no user language hint", () => {
  window.Telegram = { WebApp: { initDataUnsafe: {}, onEvent: vi.fn(), offEvent: vi.fn() } };
  render(<Owner />);
  expect(screen.getByRole("combobox")).toHaveTextContent("KH");
  expect(localStorage.getItem("lang")).toBe("KH");
});

it("detects once under StrictMode, then preserves a manual choice across navigation and a fresh launch", () => {
  const hint = telegramHint("km");
  const read = vi.spyOn(Storage.prototype, "getItem");
  const write = vi.spyOn(Storage.prototype, "setItem");
  const onMount = vi.fn();
  const first = render(<StrictMode><Owner initialLang="KH" onMount={onMount} /></StrictMode>);
  expect(screen.getByRole("combobox")).toHaveTextContent("KH");
  expect(read.mock.calls.filter(([key]) => key === "lang")).toHaveLength(1);
  expect(write).toHaveBeenCalledExactlyOnceWith("lang", "KH");
  expect(hint).toHaveBeenCalledOnce();
  const initialMounts = onMount.mock.calls.length;
  selectTelegramLanguage("CN", screen.getByRole("combobox"));
  fireEvent.change(screen.getByLabelText("Draft field"), { target: { value: "Keep form changes" } });
  fireEvent.click(screen.getByRole("link", { name: "Orders route" }));
  expect(screen.getByTestId("route")).toHaveTextContent("/telegram-app/orders|");
  expect(screen.getByLabelText("Draft field")).toHaveValue("Keep form changes");
  expect(screen.getByRole("combobox")).toHaveTextContent("CN");
  expect(onMount).toHaveBeenCalledTimes(initialMounts);
  expect(hint).toHaveBeenCalledOnce();
  expect(read.mock.calls.filter(([key]) => key === "lang")).toHaveLength(1);
  expect(write.mock.calls).toEqual([["lang", "KH"], ["lang", "CN"]]);
  first.unmount();
  hint.mockClear(); write.mockClear();
  render(<StrictMode><Owner path="/telegram-app/payment/current-payment" /></StrictMode>);
  expect(screen.getByRole("combobox")).toHaveTextContent("CN");
  expect(screen.getByTestId("route")).toHaveTextContent("/telegram-app/payment/current-payment|");
  expect(hint).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
});

it.each(["read", "write", "both"])("keeps detection and manual selection stable when storage %s fails under StrictMode", failure => {
  const hint = telegramHint("zh-Hant");
  const originalRead = Storage.prototype.getItem;
  const originalWrite = Storage.prototype.setItem;
  const read = vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (key) {
    if (key === "lang" && failure !== "write") throw new Error("Storage read unavailable");
    return originalRead.call(this, key);
  });
  const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (key, value) {
    if (key === "lang" && failure !== "read") throw new Error("Storage write unavailable");
    return originalWrite.call(this, key, value);
  });
  render(<StrictMode><Owner initialLang="KH" /></StrictMode>);
  expect(screen.getByRole("combobox")).toHaveTextContent("CN");
  expect(read.mock.calls.filter(([key]) => key === "lang")).toHaveLength(1);
  expect(write).toHaveBeenCalledExactlyOnceWith("lang", "CN");
  expect(hint).toHaveBeenCalledOnce();
  selectTelegramLanguage("EN", screen.getByRole("combobox"));
  fireEvent.click(screen.getByRole("link", { name: "Orders route" }));
  expect(screen.getByRole("combobox")).toHaveTextContent("EN");
  expect(screen.getByText(langData.EN.checkout)).toBeInTheDocument();
  expect(read.mock.calls.filter(([key]) => key === "lang")).toHaveLength(1);
  expect(write.mock.calls).toEqual([["lang", "CN"], ["lang", "EN"]]);
  expect(hint).toHaveBeenCalledOnce();
});

it("keeps in-memory switching usable when storage writes fail", () => {
  const setLang = vi.fn(); vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("unavailable"); });
  render(<TelegramLanguageProvider lang="KH" setLang={setLang}><TelegramLanguageSelector /></TelegramLanguageProvider>);
  selectTelegramLanguage("CN", screen.getByRole("combobox")); expect(setLang).toHaveBeenCalledWith("CN");
});

it.each(["product/49", "cart", "checkout", "orders", "addresses/3/edit", "payment/current-payment"])("language updates keep %s route, mounted state, session and draft intact", async route => {
  localStorage.setItem("token", "language-test-token"); localStorage.setItem("cart", "unchanged guest cart");
  const hint = telegramHint("en-US");
  primeTelegramSessionBinding({ token: "language-test-token", initData: "language-launch", account: user, user });
  saveTelegramCheckoutDraft(draft);
  const beforeStorage = sessionStorage.getItem("bbs.telegramCheckoutDraft");
  const api = { post: vi.fn(), get: vi.fn() }; const onMount = vi.fn();
  render(<Owner path={`/telegram-app/${route}`} onMount={onMount} api={api} />); await screen.findByText("Verified");
  expect(screen.getByRole("combobox")).toHaveTextContent("EN");
  expect(localStorage.getItem("lang")).toBe("EN");
  expect(hint).toHaveBeenCalledOnce();
  const beforeRoute = screen.getByTestId("route").textContent;
  fireEvent.change(screen.getByLabelText("Draft field"), { target: { value: "Keep unsaved changes" } });
  selectTelegramLanguage("CN", screen.getByRole("combobox"));
  await waitFor(() => expect(screen.getByText(langData.CN.checkout)).toBeInTheDocument());
  expect(screen.getByTestId("route").textContent).toBe(beforeRoute); expect(onMount).toHaveBeenCalledOnce();
  expect(screen.getByLabelText("Draft field")).toHaveValue("Keep unsaved changes");
  expect(getTelegramSessionUser()).toEqual(user); expect(localStorage.getItem("token")).toBe("language-test-token");
  expect(readTelegramCheckoutDraft()).toEqual({ ...draft, customerId: 28 });
  expect(sessionStorage.getItem("bbs.telegramCheckoutDraft")).toBe(beforeStorage);
  expect(localStorage.getItem("cart")).toBe("unchanged guest cart");
  expect(api.post).not.toHaveBeenCalled(); expect(api.get).not.toHaveBeenCalled();
  expect(window.Telegram.WebApp.onEvent).toHaveBeenCalledTimes(2);
  expect(window.Telegram.WebApp.offEvent).not.toHaveBeenCalled();
  expect(axios.defaults.headers.common.Authorization).toBeUndefined();
  expect(window.Telegram.WebApp.colorScheme).toBe("dark");
  expect(window.Telegram.WebApp.initData).toBe("language-launch");
  expect(hint).toHaveBeenCalledOnce();
});
