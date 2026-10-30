// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import axios from "axios";
import ProfilePhotoDialog from "./ProfilePhotoDialog";
import langData from "../lang";
import { MemoryRouter, useLocation } from "react-router-dom";
import AdminSidebar from "./admin/AdminSidebar";

vi.mock("axios", () => ({
  default: {
    defaults: { baseURL: "/api" },
    delete: vi.fn(),
    post: vi.fn(),
  },
}));
vi.mock("./ProfilePhotoViewer", () => ({ default: () => null }));
vi.mock("./ThemeSelector", () => ({ default: () => null }));
vi.mock("./ProfilePhotoCropper", () => ({
  default: ({ onReady, compact }) => <button type="button" data-compact={compact} onClick={() => onReady(true)}>Crop ready</button>,
}));
vi.mock("../utils/profileCrop", () => ({
  exportProfileCrop: vi.fn().mockResolvedValue(new Blob(["photo"], { type: "image/webp" })),
}));
vi.mock("../utils/profilePhoto", async importOriginal => ({
  ...await importOriginal(),
  storeUpdatedUser: vi.fn(),
}));

const t = {
  close: "Close",
  photoPolish: { title: "Edit Profile Photo", help: "JPG, PNG or WebP · Max 5 MB", choose: "Choose New Photo", drag: "Drag photo to reposition" },
  profilePhoto: "Profile Photo",
  profilePhotoHelp: "Choose and crop a profile photo.",
  profilePhotoView: "View profile photo",
  profilePhotoChoose: "Change Photo",
  profileCropChooseDifferent: "Choose Different",
  profilePhotoRemove: "Delete",
  cancel: "Close",
  profilePhotoSave: "Save",
  profileCropUpload: "Save",
  profilePhotoSaving: "Saving",
  profilePhotoRemoved: "Removed",
  profilePhotoUpdated: "Updated",
  profilePhotoFailed: "Failed",
};

const admin = {
  id: 1,
  role: "admin",
  name: "Admin User",
  profile_photo: "/admin.jpg",
};

