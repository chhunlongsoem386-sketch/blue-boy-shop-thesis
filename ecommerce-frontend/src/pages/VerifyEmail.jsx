import { useEffect, useState } from "react";
import axios from "axios";
import { Link, useNavigate } from "react-router-dom";
import langData from "../lang";
import { playSuccess } from "../utils/sounds";
import { toast } from "react-toastify";
import { getPendingRegistration, setPendingRegistration, clearPendingRegistration } from "../utils/pendingRegistration";
import AuthShell from "../components/AuthShell";
import "../styles/auth-recovery.css";

export default function VerifyEmail({ lang, setLang }) {
  const t = langData[lang] || langData.EN;
  const navigate = useNavigate();
  const [pending, setPending] = useState(getPendingRegistration);
  const [code, setCode] = useState("");
  const [email, setEmail] = useState(pending?.email || "");
  const [changingEmail, setChangingEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(pending?.deliveryFailed ? "verificationDeliveryFailed" : "verificationSent");
  const [error, setError] = useState(Boolean(pending?.deliveryFailed));
  const [complete, setComplete] = useState(false);
  const [now, setNow] = useState(Date.now());
  const remaining = Math.max(0, Math.ceil(((pending?.resendAt || 0) - now) / 1000));

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!complete) return;
    const timer = setTimeout(() => navigate("/login", { replace: true }), 1500);
    return () => clearTimeout(timer);
  }, [complete, navigate]);

  async function submit(action) {
    if (busy || !pending) return;
    setBusy(true);
    setNotice("");
    setError(false);
    const nextEmail = action === "change-email" ? email : pending.email;
    try {
      const { data } = await axios.post(`/register/${action}`, {
        challenge_token: pending.token,
        ...(action === "verify" ? { code } : {}),
        ...(action === "change-email" ? { email: nextEmail } : {}),
      });
      if (action === "verify") {
        clearPendingRegistration();
        playSuccess();
        toast.success(t.verificationSuccess);
        setComplete(true);
        setNotice("verificationSuccess");
      } else {
        setPending(setPendingRegistration(data, nextEmail));
        setNow(Date.now());
        setChangingEmail(false);
        setCode("");
        setNotice("verificationSent");
      }
    } catch (err) {
      const data = err.response?.data || {};
      if (data.challenge_token) {
        setPending(setPendingRegistration(data, nextEmail));
        setChangingEmail(false);
        setCode("");
      } else if (data.retry_after) {
        setPending(setPendingRegistration({ challenge_token: pending.token, retry_after: data.retry_after }, pending.email));
      }
      setNow(Date.now());
      setError(true);
      setNotice(t[data.code] ? data.code : "verificationRequestFailed");
    } finally {
      setBusy(false);
    }
  }

  return <AuthShell
    t={t}
    lang={lang}
    setLang={setLang}
    title={t.verificationTitle}
    subtitle={pending && !complete ? t.verificationInstructions : ""}
    titleId="verification-title"
    className="auth-recovery-page auth-verification-page"
  >
    <div className="auth-verification-content">
      {!pending ? <>
        <p className="auth-recovery-feedback is-error" role="alert">{t.verificationSessionMissing}</p>
        <Link to="/register" className="login-submit auth-recovery-submit-link">{t.createAccountTitle}</Link>
      </> : <>
        {!complete && <p className="auth-verification-email">{pending.email}</p>}
        {notice && <div role={error ? "alert" : "status"} aria-live={error ? "assertive" : "polite"} className={`auth-recovery-feedback ${error ? "is-error" : "is-info"}`}>
          {!error && <i className="bi bi-envelope-check" aria-hidden="true" />}{t[notice]}
        </div>}
        {!complete && <>
          <form className="auth-recovery-form auth-verification-form" aria-busy={busy} onSubmit={(event) => { event.preventDefault(); submit(changingEmail ? "change-email" : "verify"); }}>
            {changingEmail ? <div className="login-field">
              <label htmlFor="verification-email">{t.emailAddress}</label>
              <div className="login-input-wrap">
                <i className="bi bi-envelope" aria-hidden="true" />
                <input id="verification-email" type="email" autoComplete="email" maxLength={255} required value={email} disabled={busy} onChange={(event) => setEmail(event.target.value)} autoFocus />
              </div>
            </div> : <div className="login-field auth-verification-code-field">
              <label htmlFor="verification-code">{t.verificationCode}</label>
              <input id="verification-code" className="auth-verification-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} disabled={busy} onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, ""))} autoFocus />
            </div>}
            <button type="submit" className="login-submit auth-verification-submit" disabled={busy || (changingEmail && remaining > 0)}>
              {busy ? t.verificationWorking : changingEmail ? t.verificationSendNew : t.verificationVerify}
            </button>
          </form>
          <div className="auth-recovery-actions auth-verification-actions">
            <button type="button" className="auth-recovery-secondary" disabled={busy || remaining > 0} onClick={() => submit("resend")}>
              {t.verificationResend}{remaining > 0 ? ` (${remaining})` : ""}
            </button>
            <button type="button" className="auth-recovery-link-button" disabled={busy} onClick={() => setChangingEmail(!changingEmail)}>
              {changingEmail ? t.verificationBack : t.verificationChangeEmail}
            </button>
          </div>
          <p className="auth-recovery-helper auth-verification-expiry">{t.verificationExpiryHint}</p>
          <Link to="/register" className="auth-recovery-back auth-verification-restart" onClick={clearPendingRegistration}>
            <i className="bi bi-arrow-counterclockwise" aria-hidden="true" />{t.verificationRestart}
          </Link>
        </>}
        {complete && <Link to="/login" className="login-submit auth-recovery-submit-link">{t.loginTitle}</Link>}
      </>}
    </div>
  </AuthShell>;
}
