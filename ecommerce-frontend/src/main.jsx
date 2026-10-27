import { safeLocalStorageGet, safeLocalStorageRemove } from "./utils/safeStorage.js";
import { clearTelegramSessionBinding } from "./utils/telegramSession";
import React from "react";
import ReactDOM from "react-dom/client";
import axios from "axios";

import App from "./App";
import TelegramStartupErrorBoundary from "./components/TelegramStartupErrorBoundary";
import ApplicationErrorBoundary from "./components/ApplicationErrorBoundary";
import "./components/application-error-boundary.css";
import { ThemeProvider } from "./context/ThemeContext.jsx";
import { installStaleChunkRecovery } from "./utils/staleChunkRecovery.js";
import "bootstrap/dist/css/bootstrap.min.css";
import "./index.css";
import "./styles/theme.css";
import "./styles/customer-theme.css";
import "./styles/customer-responsive.css";
import "./styles/customer-account-theme.css";
import "./styles/admin-theme.css";

import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
// import axios from "axios";

if (import.meta.env.PROD) installStaleChunkRecovery();

const localHosts = ["localhost", "127.0.0.1", "::1"];
const apiHost = localHosts.includes(window.location.hostname)
  ? "localhost"
  : window.location.hostname;

// Set base URL
axios.defaults.baseURL =
  import.meta.env.VITE_API_BASE_URL || `${window.location.protocol}//${apiHost}:8000/api`;
axios.defaults.headers.common["Accept"] = "application/json";

const clearStoredAuth = () => {
  clearTelegramSessionBinding();
  safeLocalStorageRemove("token");
  safeLocalStorageRemove("user");
  delete axios.defaults.headers.common["Authorization"];
  window.dispatchEvent(new Event("userChanged"));
};

const syncAuthorizationHeader = (config = {}) => {
  const token = safeLocalStorageGet("token");

  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
    axios.defaults.headers.common["Authorization"] = `Bearer ${token}`;
  } else {
    delete axios.defaults.headers.common["Authorization"];

    if (config.headers?.Authorization) {
      delete config.headers.Authorization;
    }
  }

  return config;
};

syncAuthorizationHeader();

axios.interceptors.request.use(syncAuthorizationHeader);

axios.interceptors.response.use(
  (response) => response,
  (error) => {
    const isUnauthorized = error.response?.status === 401;
    const requestUrl = String(error.config?.url || "");
    const isLoginRequest = requestUrl.endsWith("/login") || requestUrl === "/login";

    if (isUnauthorized && !isLoginRequest && safeLocalStorageGet("token")) {
      clearStoredAuth();

      if (window.location.pathname !== "/login") {
        window.location.assign("/login");
      }
    }

    return Promise.reject(error);
  }
);


// ReactDOM.createRoot(document.getElementById("root")).render(
//   <React.StrictMode>
//     <App />
//   </React.StrictMode>
// );
const telegramStartup = /^\/telegram-app(?:\/|$)/.test(window.location.pathname);
const applicationContent = (
  <ThemeProvider>
    {telegramStartup ? <TelegramStartupErrorBoundary errorCode="BBS-APP"><App /></TelegramStartupErrorBoundary> : <App />}
    <ToastContainer
    position="top-right"
    autoClose={2600}
    newestOnTop={true}
    closeOnClick
    pauseOnHover
    draggable
    hideProgressBar={false}
    toastClassName="app-toast"
    progressClassName="app-toast-progress"
    style={{
        top: "80px",   // 👈 move below navbar
        right: "22px",
        zIndex: 20000  // 👈 higher than navbar
    }}
    />
  </ThemeProvider>
);
const application = telegramStartup ? applicationContent
  : <ApplicationErrorBoundary>{applicationContent}</ApplicationErrorBoundary>;
ReactDOM.createRoot(document.getElementById('root'), telegramStartup ? {
  // The boundary renders a fixed code; do not log caught errors/stack contents.
  onCaughtError: () => {},
} : undefined).render(telegramStartup
  ? <TelegramStartupErrorBoundary><TelegramStartupErrorBoundary errorCode="BBS-PROVIDER">{application}</TelegramStartupErrorBoundary></TelegramStartupErrorBoundary>
  : application);
