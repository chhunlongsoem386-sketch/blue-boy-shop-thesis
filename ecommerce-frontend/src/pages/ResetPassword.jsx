import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import langData from "../lang";
import AuthShell from "../components/AuthShell";
import { formatResetCooldown, resetOtpMessage } from "../utils/resetOtpMessages";
import "../styles/auth-recovery.css";


export default function ResetPassword({ lang, setLang }) {
  const translations = langData[lang] || langData.EN;
  const t = translations.resetPasswordText;
  const location = useLocation();
  const navigate = useNavigate();
  const inputRefs = useRef([]);

  const [email, setEmail] = useState(location.state?.email || "");
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showPasswordConfirmation, setShowPasswordConfirmation] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [focusedOtpIndex, setFocusedOtpIndex] = useState(0);
  const [resetSuccess, setResetSuccess] = useState(false);

  useEffect(() => {
    if (location.state?.email) {
      setEmail(location.state.email);
    }
  }, [location.state]);

  useEffect(() => {
    if (message) toast.success(message);
  }, [message]);

  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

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

  const formatCooldown = (value) => formatResetCooldown(translations, value);

  const code = otp.join("");

  const handleOtpChange = (index, value) => {
    if (!/^\d?$/.test(value)) return;

    const updatedOtp = [...otp];
    updatedOtp[index] = value;
    setOtp(updatedOtp);

    if (value && index < 5) {
      inputRefs.current[index + 1]?.focus();
      setFocusedOtpIndex(index + 1);
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === "Backspace") {
      if (otp[index]) {
        const updatedOtp = [...otp];
        updatedOtp[index] = "";
        setOtp(updatedOtp);
        return;
      }

      if (index > 0) {
        inputRefs.current[index - 1]?.focus();
        setFocusedOtpIndex(index - 1);
      }
    }
  };

  const handleOtpPaste = (e) => {
    const pasted = e.clipboardData.getData("text").trim();

    if (!/^\d+$/.test(pasted)) return;

    const digits = pasted.slice(0, 6).split("");
    const updatedOtp = ["", "", "", "", "", ""];

    digits.forEach((digit, index) => {
      updatedOtp[index] = digit;
    });

    setOtp(updatedOtp);

    const nextIndex = Math.min(digits.length, 5);
    inputRefs.current[nextIndex]?.focus();
    setFocusedOtpIndex(nextIndex);
  };

  const handleResendCode = async () => {
    setMessage("");
    setError("");
    setResendLoading(true);

    try {
      const res = await axios.post("/forgot-password", { email });

      setMessage(resetOtpMessage(translations, res.data, "resend"));
      setCooldown(Number(res.data.seconds_left || res.data.cooldown || 0));
      setOtp(["", "", "", "", "", ""]);
      inputRefs.current[0]?.focus();
      setFocusedOtpIndex(0);
    } catch (err) {
      setError(resetOtpMessage(translations, err.response?.data, "resend", err.response?.status || 0));

      if (err.response?.data?.seconds_left) {
        setCooldown(Number(err.response.data.seconds_left));
      }
    } finally {
      setResendLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage("");
    setError("");

    if (code.length !== 6) {
      setError(t.fullCode);
      return;
    }

    setLoading(true);

    try {
      const res = await axios.post("/reset-password", {
        email,
        code,
        password,
        password_confirmation: passwordConfirmation,
      });

      setMessage(resetOtpMessage(translations, res.data, "reset"));
      setResetSuccess(true);

      setTimeout(() => {
        navigate("/login");
      }, 2000);
    } catch (err) {
      setError(resetOtpMessage(translations, err.response?.data, "reset", err.response?.status || 0));
    } finally {
      setLoading(false);
    }
  };

  const passwordsDoNotMatch =
    passwordConfirmation && password !== passwordConfirmation;

  const passwordsMatch =
    password &&
    passwordConfirmation &&
    password === passwordConfirmation;

  const getPasswordStrength = (value) => {
    let score = 0;

    if (value.length >= 6) score += 1;
    if (/[A-Z]/.test(value)) score += 1;
    if (/[a-z]/.test(value)) score += 1;
    if (/\d/.test(value)) score += 1;
    if (/[^A-Za-z0-9]/.test(value)) score += 1;

    if (!value) {
      return { text: "", className: "" };
    }

    if (score <= 2) {
      return { text: t.weak, className: "text-danger" };
    }

    if (score <= 4) {
      return { text: t.medium, className: "text-warning" };
    }

    return { text: t.strong, className: "text-success" };
  };

  const passwordStrength = getPasswordStrength(password);

  if (resetSuccess) {
    return (
      <AuthShell t={translations} lang={lang} setLang={setLang} title={t.successTitle} subtitle={t.successMessage} titleId="reset-password-success-title" className="auth-recovery-page">
        <div className="auth-recovery-success">
          <div className="auth-recovery-success-icon"><i className="bi bi-check-lg" aria-hidden="true" /></div>
          <p>{t.redirecting}</p>
          <Link to="/login" className="login-submit auth-recovery-submit-link">{t.goLogin}</Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell t={translations} lang={lang} setLang={setLang} title={t.title} subtitle={t.subtitle} titleId="reset-password-title" className="auth-recovery-page auth-recovery-page--reset">
      <form onSubmit={handleSubmit} className="login-form auth-recovery-form">
        <div className="login-field">
          <label htmlFor="reset-password-email">{t.email}</label>
          <div className="login-input-wrap">
            <i className="bi bi-envelope" aria-hidden="true" />
            <input id="reset-password-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t.enterEmail} autoComplete="email" required />
          </div>
          <small className="auth-recovery-helper">{t.sameEmail}</small>
        </div>

        <div className="login-field">
          <label>{t.resetCode}</label>
          <div className="auth-recovery-otp" onPaste={handleOtpPaste}>
                    {otp.map((digit, index) => {
                      const isFocused = focusedOtpIndex === index;
                      const isFilled = digit !== "";

                      return (
                        <input
                          key={index}
                          ref={(el) => (inputRefs.current[index] = el)}
                          type="text"
                          inputMode="numeric"
                          maxLength="1"
                          value={digit}
                          onFocus={() => setFocusedOtpIndex(index)}
                          onChange={(e) => handleOtpChange(index, e.target.value)}
                          onKeyDown={(e) => handleOtpKeyDown(index, e)}
                          className={`auth-recovery-otp-input${isFocused ? " is-focused" : ""}${isFilled ? " is-filled" : ""}`}
                          aria-label={`${t.resetCode} ${index + 1}`}
                        />
                      );
                    })}
          </div>
          <small className="auth-recovery-helper">{t.codeHelper}</small>
        </div>

        <div className="auth-recovery-actions">
          <Link to="/login" className="auth-recovery-back"><i className="bi bi-arrow-left" aria-hidden="true" />{t.backLogin}</Link>
          <button type="button" className="auth-recovery-secondary" onClick={handleResendCode} disabled={resendLoading || cooldown > 0 || !email}>
                    {resendLoading
                      ? t.sending
                      : cooldown > 0
                      ? t.resendIn.replace("{time}", formatCooldown(cooldown))
                      : t.resendCode}
          </button>
        </div>

        <div className="login-field">
          <label htmlFor="reset-password-new">{t.newPassword}</label>
          <div className="login-input-wrap login-password-wrap">
            <i className="bi bi-lock" aria-hidden="true" />
                    <input
                      id="reset-password-new"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      className="login-visibility-btn"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? t.hide : t.show}
                      title={showPassword ? t.hide : t.show}
                    >
                      <i className={`bi ${showPassword ? "bi-eye-slash" : "bi-eye"}`} aria-hidden="true" />
                    </button>
          </div>
          {passwordStrength.text && <small className={passwordStrength.className}>{passwordStrength.text}</small>}
        </div>

        <div className="login-field">
          <label htmlFor="reset-password-confirmation">{t.confirmNewPassword}</label>
          <div className="login-input-wrap login-password-wrap">
            <i className="bi bi-lock-fill" aria-hidden="true" />
                    <input
                      id="reset-password-confirmation"
                      type={showPasswordConfirmation ? "text" : "password"}
                      value={passwordConfirmation}
                      onChange={(e) => setPasswordConfirmation(e.target.value)}
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      className="login-visibility-btn"
                      onClick={() =>
                        setShowPasswordConfirmation((prev) => !prev)
                      }
                      aria-label={showPasswordConfirmation ? t.hide : t.show}
                      title={showPasswordConfirmation ? t.hide : t.show}
                    >
                      <i className={`bi ${showPasswordConfirmation ? "bi-eye-slash" : "bi-eye"}`} aria-hidden="true" />
                    </button>
          </div>
        </div>

        {passwordsDoNotMatch && <div className="auth-recovery-feedback is-error">{t.noMatch}</div>}

        {passwordsMatch && <div className="auth-recovery-feedback is-success"><i className="bi bi-check-circle-fill" aria-hidden="true" /><span>{t.match}</span></div>}

        <button type="submit" className="login-submit" disabled={loading || passwordsDoNotMatch}>{loading ? t.resetting : t.title}</button>
      </form>
    </AuthShell>
  );
}
