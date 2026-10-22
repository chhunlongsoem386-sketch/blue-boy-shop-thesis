import { useEffect, useState } from "react";
import axios from "axios";
import { Link, useNavigate } from "react-router-dom";
import langData from "../lang";
import { playSuccess } from "../utils/sounds";
import { toast } from "react-toastify";
import { getPendingRegistration, setPendingRegistration, clearPendingRegistration } from "../utils/pendingRegistration";

export default function VerifyEmail({ lang }) {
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

  return (
    <div className="container py-5 customer-auth-page">
      <div className="row justify-content-center">
        <div className="col-md-5">
          <div className="card shadow-sm border-0"><div className="card-body p-4">
            <h2 className="text-center mb-3">{t.verificationTitle}</h2>
            {!pending ? <>
              <p>{t.verificationSessionMissing}</p>
              <Link to="/register" className="btn btn-primary w-100">{t.createAccountTitle}</Link>
            </> : <>
              {!complete && <p className="text-muted text-center" style={{ overflowWrap: "anywhere" }}>{t.verificationInstructions} <strong>{pending.email}</strong></p>}
              {notice && <div role={error ? "alert" : "status"} className={`alert ${error ? "alert-danger" : "alert-info"}`}>{t[notice]}</div>}
              {!complete && <>
                <form onSubmit={(event) => { event.preventDefault(); submit(changingEmail ? "change-email" : "verify"); }}>
                  {changingEmail ? <div className="mb-3">
                    <label htmlFor="verification-email" className="form-label">{t.emailAddress}</label>
                    <input id="verification-email" className="form-control" type="email" autoComplete="email" maxLength={255} required value={email} disabled={busy} onChange={(event) => setEmail(event.target.value)} autoFocus />
                  </div> : <div className="mb-3">
                    <label htmlFor="verification-code" className="form-label">{t.verificationCode}</label>
                    <input id="verification-code" className="form-control text-center fs-3" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} disabled={busy} onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, ""))} autoFocus />
                  </div>}
                  <button className="btn btn-primary w-100" disabled={busy || (changingEmail && remaining > 0)}>
                    {busy ? t.verificationWorking : changingEmail ? t.verificationSendNew : t.verificationVerify}
                  </button>
                </form>
                <div className="d-flex flex-wrap justify-content-center gap-2 mt-3">
                  <button type="button" className="btn btn-outline-primary btn-sm" disabled={busy || remaining > 0} onClick={() => submit("resend")}>{t.verificationResend}{remaining > 0 ? ` (${remaining})` : ""}</button>
                  <button type="button" className="btn btn-link btn-sm" disabled={busy} onClick={() => setChangingEmail(!changingEmail)}>{changingEmail ? t.verificationBack : t.verificationChangeEmail}</button>
                </div>
                <p className="small text-muted mt-3">{t.verificationExpiryHint}</p>
                <Link to="/register" onClick={clearPendingRegistration}>{t.verificationRestart}</Link>
              </>}
              {complete && <Link to="/login" className="btn btn-primary w-100">{t.loginTitle}</Link>}
            </>}
          </div></div>
        </div>
      </div>
    </div>
  );
}
