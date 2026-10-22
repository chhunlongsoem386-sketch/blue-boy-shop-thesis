import { Component, useEffect, useLayoutEffect } from "react";
import { markTelegramStartup, telegramEntryRuntimeCode, telegramEntryInternalCode } from "../utils/telegramStartup";

const layerCodes = [
  "BBS-PROVIDER", "BBS-APP", "BBS-ACTIVATION", "BBS-LANGUAGE", "BBS-ENTRY",
  "BBS-ENTRY-RUNTIME", "BBS-ENTRY-SHELL", "BBS-ENTRY-STATE", "BBS-ENTRY-LANGUI",
  "BBS-ENTRY-GOOGLE", "BBS-ENTRY-LINK", "BBS-ENTRY-LOGIN", "BBS-ENTRY-INTERNAL",
];

function StartupStages({ children }) {
  useLayoutEffect(() => { markTelegramStartup("REACT_MOUNTED"); }, []);
  // Parent effect runs after descendant mount effects, including Telegram setup.
  // READY describes UI startup, not authentication or an API result.
  useEffect(() => { markTelegramStartup("READY"); }, []);
  return children;
}

export default class TelegramStartupErrorBoundary extends Component {
  state = { code: null };

  static getDerivedStateFromError() {
    const reported = window.__BBS_STARTUP_DIAGNOSTICS__?.reactFailure();
    return { code: reported === "BBS-TELEGRAM" ? reported : "BBS-RENDER", runtimeCode: telegramEntryRuntimeCode(), entryCode: telegramEntryInternalCode() };
  }

  componentDidCatch() {
    // Intentionally do not retain, log or transmit the error or component stack.
  }

  render() {
    const layerCode = layerCodes.includes(this.props.errorCode) ? this.props.errorCode : null;
    // Nested boundaries add no DOM or startup effects on the successful path.
    if (!this.state.code) return layerCode ? this.props.children : <StartupStages>{this.props.children}</StartupStages>;
    const code = layerCode === "BBS-ENTRY-RUNTIME" ? this.state.runtimeCode
      : layerCode === "BBS-ENTRY-INTERNAL" ? this.state.entryCode : layerCode || this.state.code;
    const textStyle = { color: "#0f172a", font: "inherit", margin: "0 0 16px", display: "block", visibility: "visible", opacity: 1 };
    return <main role="alert" style={{ display: "block", visibility: "visible", opacity: 1, boxSizing: "border-box", minHeight: "100vh", padding: "48px 20px", margin: 0, background: "#f8fafc", color: "#0f172a", textAlign: "center", font: "16px/1.6 system-ui,sans-serif" }}>
      <h1 style={textStyle}>Blue Boy Shop</h1>
      <p style={textStyle}>Unable to load the Mini App.</p>
      <p style={textStyle}>Error code: {code}</p>
      <p style={textStyle}>Please close and reopen the Mini App.</p>
    </main>;
  }
}
