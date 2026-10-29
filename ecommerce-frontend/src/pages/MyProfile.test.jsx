// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import axios from "axios";
import { ThemeProvider } from "../context/ThemeContext";
import SoundToggle from "../components/SoundToggle";
import langData from "../lang";
import { SOUND_PREFERENCE_KEY } from "../utils/sounds";
import MyProfile from "./MyProfile";

vi.mock("axios", () => ({
  default: {
    get: vi.fn(),
    put: vi.fn(),
  },
}));

vi.mock("../components/SavedAddressesSection", async () => {
  const { useEffect } = await import("react");
  return { default: function SavedAddressesSectionMock({ onCountChange }) {
    useEffect(() => { onCountChange?.(4); }, [onCountChange]);
    return null;
  } };
});
vi.mock("../components/CustomerEmailChangeSection", () => ({ default: () => null }));
vi.mock("../components/CustomerPasswordSection", () => ({ default: () => null }));
vi.mock("../components/ProfilePhotoDialog", () => ({ default: () => <div role="dialog" /> }));
vi.mock("../components/UserAvatar", () => ({ default: () => <div data-testid="avatar" /> }));
vi.mock("../utils/profilePhoto", () => ({
  readStoredUser: () => JSON.parse(localStorage.getItem("user") || "null"),
  storeUpdatedUser: vi.fn(),
}));

const user = {
  id: 7,
  name: "Profile Customer",
  role: "customer",
  email: "customer@example.com",
  email_verified_at: "2026-01-01T00:00:00Z",
  created_at: "2025-01-01T00:00:00Z",
};

function ProfileHarness() {
  const [lang, setLang] = useState(localStorage.getItem("lang") || "EN");

  return <>
    <output data-testid="global-language">{lang}</output>
    <button type="button" onClick={() => { localStorage.setItem("lang", "EN"); setLang("EN"); }}>Navbar EN</button>
    <div data-testid="navbar-sound"><SoundToggle t={langData[lang]} showText={false} /></div>
    <MyProfile lang={lang} setLang={setLang} />
  </>;
}

const renderProfile = () => render(
  <ThemeProvider>
    <MemoryRouter>
      <ProfileHarness />
    </MemoryRouter>
  </ThemeProvider>
);

