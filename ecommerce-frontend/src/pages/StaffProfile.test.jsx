// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import axios from "axios";
import langData from "../lang";
import { ThemeProvider } from "../context/ThemeContext";
import StaffProfile from "./StaffProfile";

vi.mock("axios", () => ({ default: { get: vi.fn(), put: vi.fn() } }));
vi.mock("../components/UserAvatar", () => ({ default: () => <div data-testid="avatar" /> }));

const staff = {
  id: 12,
  name: "Staff Member",
  email: "staff@example.test",
  role: "staff",
  email_verified_at: "2026-01-01T00:00:00Z",
  created_at: "2025-01-01T00:00:00Z",
};
const admin = {
  id: 4,
  name: "Admin Account",
  email: "admin@example.test",
  role: "admin",
  email_verified_at: "2026-01-01T00:00:00Z",
  created_at: "2024-06-01T00:00:00Z",
};

const renderProfile = (lang = "EN") => render(
  <ThemeProvider>
    <MemoryRouter>
      <StaffProfile lang={lang} setLang={vi.fn()} />
    </MemoryRouter>
  </ThemeProvider>
);

describe("shared workspace profile", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("user", JSON.stringify(staff));
    window.matchMedia = vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close = function close() { this.removeAttribute("open"); };
    axios.get.mockResolvedValue({ data: { user: staff } });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("loads the authenticated staff profile without customer-only fields", async () => {
    renderProfile();

    await screen.findByText("Staff Member");
    expect(axios.get).toHaveBeenCalledWith("/me/workspace-profile");
    expect(screen.getByText("staff@example.test")).toBeInTheDocument();
    expect(screen.getByText("Staff", { selector: ".staff-profile-badge" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(screen.queryByText(/Shipping Address/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Order History/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/phone/i)).not.toBeInTheDocument();
  });

  it("updates the signed-in staff name through the self-profile endpoint", async () => {
    axios.put.mockResolvedValue({ data: { user: { ...staff, name: "Updated Staff" } } });
    renderProfile();
    await screen.findByText("Staff Member");

    fireEvent.click(screen.getByRole("button", { name: "Edit Profile" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Updated Staff" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));

    await waitFor(() => expect(axios.put).toHaveBeenCalledWith("/me/workspace-profile", { name: "Updated Staff" }));
    expect(screen.getByText("Updated Staff")).toBeInTheDocument();
  });

  it("shows the localized common profile title and Admin role for an Admin account", async () => {
    localStorage.setItem("user", JSON.stringify(admin));
    axios.get.mockResolvedValue({ data: { user: admin } });
    renderProfile();

    await screen.findByText("Admin Account");
    expect(axios.get).toHaveBeenCalledWith("/me/workspace-profile");
    expect(screen.getByRole("heading", { name: "My Profile" })).toBeInTheDocument();
    expect(screen.getByText("Admin", { selector: ".staff-profile-badge" })).toBeInTheDocument();
    expect(screen.getByText("Role: Admin")).toBeInTheDocument();
  });

  it.each(["EN", "KH", "CN"])("uses the existing %s role localization for Staff", async (lang) => {
    renderProfile(lang);
    await screen.findByText("Staff Member");

    expect(screen.getByText(langData[lang].staff, { selector: ".staff-profile-badge" })).toBeInTheDocument();
  });

  it("lets Admin edit only their own name using the common endpoint", async () => {
    localStorage.setItem("user", JSON.stringify(admin));
    axios.get.mockResolvedValue({ data: { user: admin } });
    axios.put.mockResolvedValue({ data: { user: { ...admin, name: "Updated Admin" } } });
    renderProfile();
    await screen.findByText("Admin Account");

    fireEvent.click(screen.getByRole("button", { name: "Edit Profile" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Updated Admin" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));

    await waitFor(() => expect(axios.put).toHaveBeenCalledWith("/me/workspace-profile", { name: "Updated Admin" }));
    expect(screen.getByText("Updated Admin")).toBeInTheDocument();
  });

  it.each([["Staff", staff], ["Admin", admin]])("opens the shared photo editor from the %s Profile", async (_role, profile) => {
    localStorage.setItem("user", JSON.stringify(profile));
    axios.get.mockResolvedValue({ data: { user: profile } });
    renderProfile();
    await screen.findByText(profile.name);
    fireEvent.click(screen.getByRole("button", { name: "Change profile photo" }));
    expect(screen.getByRole("dialog")).toHaveClass("compact-profile-photo-dialog", "admin-profile-photo-dialog");
    expect(screen.getByRole("button", { name: "Choose New Photo" })).toBeEnabled();
  });

  it("submits the authenticated password-change fields only", async () => {
    axios.put.mockResolvedValue({ data: { code: "passwordUpdated" } });
    renderProfile();
    await screen.findByText("Staff Member");

    fireEvent.click(screen.getByRole("button", { name: /Change Password/i }));
    fireEvent.change(screen.getByLabelText("Current Password"), { target: { value: "old-password" } });
    fireEvent.change(screen.getByLabelText("New Password"), { target: { value: "new-password" } });
    fireEvent.change(screen.getByLabelText("Confirm New Password"), { target: { value: "new-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Password" }));

    await waitFor(() => expect(axios.put).toHaveBeenCalledWith("/me/workspace-profile/password", {
      current_password: "old-password",
      password: "new-password",
      password_confirmation: "new-password",
    }));
  });
});
