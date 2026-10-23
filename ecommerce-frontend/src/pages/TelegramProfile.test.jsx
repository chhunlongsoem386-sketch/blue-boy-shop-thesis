// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useState } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axios from "axios";
import { ThemeProvider } from "../context/ThemeContext";
import langData from "../lang";
import MyProfile from "./MyProfile";
import { CheckoutShippingAddress } from "./CheckoutShippingAddress";
import { clearTelegramSessionBinding, getTelegramSessionUser, primeTelegramSessionBinding } from "../utils/telegramSession";

vi.mock("axios", () => ({ default: { defaults: { baseURL: "https://api.example/api", headers: { common: {} } }, create: vi.fn(), get: vi.fn(), put: vi.fn(), post: vi.fn() } }));

const customer = {
  id: 77, role: "customer", name: "Telegram Customer", email: "telegram@example.com",
  phone: "012345678", email_verified_at: "2026-01-01T00:00:00Z", created_at: "2025-01-01T00:00:00Z",
  profile_photo_url: "/storage/profile/customer.png",
};

function Harness({ initialLang = "EN" }) {
  const [lang, setLang] = useState(initialLang);
  return <ThemeProvider><MemoryRouter initialEntries={[{ pathname: "/telegram-app/profile", state: { from: "/telegram-app/orders" } }]}><Routes>
    <Route path="/telegram-app/profile" element={<MyProfile lang={lang} setLang={setLang} telegramMode />} />
    <Route path="/telegram-app/profile/addresses" element={<CheckoutShippingAddress lang={lang} mode="telegram-profile" />} />
    <Route path="/telegram-app/orders" element={<p>Telegram orders destination</p>} />
    <Route path="/telegram-app/shop" element={<p>Telegram shop destination</p>} />
  </Routes></MemoryRouter></ThemeProvider>;
}

beforeEach(() => {
  window.scrollTo = vi.fn();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  localStorage.clear();
  localStorage.setItem("token", "telegram-profile-token");
  localStorage.setItem("user", JSON.stringify(customer));
  window.Telegram = { WebApp: { initData: "validated-launch", platform: "tdesktop", colorScheme: "dark", onEvent: vi.fn(), offEvent: vi.fn() } };
  primeTelegramSessionBinding({ initData: "validated-launch", token: "telegram-profile-token", account: customer, user: customer });
  axios.create.mockReturnValue(axios);
  axios.get.mockImplementation((url) => {
    if (url === "/me/account") return Promise.resolve({ data: { user: customer, customer: { phone: customer.phone } } });
    if (url === "/me") return Promise.resolve({ data: customer });
    if (url === "/me/addresses") return Promise.resolve({ data: { addresses: [{ id: 1, is_default: true, recipient_name: customer.name, phone: customer.phone }] } });
    throw new Error(`Unexpected GET ${url}`);
  });
});

afterEach(() => {
  cleanup();
  clearTelegramSessionBinding();
  localStorage.clear();
  delete window.Telegram;
  vi.clearAllMocks();
  document.documentElement.removeAttribute("data-theme");
});

