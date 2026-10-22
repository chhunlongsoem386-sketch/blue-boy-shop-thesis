import axios from "axios";

export const readStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user") || "null");
  } catch {
    return null;
  }
};

export const profilePhotoUrl = (user) => {
  const path = user?.profile_photo_url;
  if (!path) return "";

  try {
    const base = new URL(axios.defaults.baseURL || "/api", window.location.origin);
    const url = new URL(path, base);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
};

export const storeUpdatedUser = (user) => {
  // Do not restore an old session if the user signed out during an upload.
  if (readStoredUser()?.id !== user.id) return;
  localStorage.setItem("user", JSON.stringify(user));
  window.dispatchEvent(new Event("userChanged"));
};
