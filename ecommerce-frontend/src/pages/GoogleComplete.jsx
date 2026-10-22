import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import langData from "../lang";
import AuthShell from "../components/AuthShell";
import { clearGoogleAttempt, getGoogleAttempt, finishGoogleLogin } from "../utils/googleAuth";
import { playSuccess } from "../utils/sounds";
import "../components/google-auth.css";

const safeErrors = new Set(["googleRestart", "googleUnavailable", "googleFailed", "googleEmailRequired", "googleCustomerOnly", "googleLinkLimited", "googleLinkPasswordInvalid", "googleLinkConflict", "googleBusy"]);

export default function GoogleComplete({ lang, setLang }) {
  const t = langData[lang] || langData.EN;
  const navigate = useNavigate();
  const [attempt] = useState(getGoogleAttempt);
  const [fragment] = useState(() => new URLSearchParams(window.location.hash.slice(1)));
  const handoff = fragment.get("handoff");
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(true);
  const started = useRef(false);
  const linking = useRef(false);
  const translations = useRef(t);
  translations.current = t;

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
          navigate(destination, { replace: true });
        }
      } catch (err) {
        setError(safeErrors.has(err.response?.data?.code) ? err.response.data.code : "googleFailed");
      } finally { setBusy(false); }
    }
    complete();
  }, [attempt, fragment, handoff, navigate]);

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
      navigate(destination, { replace: true });
    } catch (err) {
      setError(safeErrors.has(err.response?.data?.code) ? err.response.data.code : "googleFailed");
    } finally {
      setPassword("");
      linking.current = false;
      setBusy(false);
    }
  }
  const customerOnly = error === "googleCustomerOnly";
  const title = email ? t.googleLinkTitle : t.googleAuthTitle;
  const subtitle = email ? t.googleLinkDescription : t.googleCustomerHint;

  return (
    <AuthShell t={t} lang={lang} setLang={setLang} title={title} subtitle={subtitle} titleId="google-complete-title" className="google-complete-page">
      <section className="bbs-google-complete" aria-busy={busy}>
        {busy && <div className="google-complete-status" role="status"><span className="spinner-border spinner-border-sm" aria-hidden="true" /><span>{t.googleWorking}</span></div>}

        {error && (
          <div className={`google-complete-message${customerOnly ? " google-complete-message--customer-only" : ""}`} role="alert">
            <div className="google-complete-warning"><i className="bi bi-exclamation-triangle-fill" aria-hidden="true" /></div>
            {customerOnly ? (
              <div><strong>{t.googleCustomerRole}</strong><p>{t.googleCustomerPassword}</p></div>
            ) : <p>{t[error]}</p>}
          </div>
        )}

        {email && (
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

        {!busy && (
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
