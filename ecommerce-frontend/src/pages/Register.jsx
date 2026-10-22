import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import langData from "../lang";
import { setPendingRegistration } from "../utils/pendingRegistration";
import { playError } from "../utils/sounds";
import "./register.css";
import AuthShell from "../components/AuthShell";
import GoogleSignInButton from "../components/GoogleSignInButton";

function Register({ lang, setLang }) {
  const t = langData[lang] || langData.EN;
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    password_confirmation: "",
  });

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [visible, setVisible] = useState({ password: false, password_confirmation: false });
  const fields = [
    { name: "name", label: t.name, placeholder: t.enterYourName, type: "text", autoComplete: "name", errorKey: "registerNameInvalid" },
    { name: "email", label: t.emailAddress, placeholder: t.enterYourEmail, type: "email", autoComplete: "email", errorKey: "registerEmailInvalid" },
    { name: "password", label: t.password, placeholder: t.enterPassword, type: "password", autoComplete: "new-password", errorKey: "registerPasswordInvalid" },
    { name: "password_confirmation", label: t.confirmPassword, placeholder: t.confirmPasswordPlaceholder, type: "password", autoComplete: "new-password", errorKey: "registerConfirmationInvalid" },
  ];

  useEffect(() => {
    if (error) {
      playError();
      toast.error(error);
    }
  }, [error]);

  const handleChange = (e) => {
    setFieldErrors((previous) => ({ ...previous, [e.target.name]: undefined }));
    setForm({
      ...form,
      [e.target.name]: e.target.value,
    });
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setFieldErrors({});
    setError("");
    setLoading(true);

    try {
      const { data } = await axios.post("/register", form);
      setPendingRegistration(data, form.email);
      setForm({ name: "", email: "", password: "", password_confirmation: "" });
      navigate("/verify-email", { replace: true });
    } catch (err) {
      const data = err.response?.data || {};
      if (data.challenge_token) {
        setPendingRegistration(data, form.email);
        setForm({ name: "", email: "", password: "", password_confirmation: "" });
        navigate("/verify-email", { replace: true });
      } else {
        const errors = {};
        if (data.code === "verificationEmailTaken") errors.email = "verificationEmailTaken";
        if (data.code === "verificationRegistrationInvalid") {
          if (!form.name.trim() || form.name.length > 255) errors.name = "registerNameInvalid";
          if (form.password.length < 6) errors.password = "registerPasswordInvalid";
          if (form.password_confirmation !== form.password) errors.password_confirmation = "registerConfirmationInvalid";
        }
        for (const field of fields) {
          if (data.errors?.[field.name]) errors[field.name] = field.errorKey;
        }
        setFieldErrors(errors);
        const knownCodes = ["verificationEmailTaken", "verificationRegistrationInvalid", "verificationRateLimited", "verificationRequestFailed"];
        setError(knownCodes.includes(data.code) ? t[data.code] : t.verificationRegistrationInvalid);
      }
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  return (
    <AuthShell t={t} lang={lang} setLang={setLang} title={t.registerWelcome.heading} subtitle={t.registerWelcome.subtitle} titleId="register-title" className="bbs-register-page" cardClassName="bbs-register-card">
        <GoogleSignInButton t={t} disabled={loading} />

        {error && <div className="bbs-register-alert" role="alert">{error}</div>}

        <form className="bbs-register-form" onSubmit={handleRegister} aria-busy={loading}>
          {fields.map((field) => {
            const isPassword = field.type === "password";
            const id = `register-${field.name}`;
            const fieldError = fieldErrors[field.name];
            return (
              <div className="bbs-register-field" key={field.name}>
                <label htmlFor={id}>{field.label}</label>
                <div className={`bbs-register-input${fieldError ? " bbs-register-input--invalid" : ""}`}>
                  <input
                    id={id}
                    type={isPassword && visible[field.name] ? "text" : field.type}
                    name={field.name}
                    value={form[field.name]}
                    onChange={handleChange}
                    onInvalid={() => setFieldErrors((previous) => ({ ...previous, [field.name]: field.errorKey }))}
                    placeholder={field.placeholder}
                    autoComplete={field.autoComplete}
                    autoCapitalize={field.name === "email" ? "none" : undefined}
                    spellCheck={field.name === "email" || isPassword ? false : undefined}
                    aria-invalid={Boolean(fieldError)}
                    aria-describedby={fieldError ? `${id}-error` : undefined}
                    disabled={loading}
                    required
                  />
                  {isPassword && <button
                    className="bbs-register-visibility"
                    type="button"
                    aria-label={`${visible[field.name] ? t.registerHidePassword : t.registerShowPassword}: ${field.label}`}
                    title={visible[field.name] ? t.registerHidePassword : t.registerShowPassword}
                    aria-controls={id}
                    aria-pressed={visible[field.name]}
                    disabled={loading}
                    onClick={() => setVisible((previous) => ({ ...previous, [field.name]: !previous[field.name] }))}
                  >
                    <i className={`bi ${visible[field.name] ? "bi-eye-slash" : "bi-eye"}`} aria-hidden="true" />
                  </button>}
                </div>
                {fieldError && <p className="bbs-register-field-error" id={`${id}-error`}>{t[fieldError]}</p>}
              </div>
            );
          })}
          <button type="submit" className="bbs-register-submit" disabled={loading}>
            {loading && <span className="spinner-border spinner-border-sm" aria-hidden="true" />}
            <span>{loading ? t.creating : t.createAccountTitle}</span>
          </button>
        </form>

        <p className="bbs-register-login">
          <span>{t.alreadyHaveAccount}</span>
          <Link to="/login">{t.loginTitle}</Link>
        </p>
    </AuthShell>
  );
}

export default Register;
