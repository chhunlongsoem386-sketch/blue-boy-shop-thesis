import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import langData from "../lang";
import AuthShell from "../components/AuthShell";
import { clearGoogleAttempt, getGoogleAttempt, finishGoogleLogin } from "../utils/googleAuth";
import { replaceWithDocumentNavigation } from "../utils/googleCompletionNavigation";
import { playSuccess } from "../utils/sounds";
import "../components/google-auth.css";

const safeErrors = new Set(["googleRestart", "googleUnavailable", "googleFailed", "googleEmailRequired", "googleCustomerOnly", "googleLinkLimited", "googleLinkPasswordInvalid", "googleLinkConflict", "googleBusy"]);
export const GOOGLE_COMPLETION_REDIRECT_DELAY_MS = 800;

function GoogleBrandIcon() {
  return <svg aria-hidden="true" width="36" height="36" viewBox="0 0 48 48">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6C44.4 38.02 46.98 31.86 46.98 24.55z" />
    <path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.87 23.87 0 0 0 0 24c0 3.87.93 7.52 2.56 10.78z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.15 1.45-4.92 2.3-8.18 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>;
}

export default function GoogleComplete({ lang, setLang }) {
  const t = langData[lang] || langData.EN;
  const [attempt] = useState(getGoogleAttempt);
  const [fragment] = useState(() => new URLSearchParams(window.location.hash.slice(1)));
  const handoff = fragment.get("handoff");
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(true);
  const [success, setSuccess] = useState(false);
  const started = useRef(false);
  const linking = useRef(false);
  const navigationTimer = useRef(null);
  const navigationScheduled = useRef(false);
  const translations = useRef(t);
  translations.current = t;

  useEffect(() => () => {
    if (navigationTimer.current !== null) window.clearTimeout(navigationTimer.current);
  }, []);

  const showSuccessAndNavigate = useCallback((destination) => {
    if (navigationScheduled.current) return;
    navigationScheduled.current = true;
    setSuccess(true);
    navigationTimer.current = window.setTimeout(() => {
      navigationTimer.current = null;
      replaceWithDocumentNavigation(destination);
    }, GOOGLE_COMPLETION_REDIRECT_DELAY_MS);
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    window.history.replaceState(null, "", window.location.pathname);
    const fail = fragment.get("error");
    async function complete() {
      if (!attempt || !handoff || fail) {
        setError(safeErrors.has(fail) ? fail : "googleRestart");
        setBusy(false);
        return;
      }
      try {
        const { data } = await axios.post("/auth/google/complete", { handoff, verifier: attempt.verifier });
        if (data.status === "link_required") setEmail(data.email);
        else {
          const destination = await finishGoogleLogin(data, attempt.redirectTo);
          playSuccess();
          toast.success(translations.current.loginSuccessRedirecting);
          showSuccessAndNavigate(destination);
        }
      } catch (err) {
        setError(safeErrors.has(err.response?.data?.code) ? err.response.data.code : "googleFailed");
      } finally { setBusy(false); }
    }
    complete();
  }, [attempt, fragment, handoff, showSuccessAndNavigate]);

  async function link(event) {
    event.preventDefault();
    if (linking.current) return;
    linking.current = true;
    setBusy(true);
    setError("");
    try {
      const { data } = await axios.post("/auth/google/complete", { handoff, verifier: attempt.verifier, link: true, password });
      const destination = await finishGoogleLogin(data, attempt.redirectTo);
      playSuccess();
      toast.success(t.loginSuccessRedirecting);
      showSuccessAndNavigate(destination);
    } catch (err) {
      setError(safeErrors.has(err.response?.data?.code) ? err.response.data.code : "googleFailed");
    } finally {
      setPassword("");
      linking.current = false;
      setBusy(false);
    }
  }
  const customerOnly = error === "googleCustomerOnly";
  const title = success ? t.googleCompleteSuccessTitle
    : error && !email ? t.googleCompleteErrorTitle
      : busy ? t.googleCompleteProcessingTitle
        : email ? t.googleLinkTitle : t.googleAuthTitle;
  const subtitle = success ? t.googleCompleteSuccessMessage
    : busy ? t.googleCompleteProcessingMessage
      : email ? t.googleLinkDescription : t.googleCustomerHint;

  return (
    <AuthShell t={t} lang={lang} setLang={setLang} title={title} subtitle={subtitle} titleId="google-complete-title" className="google-complete-page" cardClassName={success ? "google-complete-card--success" : ""}>
      <section className="bbs-google-complete" aria-busy={busy}>
        {success ? (
          <div className="google-complete-success" role="status">
            <span className="google-complete-success-icon" aria-hidden="true"><i className="bi bi-check-lg" /></span>
            <p>{t.googleCompleteRedirectMessage}</p>
          </div>
        ) : busy && <div className="google-complete-status" role="status"><GoogleBrandIcon /><span className="spinner-border spinner-border-sm" aria-hidden="true" /></div>}

        {!success && error && (
          <div className={`google-complete-message${customerOnly ? " google-complete-message--customer-only" : ""}`} role="alert">
            <div className="google-complete-warning"><i className="bi bi-exclamation-triangle-fill" aria-hidden="true" /></div>
            {customerOnly ? (
              <div><strong>{t.googleCustomerRole}</strong><p>{t.googleCustomerPassword}</p></div>
            ) : <p>{t[error]}</p>}
          </div>
        )}

        {!success && email && (
          <form onSubmit={link} className="login-form">
            <p className="google-complete-email"><strong>{email}</strong></p>
            <div className="login-field">
              <label htmlFor="google-link-password">{t.password}</label>
              <div className="login-input-wrap">
                <i className="bi bi-lock" aria-hidden="true" />
                <input id="google-link-password" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} disabled={busy} required />
              </div>
            </div>
            <button className="login-submit" type="submit" disabled={busy}>{t.googleLinkConfirm}</button>
          </form>
        )}

        {!busy && !success && (
          <div className="google-complete-actions">
            <Link to="/login" className="login-submit google-complete-primary" onClick={clearGoogleAttempt}>
              <i className="bi bi-arrow-left" aria-hidden="true" />
              <span>{customerOnly ? t.googleBackSignIn : t.loginTitle}</span>
            </Link>
            {!customerOnly && <Link to="/register" onClick={clearGoogleAttempt}>{t.createAccountTitle}</Link>}
            {email && <Link to="/forgot-password" onClick={clearGoogleAttempt}>{t.forgotPasswordQuestion}</Link>}
          </div>
        )}
      </section>
    </AuthShell>
  );
}
