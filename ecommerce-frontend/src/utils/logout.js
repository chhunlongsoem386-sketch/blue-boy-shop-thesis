import { clearTelegramSessionBinding } from "./telegramSession";
import axios from "axios";

let pendingLogout = null;

// Keep credentials until the revocation request finishes. Share an in-flight
// request across logout controls, and always leave the local session afterward.
export function logout() {
  if (pendingLogout) return pendingLogout;
  pendingLogout = (async () => {
    let revoked = true;
    try {
      const token = localStorage.getItem("token");
      if (token) {
        await axios.post("/logout", {}, {
          headers: { Authorization: `Bearer ${token}` },
          timeout: 8000,
        });
      }
    } catch (error) {
      // 401 means the credential is already unusable. Never log the Axios error:
      // its request configuration contains the Authorization header.
      revoked = error.response?.status === 401;
    } finally {
      clearTelegramSessionBinding();
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      delete axios.defaults.headers.common.Authorization;
      window.dispatchEvent(new Event("userChanged"));
    }
    return { revoked };
  })().finally(() => { pendingLogout = null; });
  return pendingLogout;
}
