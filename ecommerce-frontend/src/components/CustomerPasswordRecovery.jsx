import ProfileActionModal from "./ProfileActionModal";
import { maskRecoveryEmail } from "../utils/maskRecoveryEmail";
import { useEffect, useRef, useState } from "react";
import axios from "axios";

export default function CustomerPasswordRecovery({ t, email, onClose, returnFocus, portalContainer }) {
  const r = t.accountRecovery, p = t.customerPassword;
  const [stage, setStage] = useState("start");
  const [code, setCode] = useState("");
  const [proof, setProof] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [visible, setVisible] = useState(false);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const flight = useRef(false), alive = useRef(false), container = useRef(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { container.current?.querySelector("input, button")?.focus(); }, [stage]);
  useEffect(() => { if (!wait) return; const timer = setTimeout(() => setWait((n) => Math.max(0, n - 1)), 1000); return () => clearTimeout(timer); }, [wait]);
  const run = async (action) => {
    if (flight.current) return;
    setError("");
    if (action === "reset" && (password.length < 8 || password !== confirmation)) { setError(password.length < 8 ? p.tooShort : p.mismatch); return; }
    flight.current = true; setBusy(true);
    const session = localStorage.getItem("token");
    try {
      const { data } = action === "reset"
        ? await axios.put("/me/password-recovery", { proof, password, password_confirmation: confirmation })
        : await axios.post(`/me/password-recovery/${action}`, action === "verify" ? { code } : {});
      if (!alive.current || localStorage.getItem("token") !== session) return;
      if (action === "send") { setCode(""); setProof(""); setWait(data.cooldown || 60); setStage("code"); }
      if (action === "verify") { setCode(""); setProof(data.proof); setStage("password"); }
      if (action === "reset") { setProof(""); setPassword(""); setConfirmation(""); setVisible(false); setStage("success"); }
    } catch (failure) {
      if (!alive.current || localStorage.getItem("token") !== session) return;
      const data = failure.response?.data || {};
      const safe = ["invalid", "expired", "limited", "unverified", "failed"];
      setError(data.code === "cooldown" ? r.cooldown.replace("{seconds}", data.seconds_left) : failure.response?.status === 429 ? r.limited : safe.includes(data.code) ? r[data.code] : r.failed);
      if (data.seconds_left) setWait(data.seconds_left);
      if (data.code === "expired") { setCode(""); setProof(""); setPassword(""); setConfirmation(""); setStage("start"); }
    } finally { flight.current = false; if (alive.current) setBusy(false); }
  };
  return <ProfileActionModal title={r.action} closeLabel={t.close} busy={busy} portalContainer={portalContainer} returnFocus={returnFocus} onClose={() => { if (!flight.current) onClose(); }}><div ref={container} className="customer-password-editor" onKeyDown={(e) => { if (e.key === "Escape" && !flight.current) { e.preventDefault(); onClose(); } }}>
    <h3>{r.action}</h3>
    {(stage === "start" || stage === "code") && <div className="account-recovery-destination">
      <p>{stage === "start" ? r.destinationHint : r.sent}</p>
      <strong><i className="bi bi-envelope" aria-hidden="true" /> <span>{maskRecoveryEmail(email) || t.notAvailable}</span></strong>
    </div>}
    {stage === "start" && <button type="button" disabled={busy || wait > 0} onClick={() => run("send")}>{r.send}</button>}
    {stage === "code" && <form onSubmit={(e) => { e.preventDefault(); run("verify"); }}>
      <label htmlFor="account-recovery-code">{t.verificationCode}</label>
      <input id="account-recovery-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required maxLength={6} value={code} disabled={busy} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
      <div className="customer-password-actions"><button type="submit" disabled={busy || code.length !== 6}>{r.verify}</button><button type="button" disabled={busy || wait > 0} onClick={() => run("send")}>{r.resend}</button></div>
    </form>}
    {stage === "password" && <form onSubmit={(e) => { e.preventDefault(); run("reset"); }}>
      <label htmlFor="account-recovery-password">{p.new}</label><input id="account-recovery-password" autoComplete="new-password" type={visible ? "text" : "password"} required maxLength={4096} value={password} disabled={busy} onChange={(e) => setPassword(e.target.value)} />
      <label htmlFor="account-recovery-confirm">{p.confirm}</label><input id="account-recovery-confirm" autoComplete="new-password" type={visible ? "text" : "password"} required maxLength={4096} value={confirmation} disabled={busy} onChange={(e) => setConfirmation(e.target.value)} />
      <div className="customer-password-actions"><button type="button" disabled={busy} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? p.hide : p.show}</button><button type="submit" className="account-primary" disabled={busy}>{t.resetPasswordText.resetPassword || p.update}</button></div>
    </form>}
    {wait > 0 && stage !== "success" && <p>{r.cooldown.replace("{seconds}", wait)}</p>}
    {error && <p role="alert" className="account-error">{error}</p>}
    <p role="status">{busy ? p.working : stage === "success" ? r.success : ""}</p>
    <button type="button" disabled={busy} onClick={onClose}>{stage === "success" ? t.close : p.cancel}</button>
  </div></ProfileActionModal>;
}
