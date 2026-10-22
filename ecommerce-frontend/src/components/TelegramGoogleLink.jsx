import { safeTelegramRead, subscribeTelegramEvent } from "../utils/telegramBridge";
import { safeLocalStorageGet } from "../utils/safeStorage";
import { getTelegramSessionInvalidationGeneration, isTelegramSessionChanging } from "../utils/telegramSession";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTelegramLanguage } from "../context/useTelegramLanguage";
import { claimTelegramGoogleConfirmation, clearTelegramGooglePending, readTelegramGooglePending, saveTelegramGooglePending, telegramGoogleApi, telegramGoogleBrowserUrl, TELEGRAM_GOOGLE_DESTINATION_ERROR } from "../utils/telegramGoogleLink";

export default function TelegramGoogleLink({ webApp, verifiedLaunch, onLinked, recoveryLost = false, destination, mode = "entry", onAccountAdded, beforeRequest, isCurrentSession, entryIcon = false, choiceCard = false, onProcessingChange }) {
  const { t, lang } = useTelegramLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const [initial] = useState(() => {
    const stored = readTelegramGooglePending();
    return recoveryLost || (location.state?.telegramGooglePending === true && stored.kind === "none") ? { kind: "lost" } : stored;
  });
  const [phase, setPhase] = useState(initial.kind === "none" ? "idle" : initial.kind);
  const [intent, setIntent] = useState(initial.intent || null);
  const [account, setAccount] = useState(null);
  const [browserUrl, setBrowserUrl] = useState(() => telegramGoogleBrowserUrl(initial.intent));
  const [error, setError] = useState("");
  const busy = useRef(null);
  const mounted = useRef(false);
  const generation = useRef(0);
  const lastActivationCheck = useRef(0);
  const bootstrapped = useRef(false);
  const current = useRef(null);
  const [sessionContext] = useState(() => ({
    token: safeLocalStorageGet("token"), invalidation: getTelegramSessionInvalidationGeneration(),
  }));
  const finished = useRef(false);

  const cancel = () => {
    generation.current++; busy.current = null;
    clearTelegramGooglePending(intent?.challenge_id);
    setIntent(null); setAccount(null); setBrowserUrl(null); setError(""); setPhase("idle");
    if (location.state?.telegramGooglePending) navigate(location.pathname, { replace: true, state: { ...location.state, telegramGooglePending: false } });
  };
  const openBrowser = url => {
    try {
      if (typeof webApp?.openLink === "function") webApp.openLink(url);
      else {
        const popup = window.open(url, "_blank", "noopener,noreferrer");
        // A null handle can also result from noopener; keep a manual open action available.
        if (popup) popup.opener = null;
      }
    } catch { setError("telegramGoogleOpenFailed"); }
  };
  const expire = () => {
    clearTelegramGooglePending(intent?.challenge_id);
    setIntent(null); setAccount(null); setBrowserUrl(null); setError(""); setPhase("expired");
  };
  const perform = async action => {
    if (busy.current || finished.current) return;
    const launch = safeTelegramRead(() => window.Telegram?.WebApp?.initData);
    if (!launch || launch !== verifiedLaunch) { setPhase("reopen"); return; }
    const sessionMatches = () => !isTelegramSessionChanging() && safeLocalStorageGet("token") === sessionContext.token
      && getTelegramSessionInvalidationGeneration() === sessionContext.invalidation
      && (mode !== "add-account" || isCurrentSession?.());
    if (!sessionMatches()) { setPhase("lost"); return; }
    let activeIntent = intent;
    if (action !== "start") {
      const stored = readTelegramGooglePending();
      if (!stored.intent || stored.intent.challenge_id !== intent?.challenge_id) { setPhase("lost"); return; }
      activeIntent = stored.intent;
      // Status may reconcile a committed confirm even after local expiry.
      // Only a still-live google_completed response can initiate confirmation.
    } else {
      clearTelegramGooglePending(); setIntent(null); setAccount(null); setBrowserUrl(null);
    }
    const revision = ++generation.current;
    const valid = () => mounted.current && generation.current === revision
      && safeTelegramRead(() => window.Telegram?.WebApp?.initData) === launch && sessionMatches();
    const finish = verifiedAccount => {
      if (finished.current) return;
      finished.current = true;
      clearTelegramGooglePending(activeIntent.challenge_id);
      setPhase("confirming");
      if (mode === "add-account") onAccountAdded();
      else onLinked({ account: verifiedAccount, challengeId: activeIntent.challenge_id });
    };
    busy.current = action; setError("");
    if (action === "status") lastActivationCheck.current = Date.now();
    setPhase(action === "start" ? "starting" : "checking");
    let reconcile = false;
    let confirming = false;
    try {
      if (mode === "add-account" && (!await beforeRequest?.() || !valid())) return;
      const api = telegramGoogleApi();
      const payload = action === "start" ? { init_data: launch, locale: ({ EN: "en", KH: "km", CN: "zh" })[lang] || "en" } : {
        init_data: launch, challenge_id: activeIntent.challenge_id, challenge_secret: activeIntent.challenge_secret,
      };
      const response = await api.post(`/telegram-mini-app/google-link/${action}`, payload);
      if (!valid()) return;
      if (action !== "start" && readTelegramGooglePending().intent?.challenge_id !== activeIntent.challenge_id) { setPhase("lost"); return; }
      if (action === "start") {
        if (response.status !== 201) throw new Error("Invalid start response");
        const saved = saveTelegramGooglePending(response.data);
        setIntent(saved.intent); setBrowserUrl(saved.url); setPhase("pending");
        openBrowser(saved.url);
        // Non-secret presentation hint lets reloads report lost challenge context.
        if (location.state?.telegramGooglePending !== true) navigate(location.pathname, {
          replace: true, state: { ...location.state, telegramGooglePending: true, telegramGoogleProductId: destination?.productId },
        });
      } else {
        const data = response.data;
        if (data?.status === "consumed") {
          // A consumed status is not a fresh successful confirmation. Do not
          // initiate a new login from a replay or an uncertain previous result.
          clearTelegramGooglePending(activeIntent.challenge_id);
          setPhase("lost");
        } else if (data?.status === "expired") expire();
        else if (["failed", "conflict"].includes(data?.status)) { clearTelegramGooglePending(activeIntent.challenge_id); setPhase("conflict"); }
        else if (data?.status === "google_completed" && typeof data.account?.name === "string" && typeof data.account?.email === "string" && data.account.email) {
          if (activeIntent.expires_at <= Date.now()) { expire(); return; }
          setAccount({ name: data.account.name, email: data.account.email });
          if (!claimTelegramGoogleConfirmation(activeIntent.challenge_id)) {
            setError("telegramGoogleNetwork"); setPhase("uncertain"); return;
          }
          confirming = true;
          setPhase("confirming");
          // The same endpoint revalidates fresh signed launch, credential-bound
          // intent, eligibility and conflicts under its transactional lock.
          if (mode === "add-account" && (!await beforeRequest?.() || !valid())) return;
          if (!valid() || readTelegramGooglePending().intent?.challenge_id !== activeIntent.challenge_id) return;
          if (activeIntent.expires_at <= Date.now()) { expire(); return; }
          const confirmed = await api.post("/telegram-mini-app/google-link/confirm", payload);
          if (!valid()) return;
          if (readTelegramGooglePending().intent?.challenge_id !== activeIntent.challenge_id) { setPhase("lost"); return; }
          if (confirmed.data?.linked !== true) throw new Error("Uncertain confirmation");
          finish({ name: data.account.name, email: data.account.email });
        } else if (data?.status === "pending") {
          if (activeIntent.expires_at <= Date.now()) { expire(); return; }
          setPhase("pending");
        } else throw new Error("Invalid status response");
      }
    } catch (failure) {
      if (!valid()) return;
      const code = failure.response?.data?.code;
      if (failure.code === TELEGRAM_GOOGLE_DESTINATION_ERROR) {
        setError(TELEGRAM_GOOGLE_DESTINATION_ERROR); setPhase("start_error");
      } else if (failure.response?.status === 401 || code === "telegramGoogleLaunchInvalid") { setPhase("reopen"); }
      else if (code === "telegramGoogleExpired" || failure.response?.status === 410) expire();
      else if (code === "telegramGoogleConsumed") { setPhase("uncertain"); reconcile = true; }
      else if (["telegramGoogleConflict", "telegramGoogleFailed"].includes(code)) { clearTelegramGooglePending(activeIntent?.challenge_id); setPhase("conflict"); }
      else if (["telegramGoogleInvalidIntent", "telegramGoogleInvalidRequest", "telegramGoogleRestart"].includes(code) || [403, 422].includes(failure.response?.status)) {
        clearTelegramGooglePending(activeIntent?.challenge_id); setPhase("lost");
      } else {
        setError(failure.response?.status === 429 ? "telegramGoogleLimited" : "telegramGoogleNetwork");
        setPhase(action === "start" ? "start_error" : confirming ? "uncertain" : "status_error");
        reconcile = confirming;
      }
    } finally {
      if (mounted.current && generation.current === revision) {
        busy.current = null;
        if (safeTelegramRead(() => window.Telegram?.WebApp?.initData) !== launch) setPhase("reopen");
        else if (!sessionMatches()) setPhase("lost");
        if (reconcile) {
          // Defer until state reflects the uncertain result. Retry only the read-only status.
          queueMicrotask(() => { if (mounted.current && generation.current === revision) current.current.check(); });
        }
      }
    }
  };
  current.current = {
    check: () => perform("status"),
    activate: () => {
      if (!intent || ["idle", "expired", "lost", "conflict", "reopen", "start_error"].includes(phase)) return;
      if (Date.now() - lastActivationCheck.current < 3000) return;
      lastActivationCheck.current = Date.now();
      perform("status");
    },
    expire: () => {
      if (!["confirming", "uncertain", "status_error", "checking"].includes(phase) && intent?.expires_at <= Date.now()) expire();
    },
  };
  useEffect(() => {
    mounted.current = true;
    const activated = () => current.current.activate();
    const stopActivation = subscribeTelegramEvent(webApp, "activated", activated);
    if (!bootstrapped.current) {
      bootstrapped.current = true;
      if (initial.kind === "pending") current.current.check();
      else if (["expired", "lost"].includes(initial.kind)) clearTelegramGooglePending();
    }
    return () => { mounted.current = false; stopActivation(); };
  }, [webApp, initial]);
  useEffect(() => {
    if (!intent) return;
    const timer = setTimeout(() => current.current.expire(), Math.max(0, intent.expires_at - Date.now()));
    return () => clearTimeout(timer);
  }, [intent]);

  const processing = ["checking", "confirming"].includes(phase);
  useEffect(() => {
    onProcessingChange?.(processing);
    return () => onProcessingChange?.(false);
  }, [processing, onProcessingChange]);
  const waiting = ["pending", "status_error", "uncertain"].includes(phase);
  const displayError = error || (waiting && intent && !browserUrl ? TELEGRAM_GOOGLE_DESTINATION_ERROR : "");
  return <section className="telegram-mini-app__google-link" aria-busy={["starting", "checking", "confirming"].includes(phase)}>
    {["idle", "starting", "start_error"].includes(phase) ? <button type="button" className={`telegram-mini-app__login-button${entryIcon ? " telegram-mini-app__guest-google" : ""}${choiceCard ? " telegram-add-hub__choice telegram-add-hub__google" : ""}`} aria-label={choiceCard ? (phase === "starting" ? t.telegramGoogleStarting : phase === "start_error" ? t.retry : t.googleContinue) : undefined} disabled={phase === "starting"} onClick={() => perform("start")}>
      {(entryIcon || choiceCard) && phase !== "start_error" && <i className="bi bi-google" aria-hidden="true" />}
      {choiceCard ? <span className="telegram-add-hub__choice-text"><strong>{phase === "starting" ? t.telegramGoogleStarting : phase === "start_error" ? t.retry : t.googleContinue}</strong>{phase !== "start_error" && <span>{t.telegramAddGoogleHelp}</span>}</span>
        : <span>{phase === "starting" ? t.telegramGoogleStarting : phase === "start_error" ? t.retry : t.googleContinue}</span>}
      {choiceCard && <i className="bi bi-chevron-right" aria-hidden="true" />}
    </button> : <>
      {waiting && <><p role="status">{t.telegramGoogleWaiting}</p><p>{t.telegramGoogleBrowserInstructions}</p>
        {browserUrl && <button type="button" className="telegram-mini-app__browse-link" onClick={() => openBrowser(browserUrl)}>{t.telegramGoogleOpenBrowser}</button>}
        <button type="button" className="telegram-mini-app__login-button" disabled={phase === "checking"} onClick={() => perform("status")}>{phase === "status_error" || phase === "uncertain" ? t.retry : t.telegramGoogleCheckStatus}</button></>}
      {processing && <p role="status"><i className="bi bi-arrow-repeat" aria-hidden="true" /> {t.telegramGoogleFinishing}</p>}
      {phase === "reopen" && <p role="alert">{account ? t.telegramGoogleReopenCompleted : t.telegramGoogleReopen}</p>}
      {["expired", "lost"].includes(phase) && <><p role="alert">{phase === "expired" ? t.telegramGoogleExpired : t.telegramGoogleLost}</p>
        <button type="button" className="telegram-mini-app__login-button" onClick={() => perform("start")}>{t.telegramGoogleTryAgain}</button></>}
      {phase === "conflict" && <p role="alert">{t.telegramGoogleConflict}</p>}
      {!processing && <button type="button" className="telegram-mini-app__browse-link" onClick={cancel}>{["conflict", "reopen"].includes(phase) ? t.back : t.cancel}</button>}
    </>}
    {displayError && <p role="alert">{t[displayError]}</p>}
  </section>;
}
