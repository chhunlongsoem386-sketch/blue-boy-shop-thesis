import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useOutletContext } from "react-router-dom";
import TelegramRegistrationLayout from "../components/TelegramRegistrationLayout";
import { useTelegramLanguage } from "../context/useTelegramLanguage";
import { setPendingRegistration } from "../utils/pendingRegistration";
import { connectExistingHint, registrationApi, registrationError, validRegistrationChallenge, validRegistrationEmail } from "../utils/telegramRegistration";

export default function TelegramRegister({ addAccount = false }) {
  const { t } = useTelegramLanguage();
  const navigate = useNavigate();
  const addContext = useOutletContext();
  const root = addAccount ? "/telegram-app/accounts/add" : "/telegram-app";
  const current = () => mounted.current && (!addAccount || addContext?.isCurrent());
  const [form, setForm] = useState({ name: "", email: "", password: "", password_confirmation: "" });
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(false);
  const email = form.email.trim();
  const [localPart, domain] = email.split("@");
  const suggestedDomain = validRegistrationEmail(email)
    ? ({ "gmail.co": "gmail.com", "gmial.com": "gmail.com", "hotmial.com": "hotmail.com" })[domain.toLowerCase()]
    : undefined;
  const updateField = (name, value) => {
    setForm(current => ({ ...current, [name]: value }));
    setFieldErrors(current => ({ ...current, [name]: undefined }));
  };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const submit = async event => {
    event.preventDefault();
    if (busy.current) return;
    const payload = { ...form, name: form.name.trim(), email: form.email.trim() };
    const invalid = {};
    if (!payload.name || payload.name.length > 255) invalid.name = "registerNameInvalid";
    if (!validRegistrationEmail(payload.email)) invalid.email = "registerEmailInvalid";
    if (payload.password.length < 6) invalid.password = "registerPasswordInvalid";
    if (!payload.password_confirmation || payload.password !== payload.password_confirmation) invalid.password_confirmation = "registerConfirmationInvalid";
    setFieldErrors(invalid); setError("");
    if (Object.keys(invalid).length) return;
    busy.current = true;
    setPending(true); setError("");
    const proceed = data => {
      setPendingRegistration(data, payload.email);
      setForm({ name: "", email: "", password: "", password_confirmation: "" });
      navigate(`${root}/register/verify`, { replace: true });
    };
    try {
      if (addAccount && (!await addContext?.verifyCurrent() || !current())) return;
      const response = await registrationApi().post("/register", payload);
      if (!current()) return;
      if (response.status !== 202 || !validRegistrationChallenge(response.data)) throw new Error("Invalid registration response");
      proceed(response.data);
    } catch (failure) {
      if (!current()) return;
      const data = failure.response?.data;
      if (failure.response?.status === 503 && data?.code === "verificationDeliveryFailed" && validRegistrationChallenge(data)) proceed(data);
      else setError(registrationError(failure));
    } finally {
      busy.current = false;
      if (mounted.current) setPending(false);
    }
  };
  return <TelegramRegistrationLayout createAccount title={t.telegramCreateAccountHeading}>
    <form className="telegram-mini-app__link-form" noValidate onSubmit={submit} aria-label={t.createAccountTitle} aria-describedby="telegram-register-help" aria-busy={pending}>
      {[["name", t.name, "text", "name", "person"], ["email", t.email, "email", "email", "envelope"],
        ["password", t.password, "password", "new-password", "lock"], ["password_confirmation", t.confirmPassword, "password", "new-password", "shield-lock"]].map(([name, label, type, autoComplete, icon]) =>
        <div className="telegram-mini-app__connect-field" key={name}><label htmlFor={`telegram-register-${name}`}>{label}</label>
          <div className="telegram-mini-app__connect-input">
            <i className={`bi bi-${icon}`} aria-hidden="true" />
          <input id={`telegram-register-${name}`} name={name} type={type} autoComplete={autoComplete} required
            autoCapitalize={name === "email" ? "none" : undefined} spellCheck={name === "email" ? false : undefined}
            aria-invalid={Boolean(fieldErrors[name])}
            aria-describedby={fieldErrors[name] ? `telegram-register-${name}-error` : name === "email" && suggestedDomain ? "telegram-register-email-suggestion" : undefined}
            maxLength={type === "password" ? undefined : 255} minLength={type === "password" ? 6 : undefined}
            value={form[name]} disabled={pending} onChange={event => updateField(name, event.target.value)} />
          </div>
          {fieldErrors[name] && <p className="telegram-mini-app__connect-error" id={`telegram-register-${name}-error`} role="alert">{t[fieldErrors[name]]}</p>}
          {name === "email" && suggestedDomain && <div className="telegram-registration__email-suggestion" id="telegram-register-email-suggestion">
            <p>{t.telegramEmailTypoSuggestion.replace("{domain}", suggestedDomain)}</p>
            <button type="button" disabled={pending} onClick={() => updateField("email", `${localPart}@${suggestedDomain}`)}>
              {t.telegramEmailUseDomain.replace("{domain}", suggestedDomain)}
            </button>
          </div>}
        </div>)}
      {error && <p className="telegram-mini-app__connect-error" role="alert">{error === "verificationEmailTaken" ? t.telegramRegistrationEmailTaken : t[error]}</p>}
      <button className="telegram-mini-app__connect-submit" type="submit" disabled={pending}><i className="bi bi-person-plus" aria-hidden="true" /><span>{pending ? t.telegramCreatingAccount : t.createAccountTitle}</span></button>
      <p className="telegram-mini-app__connect-trust"><i className="bi bi-shield-check" aria-hidden="true" /><span>{t.telegramCreateAccountTrust}</span></p>
    </form>
    {error === "verificationEmailTaken" && <Link className="telegram-mini-app__browse-link" to={addAccount ? `${root}/existing` : root} state={addAccount ? undefined : connectExistingHint}>{t.telegramConnectExistingAccount}</Link>}
    <Link className="telegram-mini-app__browse-link telegram-mini-app__connect-back" to={root}><i className="bi bi-arrow-left" aria-hidden="true" />{t.back}</Link>
  </TelegramRegistrationLayout>;
}
