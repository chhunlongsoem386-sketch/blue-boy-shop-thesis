import ProfileActionModal from "./ProfileActionModal";
import CustomerPasswordRecovery from "./CustomerPasswordRecovery";
import { useEffect, useRef, useState } from "react";
import axios from "axios";

const empty = () => ({ current_password: "", password: "", password_confirmation: "" });
const errorCodes = ["incorrect", "mismatch", "tooShort", "same", "rateLimited", "failed"];

export default function CustomerPasswordSection({ t, email, compact = false, portalContainer }) {
  const text = t.customerPassword;
  const [recovery, setRecovery] = useState(false);
  const recoveryTrigger = useRef(null);
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(empty);
  const [visible, setVisible] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);
  const mounted = useRef(false);
  const trigger = useRef(null);
  const first = useRef(null);
  const restoreFocus = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (open) first.current?.focus();
    else if (restoreFocus.current) { trigger.current?.focus(); restoreFocus.current = false; }
  }, [open]);
  const close = () => {
    restoreFocus.current = true;
    setValues(empty()); setVisible({}); setOpen(false);
  };
  const submit = async (event) => {
    event.preventDefault();
    if (inFlight.current) return;
    setMessage("");
    if (values.password.length < 8) { setMessage("tooShort"); return; }
    if (values.password !== values.password_confirmation) { setMessage("mismatch"); return; }
    if (values.password === values.current_password) { setMessage("same"); return; }
    inFlight.current = true; setBusy(true);
    const token = localStorage.getItem("token");
    try {
      await axios.put("/me/password", values);
      if (!mounted.current || token !== localStorage.getItem("token")) return;
      close(); setMessage("success");
    } catch (error) {
      if (!mounted.current || token !== localStorage.getItem("token")) return;
      const code = error.response?.data?.code;
      setMessage(error.response?.status === 429 ? "rateLimited" : errorCodes.includes(code) ? code : "failed");
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const SecurityGroup = compact ? "details" : "div";
  return <section className={compact ? "profile-dashboard-security" : "my-profile-card my-profile-information"} aria-label={compact ? text.security : undefined} aria-labelledby={compact ? undefined : "account-security-title"}>
    <SecurityGroup className="profile-security-options">
    {compact && <summary className="profile-dashboard-row"><i className="bi bi-shield-lock" aria-hidden="true" /><span><strong>{text.security}</strong><small>{t.profileDashboard.securityHint}</small></span><i className="bi bi-chevron-right" aria-hidden="true" /></summary>}
    {!compact && <h2 id="account-security-title" className="account-section-heading"><i className="bi bi-shield-lock" aria-hidden="true" />{text.security}</h2>}
    <button ref={trigger} type="button" aria-expanded={open} aria-controls="customer-password-editor" onClick={() => { setMessage(""); setOpen(true); }}><i className="bi bi-lock account-action-icon" aria-hidden="true" />{text.change}</button>
    {<button ref={recoveryTrigger} type="button" onClick={() => { setMessage(""); setRecovery(true); }}><i className="bi bi-key account-action-icon" aria-hidden="true" />{t.accountRecovery.action}</button>}
    </SecurityGroup>
    {recovery && <CustomerPasswordRecovery t={t} email={email} portalContainer={portalContainer} returnFocus={() => recoveryTrigger.current} onClose={() => { setRecovery(false); requestAnimationFrame(() => recoveryTrigger.current?.focus()); }} />}
    {open && <ProfileActionModal title={text.change} closeLabel={t.close} busy={busy} portalContainer={portalContainer} returnFocus={() => trigger.current} onClose={() => { if (!inFlight.current) { setMessage(""); close(); } }}><form id="customer-password-editor" className="customer-password-editor" onSubmit={submit} aria-busy={busy} onKeyDown={(event) => { if (event.key === "Escape" && !inFlight.current) { event.preventDefault(); setMessage(""); close(); } }}>
      <p className="account-help">{text.hint}</p>
      {[["current_password", "current"], ["password", "new"], ["password_confirmation", "confirm"]].map(([field, label], index) => <div key={field}>
        <label htmlFor={`account-${field}`}>{text[label]}</label>
        <div className="customer-password-input">
          <input ref={index === 0 ? first : undefined} id={`account-${field}`} type={visible[field] ? "text" : "password"} autoComplete={index === 0 ? "current-password" : "new-password"} required maxLength={4096} disabled={busy} value={values[field]} onChange={(e) => setValues({ ...values, [field]: e.target.value })} />
          <button type="button" disabled={busy} aria-label={`${visible[field] ? text.hide : text.show}: ${text[label]}`} aria-pressed={Boolean(visible[field])} onClick={() => setVisible({ ...visible, [field]: !visible[field] })}><i className={`bi ${visible[field] ? "bi-eye-slash" : "bi-eye"}`} aria-hidden="true" /></button>
        </div>
      </div>)}
      <div className="customer-password-actions"><button type="button" disabled={busy} onClick={() => { setMessage(""); close(); }}>{text.cancel}</button><button type="submit" className="account-primary" disabled={busy}>{busy ? text.working : text.update}</button></div>
    </form>
    {message && <p role="alert" className="account-error">{text[message]}</p>}
    </ProfileActionModal>}
    {!open && message && <p role={message === "success" ? "status" : "alert"} className={message === "success" ? "account-status" : "account-error"}>{text[message]}</p>}
  </section>;
}