it("renders the verified Telegram customer and reuses profile photo, address, email and account data", async () => {
  render(<Harness />);
  await screen.findByRole("heading", { name: langData.EN.myProfileText.information });
  expect(screen.getByText(customer.name)).toBeInTheDocument();
  expect(screen.getAllByText(customer.email)).toHaveLength(2);
  expect(screen.getByText(customer.phone)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: langData.EN.profileDashboard.emailVerified })).toBeInTheDocument();
  expect(document.querySelector(".profile-dashboard-avatar img")).toHaveAttribute("src", "https://api.example/storage/profile/customer.png");
  await screen.findByText("1 saved addresses");
  expect(screen.getByRole("link", { name: langData.EN.myOrderHistory })).toHaveAttribute("href", "/telegram-app/orders");
  expect(screen.getByRole("link", { name: new RegExp(langData.EN.savedAddresses.title) })).toHaveAttribute("href", "/telegram-app/profile/addresses");
  expect(screen.getByRole("link", { name: new RegExp(langData.EN.telegramAccountsTitle) })).toHaveAttribute("href", "/telegram-app/accounts");
  expect(screen.getByText(langData.EN.telegramManageSubtitle)).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: langData.EN.telegramConnectedAccountsTitle })).toBeInTheDocument();
  expect(screen.getByText("Telegram", { selector: "strong" })).toBeInTheDocument();
  expect(screen.getByText(langData.EN.telegramConnectedStatus)).toBeInTheDocument();
  expect(screen.getByText(langData.EN.telegramSignInAvailable)).toBeInTheDocument();
  expect(screen.getByText(langData.EN.telegramConnectedAccountsHelp)).toBeInTheDocument();
  expect(screen.getByText(langData.EN.darkMode)).toBeInTheDocument();
  expect(screen.getByRole("group", { name: langData.EN.themeLabel })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: langData.EN.followTelegram })).toHaveAttribute("aria-pressed", "true");
});

it("validates Telegram initData before loading the existing customer profile", async () => {
  clearTelegramSessionBinding();
  axios.post.mockResolvedValue({ data: { restored: true, user: customer } });
  render(<Harness />);
  await screen.findByRole("heading", { name: langData.EN.profileDashboard.settings });
  expect(axios.post).toHaveBeenCalledWith("/telegram-mini-app/restore-session", { init_data: "validated-launch" }, {
    headers: { Authorization: "Bearer telegram-profile-token" },
  });
  expect(axios.get).toHaveBeenCalledWith("/me/account", { headers: { Authorization: "Bearer telegram-profile-token" } });
});

it("saves profile edits through the existing endpoint and keeps mini-app order navigation", async () => {
  axios.put.mockResolvedValue({ data: { user: { ...customer, name: "Updated Telegram Customer" }, customer: { phone: "098765432" } } });
  render(<Harness />);
  await screen.findByText(customer.name);
  fireEvent.click(screen.getByRole("button", { name: langData.EN.profileDashboard.edit }));
  expect(screen.getByRole("main").contains(screen.getByRole("dialog"))).toBe(true);
  fireEvent.change(screen.getByLabelText(langData.EN.myProfileText.name), { target: { value: "Updated Telegram Customer" } });
  fireEvent.change(screen.getByLabelText(langData.EN.myProfileText.phone), { target: { value: "098765432" } });
  fireEvent.click(screen.getByRole("button", { name: langData.EN.myProfileText.save }));
  await screen.findByText(langData.EN.myProfileText.saved);
  expect(axios.put).toHaveBeenCalledWith("/me/account", { name: "Updated Telegram Customer", phone: "098765432" });
  expect(getTelegramSessionUser()?.name).toBe("Updated Telegram Customer");
  fireEvent.click(screen.getByRole("link", { name: langData.EN.myOrderHistory }));
  expect(await screen.findByText("Telegram orders destination")).toBeInTheDocument();
});

