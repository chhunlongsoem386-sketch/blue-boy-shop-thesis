import { useEffect, useState } from "react";
import axios from "axios";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import langData from "../lang";
import AuthShell from "../components/AuthShell";
import { formatResetCooldown, resetOtpMessage } from "../utils/resetOtpMessages";
import "../styles/auth-recovery.css";


export default function ForgotPassword({ lang, setLang }) {
  const translations = langData[lang] || langData.EN;
  const t = translations.forgotPasswordText;
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [sendSuccess, setSendSuccess] = useState(false);

  const navigate = useNavigate();

  useEffect(() => {
    let timer;

    if (cooldown > 0) {
      timer = setInterval(() => {
        setCooldown((prev) => {
          const next = prev - 1;
          return next > 0 ? next : 0;
        });
      }, 1000);
    }

    return () => clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (message) toast.success(message);
  }, [message]);

  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  const formatCooldown = (value) => formatResetCooldown(translations, value);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage("");
    setError("");
    setLoading(true);

    try {
      const res = await axios.post("/forgot-password", {
        email,
      });

      setMessage(resetOtpMessage(translations, res.data, "send"));
      setCooldown(Number(res.data.seconds_left || res.data.cooldown || 0));
      setSendSuccess(true);

      setTimeout(() => {
        navigate("/reset-password", { state: { email } });
      }, 1500);
    } catch (err) {
      setSendSuccess(false);

      setError(resetOtpMessage(translations, err.response?.data, "send", err.response?.status || 0));

      if (err.response?.data?.seconds_left) {
        setCooldown(Number(err.response.data.seconds_left));
      }
    } finally {
      setLoading(false);
    }
  };

  if (sendSuccess && message) {
    return (
      <AuthShell t={translations} lang={lang} setLang={setLang} title={t.codeSent} subtitle={message} titleId="forgot-password-success-title" className="auth-recovery-page">
        <div className="auth-recovery-success">
          <div className="auth-recovery-success-icon"><i className="bi bi-check-lg" aria-hidden="true" /></div>
          <p>{t.redirecting}</p>
          <button className="login-submit" onClick={() => navigate("/reset-password", { state: { email } })}>
            <span>{t.goReset}</span><i className="bi bi-arrow-right" aria-hidden="true" />
          </button>
          <button type="button" className="auth-recovery-link-button" onClick={() => setSendSuccess(false)}>{t.sendAgainLater}</button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell t={translations} lang={lang} setLang={setLang} title={t.title} subtitle={t.subtitle} titleId="forgot-password-title" className="auth-recovery-page">
      <form onSubmit={handleSubmit} className="login-form auth-recovery-form">
        <div className="login-field">
          <label htmlFor="forgot-password-email">{t.emailAddress}</label>
          <div className="login-input-wrap">
            <i className="bi bi-envelope" aria-hidden="true" />
            <input id="forgot-password-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t.enterEmail} autoComplete="email" required />
          </div>
          <small className="auth-recovery-helper">{t.helper}</small>
        </div>

        {cooldown > 0 && <small className="auth-recovery-cooldown">{t.tryAgain.replace("{time}", formatCooldown(cooldown))}</small>}

        <button type="submit" className="login-submit" disabled={loading || cooldown > 0}>
          <span>{loading ? t.sending : cooldown > 0 ? t.sendAgain.replace("{time}", formatCooldown(cooldown)) : t.sendCode}</span>
          {!loading && cooldown <= 0 && <i className="bi bi-arrow-right" aria-hidden="true" />}
        </button>

        <Link to="/login" className="auth-recovery-back"><i className="bi bi-arrow-left" aria-hidden="true" />{t.backLogin}</Link>
      </form>
    </AuthShell>
  );
}
