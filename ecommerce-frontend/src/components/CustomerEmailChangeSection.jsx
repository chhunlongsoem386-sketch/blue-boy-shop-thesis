import ProfileActionModal from "./ProfileActionModal";
import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { maskRecoveryEmail } from "../utils/maskRecoveryEmail";
import { readStoredUser, storeUpdatedUser } from "../utils/profilePhoto";

const safeCodes = ["incorrectPassword", "sameEmail", "taken", "limited", "cooldown", "expired", "invalidCode", "invalidInput", "deliveryFailed"];

export default function CustomerEmailChangeSection({ user, t, compact = false, portalContainer, onUserUpdated }) {
  const e = t.emailChange, p = t.customerPassword, r = t.accountRecovery;
  const [stage, setStage] = useState("closed");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [code, setCode] = useState("");
  const [visible, setVisible] = useState(false);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const flight = useRef(false), alive = useRef(false), trigger = useRef(null), editor = useRef(null), restore = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (stage !== "closed") editor.current?.querySelector("input")?.focus();
    else if (restore.current) { trigger.current?.focus(); restore.current = false; }
  }, [stage]);
  useEffect(() => { if (!wait) return; const timer = setTimeout(() => setWait((n) => Math.max(0, n - 1)), 1000); return () => clearTimeout(timer); }, [wait]);
  const close = () => {
    setPassword(""); setEmail(""); setToken(""); setCode(""); setVisible(false); setWait(0);
    restore.current = true; setStage("closed");
  };
  const submit = async (action) => {
    if (flight.current) return;
    flight.current = true; setBusy(true); setMessage("");
    const session = localStorage.getItem("token");
    const validSession = () => alive.current && localStorage.getItem("token") === session && readStoredUser()?.id === user.id;
    try {
      const payload = action === "start" ? { current_password: password, new_email: email.trim() } : action === "resend" ? { challenge_token: token } : { challenge_token: token, code };
      const { data } = await axios.post(`/me/email-change/${action}`, payload);
      if (!validSession()) return;
      setPassword(""); setVisible(false);
      if (action === "verify") { onUserUpdated?.(data.user); storeUpdatedUser(data.user); close(); setMessage("success"); }
      else { setToken(data.challenge_token); setCode(""); setWait(data.retry_after); setStage("code"); }
    } catch (failure) {
      if (!validSession()) return;
      const data = failure.response?.data || {};
      setPassword("");
      setMessage(safeCodes.includes(data.code) ? data.code : "failed");
      if (data.retry_after) setWait(data.retry_after);
      if (data.challenge_token) { setToken(data.challenge_token); setStage("code"); setCode(""); }
    } finally { flight.current = false; if (alive.current) setBusy(false); }
  };
  return <section className={compact ? "profile-dashboard-email" : "my-profile-card my-profile-information"} aria-label={compact ? t.myProfileText.email : undefined} aria-labelledby={compact ? undefined : "email-change-title"}>
    {!compact && <h2 id="email-change-title" className="account-section-heading"><i className="bi bi-envelope" aria-hidden="true" />{e.title}</h2>}
    <button ref={trigger} className={compact ? "profile-dashboard-row" : undefined} type="button" aria-expanded={stage !== "closed"} aria-controls="email-change-editor" onClick={() => { setMessage(""); setStage("start"); }}>{compact ? <><i className="bi bi-envelope" aria-hidden="true" /><span><strong>{t.myProfileText.email}</strong><small className="profile-email-line"><span>{user.email}</span>{user.email_verified_at && <i className="bi bi-check-circle-fill profile-email-verified" role="img" aria-label={t.myProfileText.verifiedEmail} title={t.myProfileText.verifiedEmail} />}</small>{!user.email_verified_at && <small>{t.myProfileText.unverified}</small>}</span><i className="bi bi-chevron-right" aria-hidden="true" /></> : e.title}</button>
    {stage !== "closed" && <ProfileActionModal title={e.title} closeLabel={t.close} busy={busy} portalContainer={portalContainer} returnFocus={() => trigger.current} onClose={() => { if (!flight.current) { close(); setMessage(""); } }}><div ref={editor} id="email-change-editor" className="customer-password-editor" onKeyDown={(event) => { if (event.key === "Escape" && !flight.current) { event.preventDefault(); close(); setMessage(""); } }}>
      <div className="account-recovery-destination"><p>{stage === "start" ? e.currentEmail : e.sent}</p><strong><span>{maskRecoveryEmail(stage === "start" ? user.email : email.trim().toLowerCase())}</span></strong></div>
      <form aria-busy={busy} onSubmit={(event) => { event.preventDefault(); submit(stage === "start" ? "start" : "verify"); }}>
        {stage === "start" ? <>
          <p className="account-help">{p.hint}</p>
          <label htmlFor="email-change-password">{p.current}</label>
          <div className="customer-password-input"><input id="email-change-password" type={visible ? "text" : "password"} autoComplete="current-password" required maxLength={4096} disabled={busy} value={password} onChange={(event) => setPassword(event.target.value)} /><button type="button" disabled={busy} aria-label={visible ? p.hide : p.show} aria-pressed={visible} onClick={() => setVisible(!visible)}><i className={`bi ${visible ? "bi-eye-slash" : "bi-eye"}`} aria-hidden="true" /></button></div>
          <label htmlFor="email-change-new">{e.newEmail}</label><input id="email-change-new" type="email" autoComplete="off" required maxLength={255} disabled={busy} value={email} onChange={(event) => setEmail(event.target.value)} />
        </> : <><label htmlFor="email-change-code">{t.verificationCode}</label><input id="email-change-code" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" maxLength={6} disabled={busy} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} /></>}
        <div className="customer-password-actions">
          <button type="submit" className="account-primary" disabled={busy || (stage === "start" && wait > 0)}>{busy ? p.working : stage === "start" ? r.send : e.verify}</button>
          {stage === "code" && <button type="button" disabled={busy || wait > 0} onClick={() => submit("resend")}>{r.resend}</button>}
          <button type="button" disabled={busy} onClick={() => { close(); setMessage(""); }}>{p.cancel}</button>
        </div>
      </form>
      {wait > 0 && <p>{r.cooldown.replace("{seconds}", wait)}</p>}
    </div>
    {message && <p role="alert" className="account-error">{e[message]}</p>}
    </ProfileActionModal>}
    {stage === "closed" && message && <p role={message === "success" ? "status" : "alert"} className={message === "success" ? "account-status" : "account-error"}>{e[message]}</p>}
  </section>;
}