it("keeps profile action dialogs inside the live Telegram theme root", async () => {
  render(<Harness />);
  await screen.findByText(customer.name);
  fireEvent.click(screen.getByRole("button", { name: langData.EN.profileDashboard.edit }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog.closest("[data-telegram-theme]")).toHaveAttribute("data-telegram-theme", "dark");
});

it("keeps the profile photo dialog inside the live Telegram theme root", async () => {
  render(<Harness />);
  await screen.findByText(customer.name);
  fireEvent.click(screen.getByRole("button", { name: langData.EN.myProfileText.changePhoto }));
  const dialog = await screen.findByRole("dialog", { name: langData.EN.photoPolish.title });
  expect(dialog.closest("[data-telegram-theme]")).toHaveAttribute("data-telegram-theme", "dark");
  expect(screen.queryByText(langData.EN.photoPolish.iosPhotoLibraryHint)).not.toBeInTheDocument();
});

it.each(["EN", "KH", "CN"])("shows the localized Photo Library fallback in Telegram iOS (%s)", async lang => {
  window.Telegram.WebApp.platform = "ios";
  render(<Harness initialLang={lang} />);
  await screen.findByText(customer.name);
  fireEvent.click(screen.getByRole("button", { name: langData[lang].myProfileText.changePhoto }));

  expect(await screen.findByText(langData[lang].photoPolish.iosPhotoLibraryHint)).toBeInTheDocument();
});

it("keeps the email-change dialog and its current-password field under Telegram dark theme", async () => {
  render(<Harness />);
  await screen.findByText(customer.name);
  fireEvent.click(document.querySelector(".profile-dashboard-email > button"));
  const dialog = await waitFor(() => {
    const element = document.querySelector(".profile-action-modal");
    expect(element).toBeTruthy();
    return element;
  });
  expect(dialog.closest("[data-telegram-theme]")).toHaveAttribute("data-telegram-theme", "dark");
  expect(dialog.querySelector("#email-change-password")).toBeInTheDocument();
});

it("keeps change-password and recovery dialogs under Telegram dark theme", async () => {
  render(<Harness />);
  await screen.findByText(customer.name);
  const securitySummary = screen.getByText(langData.EN.profileDashboard.securityHint).closest("summary");
  expect(securitySummary).not.toBeNull();
  fireEvent.click(securitySummary);
  const changePassword = screen.getByRole("button", { name: langData.EN.customerPassword.change });
  expect(changePassword).toBeVisible();
  fireEvent.click(changePassword);
  await waitFor(() => expect(document.querySelector(".profile-action-modal")).toBeInTheDocument());
  let dialog = document.querySelector(".profile-action-modal");
  expect(dialog.closest("[data-telegram-theme]")).toHaveAttribute("data-telegram-theme", "dark");
  expect(screen.getByLabelText(langData.EN.customerPassword.current)).toBeInTheDocument();
  fireEvent.click(document.querySelector(".profile-action-modal .profile-action-header button"));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: langData.EN.accountRecovery.action }));
  dialog = await screen.findByRole("dialog");
  expect(dialog.closest("[data-telegram-theme]")).toHaveAttribute("data-telegram-theme", "dark");
});

it("opens shared saved-address management inside the Telegram profile flow", async () => {
  render(<Harness />);
  await screen.findByRole("heading", { name: langData.EN.profileDashboard.settings });
  fireEvent.click(screen.getByRole("link", { name: new RegExp(langData.EN.savedAddresses.title) }));
  expect(await screen.findByRole("heading", { name: langData.EN.savedAddresses.title })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: langData.EN.shippingAddressFlow.back })).toHaveAttribute("href", "/telegram-app/profile");
  expect(screen.getByRole("link", { name: new RegExp(`${langData.EN.savedAddresses.edit}: ${customer.name} — ${customer.phone}`) })).toHaveAttribute("href", "/telegram-app/profile/addresses/1/edit");
});

it.each(["light", "dark"])("keeps saved-address delete confirmation inside the Telegram %s theme root", async (theme) => {
  window.Telegram.WebApp.colorScheme = theme;
  render(<Harness />);
  await screen.findByRole("heading", { name: langData.EN.profileDashboard.settings });
  fireEvent.click(screen.getByRole("link", { name: new RegExp(langData.EN.savedAddresses.title) }));
  await screen.findByRole("heading", { name: langData.EN.savedAddresses.title });
  fireEvent.click(screen.getByRole("button", { name: langData.EN.savedAddresses.delete }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog.closest("[data-telegram-theme]")).toHaveAttribute("data-telegram-theme", theme);
});

it("returns Back to the previous Mini App page", async () => {
  render(<Harness />);
  await screen.findByRole("heading", { name: langData.EN.profileDashboard.settings });
  fireEvent.click(screen.getByRole("button", { name: langData.EN.shippingAddressFlow.back }));
  expect(await screen.findByText("Telegram orders destination")).toBeInTheDocument();
});

it("keeps the Telegram theme authoritative and reacts to Telegram theme changes", async () => {
  render(<Harness />);
  await screen.findByRole("heading", { name: langData.EN.profileDashboard.settings });
  const registered = window.Telegram.WebApp.onEvent.mock.calls.find(([event]) => event === "themeChanged");
  expect(registered).toBeTruthy();
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
  expect(screen.getByText(langData.EN.darkMode)).toBeInTheDocument();
  act(() => { window.Telegram.WebApp.colorScheme = "light"; registered[1](); });
  await waitFor(() => expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "light"));
  expect(screen.getByText(langData.EN.lightMode)).toBeInTheDocument();
});