describe("MyProfile preferences", () => {
  let mediaListener;
  let systemDark;

  beforeEach(() => {
    window.scrollTo = vi.fn();
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
    localStorage.clear();
    localStorage.setItem("token", "test-token");
    localStorage.setItem("user", JSON.stringify(user));
    localStorage.setItem("lang", "EN");
    systemDark = false;
    window.matchMedia = vi.fn(() => ({
      get matches() { return systemDark; },
      addEventListener: vi.fn((_event, listener) => { mediaListener = listener; }),
      removeEventListener: vi.fn(),
    }));
    axios.get.mockResolvedValue({ data: { user, customer: { phone: "012345678" } } });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.style.colorScheme = "";
    document.documentElement.style.backgroundColor = "";
  });

  it("exposes the website wishlist from the existing customer profile menu", async () => {
    renderProfile();
    await screen.findByRole("heading", { name: "Settings" });

    const wishlistLink = screen.getByRole("link", { name: langData.EN.myWishlist });
    expect(wishlistLink).toHaveAttribute("href", "/wishlist");
    expect(wishlistLink).toHaveClass("profile-dashboard-row");
  });

  it("changes and persists light, dark, and system through ThemeProvider", async () => {
    renderProfile();
    await screen.findByRole("heading", { name: "Settings" });

    fireEvent.click(screen.getByRole("button", { name: "Dark Mode" }));
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    expect(localStorage.getItem("bbs.theme")).toBe("dark");

    fireEvent.click(screen.getByRole("button", { name: "Light Mode" }));
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
    expect(localStorage.getItem("bbs.theme")).toBe("light");

    systemDark = true;
    fireEvent.click(screen.getByRole("button", { name: "System" }));
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    expect(localStorage.getItem("bbs.theme")).toBe("system");

    systemDark = false;
    mediaListener();
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
  });

  it("updates the shared language state, persistence, and profile selection in both directions", async () => {
    renderProfile();
    await screen.findByRole("heading", { name: "Settings" });

    fireEvent.click(screen.getByRole("button", { name: /KH Khmer/i }));
    expect(screen.getByTestId("global-language")).toHaveTextContent("KH");
    expect(localStorage.getItem("lang")).toBe("KH");
    expect(screen.getByRole("button", { name: /KH ខ្មែរ/i })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: /CN ចិន/i }));
    expect(screen.getByTestId("global-language")).toHaveTextContent("CN");
    expect(localStorage.getItem("lang")).toBe("CN");
    expect(screen.getByRole("button", { name: /CN 中文/i })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Navbar EN" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /EN English/i })).toHaveAttribute("aria-pressed", "true"));
    expect(localStorage.getItem("lang")).toBe("EN");
  });

  it("restores the existing persisted language and theme preferences on reload", async () => {
    localStorage.setItem("lang", "CN");
    localStorage.setItem("bbs.theme", "dark");
    localStorage.setItem(SOUND_PREFERENCE_KEY, "off");

    renderProfile();
    await screen.findByRole("heading", { name: "设置" });

    expect(screen.getByTestId("global-language")).toHaveTextContent("CN");
    expect(screen.getByRole("button", { name: /CN 中文/i })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "深色模式" })).toHaveAttribute("aria-pressed", "true");
    expect(within(screen.getByRole("group", { name: "声音" })).getByRole("button", { name: "声音关闭" })).toHaveAttribute("aria-pressed", "true");
    expect(within(screen.getByTestId("navbar-sound")).getByRole("button", { name: "声音" })).toHaveAttribute("aria-pressed", "false");
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
  });

  it.each(["EN", "KH", "CN"])("renders available Account Information in %s", async (lang) => {
    localStorage.setItem("lang", lang);
    renderProfile();
    await screen.findByRole("heading", { name: langData[lang].myProfileText.information });

    const labels = langData[lang].myProfileText;
    const dateLocale = { EN: "en", KH: "km", CN: "zh-CN" }[lang];
    expect(screen.getByText(labels.accountType)).toBeInTheDocument();
    expect(screen.getByText(langData[lang].customer)).toBeInTheDocument();
    expect(screen.getByText(labels.memberSince)).toBeInTheDocument();
    expect(screen.getByText(new Intl.DateTimeFormat(dateLocale, { year: "numeric", month: "long", day: "numeric" }).format(new Date(user.created_at)))).toBeInTheDocument();
    expect(screen.getByText(labels.emailStatus)).toBeInTheDocument();
    expect(screen.getByText(labels.verified)).toBeInTheDocument();
    expect(await screen.findByText("4", { exact: true })).toBeInTheDocument();
    expect(screen.getByText(langData[lang].savedAddresses.title)).toBeInTheDocument();
  });

  it("shows the existing localized unverified email state", async () => {
    const unverifiedUser = { ...user, email_verified_at: null };
    localStorage.setItem("user", JSON.stringify(unverifiedUser));
    axios.get.mockResolvedValue({ data: { user: unverifiedUser, customer: { phone: "012345678" } } });
    renderProfile();
    await screen.findByRole("heading", { name: langData.EN.myProfileText.information });
    expect(screen.getByText(langData.EN.myProfileText.unverified)).toBeInTheDocument();
  });

  it("synchronizes sound changes between My Profile and the navbar control", async () => {
    renderProfile();
    await screen.findByRole("heading", { name: "Settings" });

    const soundGroup = screen.getByRole("group", { name: "Sound" });
    const navbarSound = within(screen.getByTestId("navbar-sound")).getByRole("button", { name: "Sound" });
    expect(within(soundGroup).getByRole("button", { name: "Sound On" })).toHaveAttribute("aria-pressed", "true");
    expect(navbarSound).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(within(soundGroup).getByRole("button", { name: "Sound Off" }));
    expect(localStorage.getItem(SOUND_PREFERENCE_KEY)).toBe("off");
    expect(within(soundGroup).getByRole("button", { name: "Sound Off" })).toHaveAttribute("aria-pressed", "true");
    expect(navbarSound).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(navbarSound);
    expect(localStorage.getItem(SOUND_PREFERENCE_KEY)).toBe("on");
    expect(within(soundGroup).getByRole("button", { name: "Sound On" })).toHaveAttribute("aria-pressed", "true");
    expect(navbarSound).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(within(soundGroup).getByRole("button", { name: "Sound Off" }));
    fireEvent.click(within(soundGroup).getByRole("button", { name: "Sound On" }));
    expect(localStorage.getItem(SOUND_PREFERENCE_KEY)).toBe("on");
  });

  it.each([
    ["EN", "Sound", "Sound On", "Sound Off"],
    ["KH", "សំឡេង", "សំឡេង បើក", "សំឡេង បិទ"],
    ["CN", "声音", "声音开启", "声音关闭"],
  ])("renders the sound preference in %s", async (lang, groupLabel, onLabel, offLabel) => {
    localStorage.setItem("lang", lang);

    renderProfile();
    await screen.findByRole("heading", { name: langData[lang].profileDashboard.settings });
    await screen.findByRole("group", { name: groupLabel });

    const soundGroup = screen.getByRole("group", { name: groupLabel });
    expect(within(soundGroup).getByRole("button", { name: onLabel })).toBeInTheDocument();
    expect(within(soundGroup).getByRole("button", { name: offLabel })).toBeInTheDocument();
  });

  it("keeps the existing profile photo dialog action working", async () => {
    renderProfile();
    await screen.findByRole("heading", { name: "Settings" });

    fireEvent.click(screen.getByRole("button", { name: "Change Photo" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
  it("keeps fields hidden until editing and saves through the existing account endpoint", async () => {
    axios.put.mockResolvedValue({ data: { user: { ...user, name: 'Updated Customer' }, customer: { phone: '098765432' } } });
    renderProfile();
    await screen.findByText(user.name);
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: langData.EN.myOrderHistory })).toHaveAttribute('href', '/orders');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Profile' }));
    fireEvent.change(screen.getByLabelText(langData.EN.myProfileText.name), { target: { value: 'Updated Customer' } });
    fireEvent.change(screen.getByLabelText(langData.EN.myProfileText.phone), { target: { value: '098765432' } });
    fireEvent.click(screen.getByRole('button', { name: langData.EN.myProfileText.save }));
    await screen.findByText(langData.EN.myProfileText.saved);
    expect(axios.put).toHaveBeenCalledWith('/me/account', { name: 'Updated Customer', phone: '098765432' });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByText('Updated Customer')).toBeInTheDocument();
    expect(screen.getByText('098765432')).toBeInTheDocument();
  });

});