describe("ProfilePhotoDialog shared compact presentation", () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = vi.fn(function showModal() {
      this.setAttribute("open", "");
    });
    HTMLDialogElement.prototype.close = vi.fn(function close() {
      this.removeAttribute("open");
    });
    URL.createObjectURL = vi.fn(() => "blob:profile-photo");
    URL.revokeObjectURL = vi.fn();
    axios.delete.mockResolvedValue({ data: { user: admin } });
    axios.post.mockResolvedValue({ data: { user: admin } });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    localStorage.clear();
    delete window.Telegram;
    document.documentElement.removeAttribute("data-theme");
  });

  it("applies the dark-style hook only to the explicit admin context", () => {
    const view = render(<ProfilePhotoDialog context="admin" user={admin} t={t} onClose={vi.fn()} />);
    expect(screen.getByRole("dialog")).toHaveClass("admin-profile-photo-dialog");
    expect(screen.getByRole("dialog")).toHaveClass("compact-profile-photo-dialog");
    expect(screen.getByRole("button", { name: t.photoPolish.choose })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Delete" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    view.unmount();

    render(<ProfilePhotoDialog user={{ ...admin, role: "customer" }} t={t} onClose={vi.fn()} />);
    expect(screen.getByRole("dialog")).toHaveClass("customer-profile-photo-dialog");
    expect(screen.getByRole("dialog")).toHaveClass("compact-profile-photo-dialog");
    expect(screen.getByRole("dialog")).not.toHaveClass("admin-profile-photo-dialog");
  });

  it("opens the shared Profile page from the Admin sidebar instead of a photo modal", () => {
    localStorage.setItem("user", JSON.stringify(admin));
    function CurrentPath() { return <output data-testid="current-path">{useLocation().pathname}</output>; }
    render(<MemoryRouter initialEntries={["/dashboard"]}><AdminSidebar lang="EN" onClose={vi.fn()} /><CurrentPath /></MemoryRouter>);
    fireEvent.click(screen.getByRole("link", { name: "My Profile: Admin User" }));
    expect(screen.getByTestId("current-path")).toHaveTextContent("/admin/profile");
    expect(screen.queryByRole("dialog", { name: langData.EN.photoPolish.title })).not.toBeInTheDocument();
    expect(axios.post).not.toHaveBeenCalled();
    expect(axios.delete).not.toHaveBeenCalled();
  });

  it("keeps the Staff sidebar profile entry and points it to the shared route", () => {
    localStorage.setItem("user", JSON.stringify({ ...admin, role: "staff", name: "Staff Member" }));
    function CurrentPath() { return <output data-testid="current-path">{useLocation().pathname}</output>; }
    render(<MemoryRouter initialEntries={["/admin/orders"]}><AdminSidebar lang="EN" onClose={vi.fn()} /><CurrentPath /></MemoryRouter>);

    fireEvent.click(screen.getByRole("link", { name: "My Profile: Staff Member" }));
    expect(screen.getByTestId("current-path")).toHaveTextContent("/admin/profile");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("preserves close and delete actions", async () => {
    const onClose = vi.fn();
    render(<ProfilePhotoDialog context="admin" user={admin} t={t} onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(axios.delete).toHaveBeenCalledWith("/me/profile-photo"));
  });

  it("preserves photo selection and save", async () => {
    render(<ProfilePhotoDialog context="admin" user={admin} t={t} onClose={vi.fn()} />);
    const file = new File(["image"], "profile.png", { type: "image/png" });

    fireEvent.change(document.body.querySelector('input[type="file"]'), { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "Crop ready" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(axios.post).toHaveBeenCalledWith("/me/profile-photo", expect.any(FormData)));
  });

  it.each(["EN", "KH", "CN"])("shows the localized iOS Files fallback for Telegram in %s", lang => {
    window.Telegram = { WebApp: { platform: "ios" } };
    render(<ProfilePhotoDialog user={{ ...admin, role: "customer" }} t={langData[lang]} portalContainer={document.body} onClose={vi.fn()} />);

    expect(screen.getByText(langData[lang].photoPolish.iosPhotoLibraryHint)).toBeInTheDocument();
    expect(document.querySelector('input[type="file"]')).toHaveAttribute("accept", "image/jpeg,image/png,image/webp");
    fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [new File(["photo"], "photo.png", { type: "image/png" })] } });
    expect(screen.getByRole("button", { name: "Crop ready" })).toBeInTheDocument();
  });

  it.each(["tdesktop", "macos"])("does not show the iOS fallback on Telegram %s", platform => {
    window.Telegram = { WebApp: { platform } };
    render(<ProfilePhotoDialog user={{ ...admin, role: "customer" }} t={langData.EN} portalContainer={document.body} onClose={vi.fn()} />);

    expect(screen.queryByText(langData.EN.photoPolish.iosPhotoLibraryHint)).not.toBeInTheDocument();
  });

  it("does not show Telegram guidance on the website, even if Telegram is present globally", () => {
    window.Telegram = { WebApp: { platform: "ios" } };
    render(<ProfilePhotoDialog user={{ ...admin, role: "customer" }} t={langData.EN} onClose={vi.fn()} />);

    expect(screen.queryByText(langData.EN.photoPolish.iosPhotoLibraryHint)).not.toBeInTheDocument();
  });

  it.each(["admin", "staff", "customer"])("uses the customer selection/upload experience for %s", async role => {
    render(<ProfilePhotoDialog context={role === "customer" ? "customer" : "admin"} user={{ ...admin, role }} t={t} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Crop ready' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled();
    fireEvent.change(document.querySelector('input[type=file]'), { target: { files: [new File(['photo'], 'private-name.png', { type: 'image/png' })] } });
    expect(screen.queryByText('private-name.png')).not.toBeInTheDocument();
    expect(screen.queryByText(admin.name)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Crop ready' })).toHaveAttribute("data-compact", "true");
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Crop ready' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(axios.post).toHaveBeenCalledWith('/me/profile-photo', expect.any(FormData)));
    await screen.findByText('Updated');
    expect(screen.queryByRole('button', { name: 'Crop ready' })).not.toBeInTheDocument();
  });

  it.each(["EN", "KH", "CN"])("reuses photo translations for every role in %s", lang => {
    const tx = langData[lang];
    for (const role of ["admin", "staff", "customer"]) {
      const view = render(<ProfilePhotoDialog user={{ ...admin, role }} t={tx} onClose={vi.fn()} />);
      expect(screen.getByRole("dialog")).toHaveAccessibleName(tx.photoPolish.title);
      expect(screen.getByText(tx.photoPolish.help)).toBeInTheDocument();
      fireEvent.change(document.querySelector("input[type=file]"), { target: { files: [new File(["photo"], "photo.png", { type: "image/png" })] } });
      expect(screen.getByRole("button", { name: tx.profileCropChooseDifferent })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: tx.profilePhotoSave })).toBeDisabled();
      expect(screen.getByRole("button", { name: tx.cancel })).toBeInTheDocument();
      view.unmount();
    }
  });

  it.each(["light", "dark"])("keeps the shared layout and existing admin theme hook in %s mode", theme => {
    document.documentElement.dataset.theme = theme;
    for (const role of ["admin", "staff"]) {
      const view = render(<ProfilePhotoDialog context="admin" user={{ ...admin, role }} t={t} onClose={vi.fn()} />);
      expect(screen.getByRole("dialog")).toHaveClass("compact-profile-photo-dialog", "admin-profile-photo-dialog");
      expect(document.documentElement.dataset.theme).toBe(theme);
      view.unmount();
    }
  });

  it("shows the existing current-photo preview and falls back cleanly", () => {
    const view = render(<ProfilePhotoDialog context="admin" user={{ ...admin, profile_photo_url: "/storage/photo.jpg" }} t={t} onClose={vi.fn()} />);
    expect(screen.getByRole("button", { name: t.profilePhotoView }).querySelector("img")).toHaveAttribute("src", `${window.location.origin}/storage/photo.jpg`);
    fireEvent.error(document.querySelector(".profile-photo-preview img"));
    expect(document.querySelector(".profile-photo-preview .bi-person-fill")).toBeInTheDocument();
    view.unmount();
    render(<ProfilePhotoDialog user={{ ...admin, profile_photo: null }} t={t} onClose={vi.fn()} />);
    expect(document.querySelector(".profile-photo-preview .bi-person-fill")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t.profilePhotoRemove })).not.toBeInTheDocument();
  });

  it.each([
    ["invalid type", new File(["x"], "photo.svg", { type: "image/svg+xml" }), "profilePhotoInvalidImage"],
    ["oversized file", new File([new Uint8Array(5 * 1024 * 1024 + 1)], "photo.png", { type: "image/png" }), "profilePhotoTooLarge"],
  ])("preserves validation for %s", (_, file, errorKey) => {
    render(<ProfilePhotoDialog context="admin" user={admin} t={langData.EN} onClose={vi.fn()} />);
    fireEvent.change(document.querySelector("input[type=file]"), { target: { files: [file] } });
    expect(screen.getByRole("alert")).toHaveTextContent(langData.EN[errorKey]);
    expect(axios.post).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Crop ready" })).not.toBeInTheDocument();
  });

  it("cancels a selected photo without uploading or removing it", () => {
    const onClose = vi.fn();
    render(<ProfilePhotoDialog context="admin" user={admin} t={langData.EN} onClose={onClose} />);
    fireEvent.change(document.querySelector("input[type=file]"), { target: { files: [new File(["photo"], "photo.png", { type: "image/png" })] } });
    fireEvent.click(screen.getByRole("button", { name: langData.EN.cancel }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(axios.post).not.toHaveBeenCalled();
    expect(axios.delete).not.toHaveBeenCalled();
  });
});