it("keeps a manually selected Mini App theme until Follow Telegram is selected", async () => {
  render(<Harness />);
  await screen.findByRole("heading", { name: langData.EN.profileDashboard.settings });
  fireEvent.click(screen.getByRole("button", { name: langData.EN.lightMode }));
  expect(localStorage.getItem("bbs.telegram.theme")).toBe("light");
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "light");
  act(() => { window.Telegram.WebApp.colorScheme = "light"; window.Telegram.WebApp.onEvent.mock.calls.find(([event]) => event === "themeChanged")[1](); });
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "light");
  act(() => { window.Telegram.WebApp.colorScheme = "dark"; window.Telegram.WebApp.onEvent.mock.calls.find(([event]) => event === "themeChanged")[1](); });
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "light");
  fireEvent.click(screen.getByRole("button", { name: langData.EN.followTelegram }));
  expect(screen.getByRole("main")).toHaveAttribute("data-telegram-theme", "dark");
});

it("keeps Telegram Light surfaces authoritative when the website preference is Dark", async () => {
  localStorage.setItem("bbs.theme", "dark");
  window.Telegram.WebApp.colorScheme = "light";
  render(<Harness />);
  await screen.findByRole("heading", { name: langData.EN.profileDashboard.settings });

  const profile = screen.getByRole("main");
  expect(profile).toHaveAttribute("data-telegram-theme", "light");
  expect(document.documentElement).toHaveAttribute("data-theme", "dark");
  expect(profile.querySelector(".profile-inline-settings")).toBeInTheDocument();
  expect(profile.querySelector(".profile-dashboard-menu")).toBeInTheDocument();
  expect(profile.querySelector(".profile-dashboard-information")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: new RegExp(langData.EN.telegramAccountsTitle) })).toBeInTheDocument();
});

it.each(["EN", "KH", "CN"])("localizes the reused profile in %s", async (lang) => {
  render(<Harness initialLang={lang} />);
  await screen.findByRole("heading", { name: langData[lang].profileDashboard.settings });
  expect(screen.getByRole("heading", { name: langData[lang].myProfileText.title })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: langData[lang].followTelegram })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: new RegExp(langData[lang].myProfileText.english) })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: new RegExp(langData[lang].myProfileText.khmer) })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: new RegExp(langData[lang].myProfileText.chinese) })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: langData[lang].telegramConnectedAccountsTitle })).toBeInTheDocument();
  expect(screen.getByText(langData[lang].telegramConnectedStatus)).toBeInTheDocument();
  expect(screen.getByText(langData[lang].telegramSignInAvailable)).toBeInTheDocument();
});

it.each(["light", "dark"])("renders connected account status within Telegram %s theme", async theme => {
  window.Telegram.WebApp.colorScheme = theme;
  render(<Harness />);
  await screen.findByRole("heading", { name: langData.EN.telegramConnectedAccountsTitle });
  const section = screen.getByRole("heading", { name: langData.EN.telegramConnectedAccountsTitle }).closest("section");
  expect(section).toHaveClass("telegram-connected-accounts");
  expect(section.closest("[data-telegram-theme]")).toHaveAttribute("data-telegram-theme", theme);
  expect(section).toHaveTextContent(langData.EN.telegramConnectedStatus);
  expect(section).toHaveTextContent(langData.EN.telegramSignInAvailable);
});

