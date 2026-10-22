import { useEffect, useRef, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import TelegramRegistrationLayout from "../components/TelegramRegistrationLayout";
import { useTelegramLanguage } from "../context/useTelegramLanguage";
import { clearPendingRegistration, getPendingRegistration, setPendingRegistration } from "../utils/pendingRegistration";
import { connectExistingHint, registrationApi, registrationError, validRegistrationChallenge, validRegistrationEmail } from "../utils/telegramRegistration";

export default function TelegramVerifyEmail({ addAccount = false }) {
  const { t } = useTelegramLanguage();
  const addContext = useOutletContext();
  const root = addAccount ? "/telegram-app/accounts/add" : "/telegram-app";
  const [pending, setPending] = useState(getPendingRegistration);
  const [code, setCode] = useState("");
  const [email, setEmail] = useState(pending?.email || "");
  const [changingEmail, setChangingEmail] = useState(false);
  const [notice, setNotice] = useState(pending?.deliveryFailed ? "verificationDeliveryFailed" : "");
  const [error, setError] = useState(Boolean(pending?.deliveryFailed));
  const [complete, setComplete] = useState(false);
  const [working, setWorking] = useState(false);
  const [now, setNow] = useState(Date.now());
  const busy = useRef(false);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (!pending || complete) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [pending, complete]);
  const remaining = Math.max(0, Math.ceil(((pending?.resendAt || 0) - now) / 1000));

  const submit = async action => {
    if (busy.current || !pending || complete) return;
    if (getPendingRegistration() !== pending) { setPending(null); return; }
    if (action !== "verify" && remaining > 0) return;
    const nextEmail = action === "change-email" ? email.trim() : pending.email;
    if ((action === "verify" && !/^[0-9]{6}$/.test(code)) || (action === "change-email" && !validRegistrationEmail(nextEmail))) {
      setNotice(action === "verify" ? "verificationInvalidCode" : "verificationEmailInvalid"); setError(true); return;
    }
    busy.current = true; setWorking(true); setNotice(""); setError(false);
    const current = () => mounted.current && getPendingRegistration() === pending && (!addAccount || addContext?.isCurrent());
    const replace = data => {
      setPending(setPendingRegistration(data, nextEmail));
      setCode(""); setChangingEmail(false); setNow(Date.now());
    };
    try {
      if (addAccount && (!await addContext?.verifyCurrent() || !current())) return;
      const { status, data } = await registrationApi().post(`/register/${action}`, {
        challenge_token: pending.token,
        ...(action === "verify" ? { code } : {}),
        ...(action === "change-email" ? { email: nextEmail } : {}),
      });
      if (!current()) return;
      if (action === "verify") {
        if (status !== 201 || data?.code !== "verificationSuccess") throw new Error("Invalid verification response");
        if (addAccount) addContext.verifiedEmail.current = pending.email;
        clearPendingRegistration(); setCode(""); setComplete(true);
      } else {
        if (status !== 202 || !validRegistrationChallenge(data)) throw new Error("Invalid challenge response");
        replace(data); setNotice("verificationSent");
      }
    } catch (failure) {
      if (!current()) return;
      const data = failure.response?.data;
      if (action !== "verify" && failure.response?.status === 503 && data?.code === "verificationDeliveryFailed" && validRegistrationChallenge(data)) replace(data);
      else if (Number.isFinite(data?.retry_after) && data.retry_after > 0) {
        setPending(setPendingRegistration({ challenge_token: pending.token, retry_after: data.retry_after }, pending.email));
        setNow(Date.now());
      }
      setNotice(registrationError(failure)); setError(true);
    } finally {
      busy.current = false;
      if (mounted.current) setWorking(false);
    }
  };
  return <TelegramRegistrationLayout success={complete} verifyEmail={!complete && Boolean(pending)} title={complete ? t.telegramRegistrationCreated : pending ? t.telegramVerificationHeading : t.verificationTitle}>
    {complete ? <>
      <p>{addAccount ? t.telegramAddCreated : t.telegramRegistrationConnectPrompt}</p>
      <Link className="telegram-mini-app__browse-link telegram-mini-app__success-primary" to={addAccount ? `${root}/existing` : root} state={addAccount ? undefined : { ...connectExistingHint, telegramAccountCreated: true }}><i className="bi bi-person-check" aria-hidden="true" /><span>{t.telegramConnectAccountAction}</span></Link>
    </> : !pending ? <>
      <p role="alert">{t.telegramRegistrationSessionExpired}</p>
      <Link className="telegram-mini-app__browse-link" to={`${root}/register`}>{t.verificationRestart}</Link>
    </> : <>
      <p className="telegram-registration__destination" id="telegram-verification-destination">{t.telegramVerificationDestination}{" "}<strong>{pending.email}</strong></p>
      {notice && <p className={error ? "telegram-mini-app__connect-error" : "telegram-registration__notice"} role={error ? "alert" : "status"}>{notice === "verificationEmailTaken" ? t.telegramRegistrationEmailTaken : t[notice]}</p>}
      {notice === "verificationEmailTaken" && <Link to={addAccount ? `${root}/existing` : root} state={addAccount ? undefined : connectExistingHint}>{t.telegramConnectExistingAccount}</Link>}
      <form className="telegram-mini-app__link-form" aria-label={t.verificationTitle} aria-describedby="telegram-verification-destination" aria-busy={working} onSubmit={event => { event.preventDefault(); submit(changingEmail ? "change-email" : "verify"); }}>
        {changingEmail ? <div className="telegram-mini-app__connect-field">
          <label htmlFor="telegram-verification-email">{t.email}</label>
          <div className="telegram-mini-app__connect-input"><i className="bi bi-envelope" aria-hidden="true" />
            <input id="telegram-verification-email" type="email" autoComplete="email" maxLength={255} required value={email} disabled={working} onChange={event => setEmail(event.target.value)} />
          </div>
        </div> : <div className="telegram-mini-app__connect-field">
          <label htmlFor="telegram-verification-code">{t.verificationCode}</label>
          <div className="telegram-mini-app__connect-input"><i className="bi bi-shield-lock" aria-hidden="true" />
            <input id="telegram-verification-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} disabled={working} onChange={event => setCode(event.target.value.replace(/[^0-9]/g, ""))} />
          </div>
        </div>}
        <button className="telegram-mini-app__connect-submit" type="submit" disabled={working || (changingEmail && remaining > 0)}><i className={`bi bi-${changingEmail ? "envelope" : "check-circle"}`} aria-hidden="true" /><span>{working ? t.verificationWorking : changingEmail ? t.verificationSendNew : t.verificationTitle}</span></button>
      </form>
      <p className="telegram-mini-app__connect-trust"><i className="bi bi-clock" aria-hidden="true" /><span>{t.verificationExpiryHint}</span></p>
      <div className="telegram-registration__actions telegram-registration__verify-actions">
        <p>{t.telegramVerificationNoCode}</p>
        <button type="button" aria-describedby={remaining > 0 ? "telegram-verification-cooldown" : undefined} disabled={working || remaining > 0} onClick={() => submit("resend")}><i className="bi bi-arrow-clockwise" aria-hidden="true" /><span>{t.verificationResend}</span></button>
        {remaining > 0 && <p id="telegram-verification-cooldown">{t.telegramVerificationResendIn.replace("{time}", `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}`)}</p>}
        <button type="button" disabled={working} onClick={() => setChangingEmail(value => !value)}><i className={`bi bi-${changingEmail ? "arrow-left" : "pencil"}`} aria-hidden="true" /><span>{changingEmail ? t.verificationBack : t.verificationChangeEmail}</span></button>
      </div>
      <Link className="telegram-mini-app__browse-link telegram-mini-app__connect-back" to={`${root}/register`} onClick={clearPendingRegistration}><i className="bi bi-arrow-left" aria-hidden="true" />{t.back}</Link>
    </>}
  </TelegramRegistrationLayout>;
}
