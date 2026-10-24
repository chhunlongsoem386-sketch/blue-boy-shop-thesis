import { Component } from "react";
import langData from "../lang";
import { safeLocalStorageGet } from "../utils/safeStorage.js";

export default class ApplicationErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    // Do not expose production error details or component stacks to customers.
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const lang = safeLocalStorageGet("lang") || "KH";
    const t = langData[lang] || langData.EN;

    return <main className="app-recovery-screen" role="alert">
      <section className="app-recovery-card">
        <h1>{t.appRecoveryTitle}</h1>
        <p>{t.appRecoveryDescription}</p>
        <button type="button" onClick={() => window.location.reload()}>{t.appRecoveryReload}</button>
      </section>
    </main>;
  }
}
