import { connectTelegramAccount, safeLinkErrors } from "../utils/telegramAccountLink";
import { safeLocalStorageGet, safeLocalStorageSet } from "../utils/safeStorage.js";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { installVerifiedTelegramSession, invalidateTelegramSessionIfCurrent, primeTelegramSessionBinding, verifyTelegramSession, getTelegramSessionUser, getTelegramSessionGeneration, getTelegramSessionInvalidationGeneration, isTelegramSessionChanging } from "../utils/telegramSession";
import { useTelegramProductNavigation } from "../context/telegramProductNavigation";
import TelegramLanguageSelector from "../components/TelegramLanguageSelector";
import TelegramGoogleLink from "../components/TelegramGoogleLink";
import { clearTelegramGooglePending, readTelegramGooglePending } from "../utils/telegramGoogleLink";
import { useTelegramLanguage } from "../context/useTelegramLanguage";
import "./telegram-mini-app.css";
import { markTelegramEntryInternal, markTelegramEntryRuntime, observeTelegramSetup } from "../utils/telegramStartup";
import { readyTelegram, safeTelegramRead } from "../utils/telegramBridge";
import { useTelegramTheme as useResolvedTelegramTheme } from "../context/telegramTheme";
import TelegramStartupErrorBoundary from "../components/TelegramStartupErrorBoundary";
import langData from "../lang";
import { telegramDestinationPath } from "../utils/telegramStartParam";

// Presentation only: never use fallback text to identify or authenticate accounts.
const safeText = (value, fallback = "") => typeof value === "string" ? value : fallback;
const entryText = (dictionary, key) => safeText(dictionary?.[key], safeText(langData.EN[key]));
const entryErrorText = (dictionary, error) => error === "rateLimited"
  ? safeText(dictionary?.emailChange?.limited, langData.EN.emailChange.limited) : entryText(dictionary, error);

function TelegramReopenGuidance({ accountCreated = false, googleFlow = false }) {
  const { t } = useTelegramLanguage();
  if (googleFlow || readTelegramGooglePending().kind !== "none") return <p role="note">{entryText(t, "telegramGoogleReopen")}</p>;
  if (accountCreated) return <div role="note"><p>{entryText(t, "telegramRegistrationCreated")}</p><p>{entryText(t, "telegramRegistrationReopenCreated")}</p></div>;
  return <div role="note"><p>{entryText(t, "telegramReopenShop")}</p><p>{entryText(t, "telegramReopenInstructions")}</p></div>;
}

function BrowseProducts() {
  const productNavigation = useTelegramProductNavigation();
  const { t } = useTelegramLanguage();
  return <Link className="telegram-mini-app__browse-link" to="/telegram-app/shop" onClick={() => { productNavigation.consume(); clearTelegramGooglePending(); }}><i className="bi bi-bag telegram-mini-app__connect-browse-icon" aria-hidden="true" /><span>{entryText(t, "browseProductsAction")}</span></Link>;
}

function EntryCard({ telegramTheme, children }) {
  const { t } = useTelegramLanguage();
  return <main className="telegram-mini-app" data-telegram-theme={telegramTheme.connected ? telegramTheme.theme : undefined}>
    <section className="telegram-mini-app__card" aria-labelledby="telegram-mini-app-title">
      <TelegramStartupErrorBoundary errorCode="BBS-ENTRY-LANGUI"><TelegramLanguageSelector /></TelegramStartupErrorBoundary>
      <img className="telegram-mini-app__logo" src="/images/profile.jpg" alt="" width="64" height="64" />
      <h1 id="telegram-mini-app-title">{entryText(t, "blueBoyShop")}</h1>
      <div className="telegram-mini-app__entry-state">{children}</div>
    </section>
  </main>;
}

function TechnicalDetails({ webApp, connected, validation }) {
  const { t } = useTelegramLanguage();
  if (import.meta.env.VITE_TELEGRAM_TECHNICAL_DETAILS !== "true") return null;
  return <details className="telegram-mini-app__diagnostics">
    <summary>{entryText(t, "telegramTechnicalDetails")}</summary>
    <dl><dt>{entryText(t, "telegramConnection")}</dt><dd>{connected ? entryText(t, "telegramConnected") : entryText(t, "telegramBrowserPreview")}</dd>
      {connected && <><dt>{entryText(t, "telegramPlatform")}</dt><dd>{safeTelegramRead(() => webApp.platform, "unknown")}</dd>
        <dt>{entryText(t, "telegramApiVersion")}</dt><dd>{safeTelegramRead(() => webApp.version, "")}</dd></>}
      {validation !== undefined && <><dt>{entryText(t, "telegramValidationTitle")}</dt><dd>{!validation ? entryText(t, "telegramValidating") : validation.valid ? entryText(t, "telegramValidated") : entryText(t, "telegramValidationFailed")}</dd></>}
    </dl>
  </details>;
}

function LinkExistingAccount({ webApp, onLinked, verifiedLaunch, accountCreated }) {
  const { t } = useTelegramLanguage();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    if (pending.current) return;
    if (!verifiedLaunch || currentTelegramLaunch() !== verifiedLaunch) {
      setPassword(""); setError("telegramSessionUnverified"); return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || !password) {
      setError("telegramLinkInvalidInput");
      setPassword("");
      return;
    }
    pending.current = true;
    setSubmitting(true);
    setError("");
    const launch = safeTelegramRead(() => webApp?.initData);
    if (!launch) { pending.current = false; setSubmitting(false); setPassword(""); setError("telegramSessionUnverified"); return; }
    try {
      const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
      const { data } = await connectTelegramAccount(api, launch, email, password);
      if (!mounted.current) return;
      setPassword("");
      if (currentTelegramLaunch() !== launch) { setError("telegramSessionUnverified"); return; }
      if (data.linked !== true) throw new Error("Unexpected response");
      onLinked();
    } catch (failure) {
      if (!mounted.current) return;
      if (currentTelegramLaunch() !== launch) { setError("telegramSessionUnverified"); return; }
      const message = failure.response?.data?.message;
      setError(safeLinkErrors.get(message) || "telegramLinkFailed");
    } finally {
      pending.current = false;
      if (mounted.current) {
        setPassword("");
        setSubmitting(false);
      }
    }
  };

  if (error === "telegramSessionUnverified") return <TelegramReopenGuidance accountCreated={accountCreated} />;
  return (
    <form className="telegram-mini-app__link-form" onSubmit={submit} aria-labelledby="telegram-link-title" aria-describedby="telegram-link-help" aria-busy={submitting}>
      <header className="telegram-mini-app__connect-heading">
        <h2 id="telegram-link-title">{entryText(t, "telegramExistingAccountTitle")}</h2>
        <p id="telegram-link-help">{entryText(t, "telegramExistingAccountHelp")}</p>
      </header>
      <div className="telegram-mini-app__connect-field">
        <label htmlFor="telegram-link-email">{entryText(t, "email")}</label>
        <div className="telegram-mini-app__connect-input">
          <i className="bi bi-envelope" aria-hidden="true" />
          <input id="telegram-link-email" type="email" autoComplete="email" required maxLength={255}
            value={email} onChange={(event) => setEmail(event.target.value)} disabled={submitting} />
        </div>
      </div>
      <div className="telegram-mini-app__connect-field">
        <label htmlFor="telegram-link-password">{entryText(t, "password")}</label>
        <div className="telegram-mini-app__connect-input">
          <i className="bi bi-lock" aria-hidden="true" />
          <input id="telegram-link-password" type="password" autoComplete="current-password" required maxLength={4096}
            value={password} onChange={(event) => setPassword(event.target.value)} disabled={submitting} />
        </div>
      </div>
      {error && <p className="telegram-mini-app__connect-error" role="alert">{entryErrorText(t, error)}</p>}
      <button className="telegram-mini-app__connect-submit" type="submit" disabled={submitting}><i className="bi bi-arrow-right" aria-hidden="true" /><span>{submitting ? entryText(t, "telegramLinking") : entryText(t, "telegramConnectAccountAction")}</span></button>
      <p className="telegram-mini-app__connect-trust"><i className="bi bi-shield-check" aria-hidden="true" /><span>{entryText(t, "telegramSecureAccountConnection")}</span></p>
    </form>
  );
}

function UnlinkedEntry({ connectExisting, ...props }) {
  const { t } = useTelegramLanguage();
  const [connecting, setConnecting] = useState(() => connectExisting && !props.googleFlow && readTelegramGooglePending().kind === "none");
  return connecting ? <div className="telegram-mini-app__connect">
    <TelegramStartupErrorBoundary errorCode="BBS-ENTRY-LINK"><LinkExistingAccount {...props} /></TelegramStartupErrorBoundary>
    <button type="button" className="telegram-mini-app__browse-link telegram-mini-app__connect-back" onClick={() => setConnecting(false)}><i className="bi bi-arrow-left" aria-hidden="true" />{entryText(t, "back")}</button>
  </div> : <div className="telegram-mini-app__guest">
    {!props.googleProcessing && <section className="telegram-mini-app__telegram-info" aria-labelledby="telegram-entry-title">
      <i className="bi bi-telegram" aria-hidden="true" />
      <div><h2 id="telegram-entry-title">{entryText(t, "telegramGuestTitle")}</h2><p>{entryText(t, "telegramGuestDescription")}</p></div>
    </section>}
    <TelegramStartupErrorBoundary errorCode="BBS-ENTRY-GOOGLE"><TelegramGoogleLink entryIcon webApp={props.webApp} verifiedLaunch={props.verifiedLaunch} onLinked={completion => props.onLinked("google", completion)} recoveryLost={props.googleRecoveryFailed} destination={props.destination} onProcessingChange={props.onGoogleProcessing} /></TelegramStartupErrorBoundary>
    {!props.googleProcessing && <>
    <button className="telegram-mini-app__login-button telegram-mini-app__guest-existing" type="button" onClick={() => { clearTelegramGooglePending(); setConnecting(true); }}><i className="bi bi-person-check" aria-hidden="true" /><span>{entryText(t, "telegramConnectExistingAccount")}</span></button>
    <div className="telegram-mini-app__guest-separator"><span>{entryText(t, "telegramEntryOr")}</span></div>
    <div className="telegram-mini-app__guest-register">
      <p>{entryText(t, "telegramNewCustomer")}</p>
      <Link className="telegram-mini-app__browse-link telegram-mini-app__guest-create" to="/telegram-app/register" onClick={() => clearTelegramGooglePending()}><i className="bi bi-person-plus" aria-hidden="true" /><span>{entryText(t, "createAccountTitle")}</span></Link>
    </div>
    </>}
  </div>;
}

const safeLoginErrors = new Map([
  ["Link an existing BBS customer account first.", "telegramLinkFirst"],
  ["Telegram session could not be verified. Reopen the Mini App.", "telegramSessionUnverified"],
  ["Too many attempts. Please try again later.", "rateLimited"],
]);

// Display/selection metadata only. Authentication still comes from login and /me.
function readAccountChoices(value) {
  if (!Array.isArray(value) || value.length === 0) return null;
  const seen = new Set();
  const accounts = [];
  for (const account of value) {
    if (!account || typeof account.link_id !== "string" || !/^[A-Za-z0-9]{64}$/.test(account.link_id)
      || seen.has(account.link_id) || typeof account.name !== "string"
      || typeof account.email !== "string" || !account.email) return null;
    seen.add(account.link_id);
    accounts.push({ link_id: account.link_id, name: account.name, email: account.email });
  }
  return accounts;
}

function TelegramLogin({ webApp, linkedAccount, linkedAccounts, onSignedIn, connectedAccount, verifiedLaunch, googleContinuation = null }) {
  const { t } = useTelegramLanguage();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [choices, setChoices] = useState(() => googleContinuation ? linkedAccounts || null : null);
  const busy = useRef(false);
  const autoStarted = useRef(false);
  const signInRef = useRef(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const [restoring, setRestoring] = useState(() => Boolean(safeLocalStorageGet("token")));
  const [restoreError, setRestoreError] = useState(false);
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const restoreRequest = useRef(null);
  useEffect(() => {
    let invalidation = getTelegramSessionInvalidationGeneration();
    const changed = event => {
      // Explicit logout owns its route reset/notice. React immediately only to
      // shared expiration or a storage change from another browsing context.
      const latest = getTelegramSessionInvalidationGeneration();
      if (event.type === "userChanged" && latest === invalidation) return;
      invalidation = latest;
      if (safeLocalStorageGet("token")) return;
      setRestoring(false);
      setRestoreError(false);
      restoreRequest.current = null;
    };
    window.addEventListener("userChanged", changed);
    window.addEventListener("storage", changed);
    return () => {
      window.removeEventListener("userChanged", changed);
      window.removeEventListener("storage", changed);
    };
  }, []);
  useEffect(() => {
    let active = true;
    if (!verifiedLaunch || !safeLocalStorageGet("token") || currentTelegramLaunch() !== verifiedLaunch) return;
    if (!restoreRequest.current) {
      const token = safeLocalStorageGet("token");
      const launch = safeTelegramRead(() => webApp?.initData);
      if (!launch) return;
      const generation = getTelegramSessionGeneration();
      const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
      const promise = api.get("/me", { headers: { Authorization: `Bearer ${token}` } })
        .then(({ data }) => ({ user: data }), failure => {
          if (failure.response?.status === 401) invalidateTelegramSessionIfCurrent(token);
          return { failure };
        });
      restoreRequest.current = { token, launch, generation, promise };
    }
    const { token, launch, generation, promise } = restoreRequest.current;
    promise.then(({ user, failure }) => {
      if (!active) return;
      if (currentTelegramLaunch() !== launch || safeLocalStorageGet("token") !== token
        || getTelegramSessionGeneration() !== generation) {
        setRestoring(false);
        if (safeLocalStorageGet("token")) setRestoreError(true);
        return;
      }
      // Fresh link-status proves linked ownership, not login eligibility. This
      // branch only restores an already-issued token that appeared during lookup.
      const restoreAccount = linkedAccount || linkedAccounts?.find(account => account.email === user?.email);
      // Same unique-email/customer matching used by verifyTelegramSession.
      const invalid = failure?.response?.status === 401 || (!failure && (user?.role !== "customer"
        || typeof user.email !== "string" || !user.email || user.email !== restoreAccount?.email));
      if (invalid) {
        invalidateTelegramSessionIfCurrent(token);
      } else if (failure) {
        setRestoreError(true);
      } else {
        primeTelegramSessionBinding({ initData: launch, token, account: restoreAccount, user });
        safeLocalStorageSet("user", JSON.stringify(user));
        axios.defaults.headers.common.Authorization = `Bearer ${token}`;
        window.dispatchEvent(new Event("userChanged"));
        onSignedIn({ token, launch, generation, user });
      }
      setRestoring(false);
    });
    return () => { active = false; };
  }, [webApp, linkedAccount, linkedAccounts, restoreAttempt, onSignedIn, verifiedLaunch]);

  const signIn = async (selectedAccount = null, automatic = false) => {
    if (busy.current) return;
    if (!verifiedLaunch || currentTelegramLaunch() !== verifiedLaunch) { setError("telegramSessionUnverified"); return; }
    if (automatic && (safeLocalStorageGet("token") !== googleContinuation.token
      || getTelegramSessionGeneration() !== googleContinuation.generation
      || currentTelegramLaunch() !== googleContinuation.launch
      || isTelegramSessionChanging()
      || readTelegramGooglePending().kind !== "none")) {
      setError("telegramLoginFailed"); return;
    }
    if (googleContinuation && !selectedAccount && linkedAccount?.email !== googleContinuation.account.email) {
      setError("telegramGoogleConflict"); return;
    }
    busy.current = true;
    setPending(true);
    setError("");
    const loginLaunch = safeTelegramRead(() => webApp?.initData);
    if (!loginLaunch) { busy.current = false; setPending(false); setError("telegramSessionUnverified"); return; }
    const startingToken = safeLocalStorageGet("token");
    const generation = getTelegramSessionGeneration();
    const current = token => mounted.current && currentTelegramLaunch() === loginLaunch
      && safeLocalStorageGet("token") === token && getTelegramSessionGeneration() === generation
      && (!googleContinuation || (!isTelegramSessionChanging() && readTelegramGooglePending().kind === "none"));
    let newToken = null;
    let verified = false;
    try {
      // Avoid the global 401 redirect and any stale Authorization header.
      const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
      const { data } = await api.post("/telegram-mini-app/login", {
        init_data: loginLaunch,
        ...(selectedAccount ? { link_id: selectedAccount.link_id } : {}),
      });
      if (!mounted.current) return;
      if (!current(startingToken)) throw new Error("Session changed");
      if (typeof data.token !== "string" || !data.token || data.user?.role !== "customer" || !data.user.id
        || (googleContinuation && !selectedAccount && data.user.email !== googleContinuation.account.email)
        || !Number.isFinite(Date.parse(data.expires_at)) || Date.parse(data.expires_at) <= Date.now()) {
        throw new Error("Invalid login response");
      }
      // The login response, not the linked-membership list, establishes which
      // account is eligible when multiple links negotiate a single login.
      const loginAccount = selectedAccount || linkedAccount || data.user;
      newToken = data.token;
      const user = await installVerifiedTelegramSession(api, data, loginAccount, loginLaunch, current);
      verified = true;
      onSignedIn({ token: newToken, launch: loginLaunch, generation, user });
    } catch (failure) {
      if (mounted.current) {
        if (!newToken && current(startingToken) && failure.response?.status === 409
          && failure.response.data?.code === "telegram_account_selection_required") {
          const accounts = readAccountChoices(failure.response.data.accounts);
          if (accounts) { setChoices(accounts); return; }
        }
        const message = newToken || !current(startingToken) ? null : failure.response?.data?.message;
        setError(safeLoginErrors.get(message) || "telegramLoginFailed");
      }
    } finally {
      if (newToken && !verified && safeLocalStorageGet("token") === newToken && getTelegramSessionGeneration() === generation) {
        invalidateTelegramSessionIfCurrent(newToken);
      }
      busy.current = false;
      if (mounted.current) setPending(false);
    }
  };
  signInRef.current = signIn;
  useEffect(() => {
    if (!googleContinuation || autoStarted.current || restoring || restoreError || choices) return;
    autoStarted.current = true;
    signInRef.current(null, true);
  }, [googleContinuation, restoring, restoreError, choices]);

  const SuccessSurface = connectedAccount ? "div" : Fragment;
  return (
    <>
      {!verifiedLaunch || currentTelegramLaunch() !== verifiedLaunch || error === "telegramSessionUnverified" ? <TelegramReopenGuidance />
        : restoring ? <p role="status">{entryText(t, googleContinuation ? "telegramGoogleFinishing" : "telegramOpeningShop")}</p> : restoreError ? <div role="alert">
        <p>{entryText(t, "telegramRestoreSessionFailed")}</p>
        <button type="button" onClick={() => { restoreRequest.current = null; setRestoreError(false); setRestoring(Boolean(safeLocalStorageGet("token"))); setRestoreAttempt(value => value + 1); }}>{entryText(t, "retry")}</button>
      </div> : <SuccessSurface {...(connectedAccount ? { className: "telegram-mini-app__connect telegram-mini-app__success" } : {})}>
        {connectedAccount && <header className="telegram-mini-app__connect-heading" role="status"><span className="telegram-mini-app__connected-mark" aria-hidden="true"><i className="bi bi-telegram" /><i className="bi bi-check-circle-fill" /></span><h2>{entryText(t, "telegramAccountConnected")}</h2><p>{entryText(t, "telegramSignInAvailable")}</p></header>}
        {choices ? <section className="telegram-mini-app__account-chooser" aria-labelledby="telegram-account-chooser-title" aria-busy={pending}>
          <h2 id="telegram-account-chooser-title">{entryText(t, "telegramChooseAccount")}</h2>
          <p>{entryText(t, "telegramChooseAccountHelp")}</p>
          {choices.map(account => <button className="telegram-mini-app__browse-link telegram-mini-app__account-choice"
            type="button" key={account.link_id} disabled={pending} onClick={() => signIn(account)}>
            <strong>{account.name || entryText(t, "customer")}</strong>{" "}<span>{account.email}</span>
          </button>)}
          {pending && <p role="status">{entryText(t, "telegramSigningIn")}</p>}
          <button type="button" className="telegram-mini-app__browse-link" disabled={pending}
            onClick={() => { if (!busy.current) { setChoices(null); setError(googleContinuation ? "telegramGoogleConflict" : ""); } }}>{entryText(t, "back")}</button>
        </section> : googleContinuation ? <>
          {pending || !error ? <p role="status"><i className="bi bi-arrow-repeat" aria-hidden="true" /> {entryText(t, "telegramGoogleFinishing")}</p>
            : <button type="button" className="telegram-mini-app__login-button" onClick={() => {
              if (linkedAccounts) { setChoices(linkedAccounts); setError(""); }
              else signIn();
            }}>{entryText(t, "retry")}</button>}
        </> : <>
          {connectedAccount ? linkedAccount && <p className="telegram-mini-app__success-name">{safeText(linkedAccount.name)}</p> : <h2>{linkedAccount ? entryText(t, "telegramWelcomeBack").replace("{name}", safeText(linkedAccount.name) || entryText(t, "customer"))
            : entryText(t, "telegramWelcomeBackNeutral")}</h2>}
          <p>{linkedAccount ? safeText(linkedAccount.email) : entryText(t, "telegramMultipleAccountsConnected")}</p>
          {!connectedAccount && linkedAccount && <p className="telegram-mini-app__returning-connected"><i className="bi bi-telegram" aria-hidden="true" />{entryText(t, "telegramReturningConnected")}</p>}
          <button className={`telegram-mini-app__login-button${connectedAccount ? " telegram-mini-app__success-primary" : ""}`} type="button" onClick={() => signIn()} disabled={pending}>
            {connectedAccount && <i className="bi bi-bag" aria-hidden="true" />}<span>{pending ? entryText(t, "telegramSigningIn") : entryText(t, "telegramContinueToShop")}</span>
          </button>
        </>}
        {error && <><p role="alert">{entryErrorText(t, error)}</p>{googleContinuation && <BrowseProducts />}</>}
      </SuccessSurface>}
    </>
  );
}

// Always re-read the current bridge; never retain a previously readable launch
// as a fallback for an unavailable or changed Telegram account.
const currentTelegramLaunch = () => safeTelegramRead(() => window.Telegram?.WebApp?.initData);

function useTelegramTheme() {
  const [webApp] = useState(() => safeTelegramRead(() => window.Telegram?.WebApp));
  const platform = safeTelegramRead(() => webApp?.platform, "unknown");
  const connected = typeof platform === "string" && Boolean(platform) && platform !== "unknown";
  const { theme } = useResolvedTelegramTheme();
  useEffect(() => {
    if (!webApp) return;
    markTelegramEntryRuntime("RUNTIME_THEME");
    // Optional readiness setup only; the shared theme store owns themeChanged.
    safeTelegramRead(() => observeTelegramSetup(() => {
      readyTelegram(webApp);
    }));
    markTelegramEntryRuntime("RUNTIME_ENTRY");
  }, [webApp]);
  return { webApp, connected, theme };
}

export default function TelegramMiniApp() {
  return <TelegramStartupErrorBoundary errorCode="BBS-ENTRY-RUNTIME"><TelegramMiniAppRuntime /></TelegramStartupErrorBoundary>;
}

function TelegramMiniAppRuntime() {
  markTelegramEntryRuntime("RUNTIME_INIT");
  markTelegramEntryRuntime("RUNTIME_THEME");
  const telegramTheme = useTelegramTheme();
  markTelegramEntryRuntime("RUNTIME_ROUTER");
  const location = useLocation();
  const state = safeTelegramRead(() => location.state, null);
  const readState = key => safeTelegramRead(() => state && typeof state === "object" ? state[key] : undefined);
  const logout = readState("telegramLogout");
  const logoutOutcome = ["confirmed", "unusable", "unconfirmed"].includes(logout) ? logout : null;
  const productId = readState("telegramGoogleProductId");
  const googleProductId = typeof productId === "string" || typeof productId === "number" ? productId : undefined;
  const key = safeTelegramRead(() => location.key);
  useEffect(() => { markTelegramEntryRuntime("RUNTIME_READY"); }, []);
  markTelegramEntryRuntime("RUNTIME_ENTRY");
  // A logout may replace this same route. Reset its account/request state while
  // keeping the Telegram theme listener mounted across that navigation.
  return <TelegramEntry key={typeof key === "string" ? key : undefined} telegramTheme={telegramTheme} logoutOutcome={logoutOutcome}
    switchRecovery={readState("telegramSwitchRecovery") === true} googleProductId={googleProductId} googleFlow={readState("telegramGooglePending") === true} connectExisting={readState("telegramConnectExisting") === true} accountCreated={readState("telegramAccountCreated") === true} />;
}

function TelegramEntry(props) {
  return <TelegramStartupErrorBoundary errorCode="BBS-ENTRY-INTERNAL"><TelegramEntryRuntime {...props} /></TelegramStartupErrorBoundary>;
}

function TelegramEntryRuntime({ telegramTheme, switchRecovery, logoutOutcome, connectExisting, accountCreated, googleFlow, googleProductId }) {
  markTelegramEntryInternal("ENTRY_INIT");
  const { t } = useTelegramLanguage();
  const navigate = useNavigate();
  markTelegramEntryInternal("ENTRY_ACCOUNT_STATE");
  const [logoutNotice, setLogoutNotice] = useState(logoutOutcome);
  const clearLogoutNotice = useCallback(() => setLogoutNotice(null), []);
  // Navigation hint only: never use launch hints to establish identity.
  // Do not replay an old product launch hint after an explicit logout.
  markTelegramEntryInternal("ENTRY_TELEGRAM");
  const productNavigation = useTelegramProductNavigation();
  const destination = logoutOutcome ? null : productNavigation.destination(googleFlow ? googleProductId : undefined);
  useEffect(() => { if (logoutOutcome) { productNavigation.consume(); clearTelegramGooglePending(); } }, [logoutOutcome, productNavigation]);
  markTelegramEntryInternal("ENTRY_SESSION");
  const [googlePendingAtEntry] = useState(() => googleFlow || readTelegramGooglePending()?.kind !== "none");
  const [entrySession] = useState(() => ({ token: safeLocalStorageGet("token"), launch: currentTelegramLaunch(), invalidation: getTelegramSessionInvalidationGeneration() }));
  const navigated = useRef(false);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [restore, setRestore] = useState(() => Boolean(safeLocalStorageGet("token") && currentTelegramLaunch()));
  markTelegramEntryInternal("ENTRY_ACCOUNT_STATE");
  const [error, setError] = useState(false);
  const [publicFallback, setPublicFallback] = useState(false);
  const [validatedLaunch, setValidatedLaunch] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const onSignedIn = useCallback(session => {
    const user = getTelegramSessionUser();
    if (!mounted.current || navigated.current || !session || session.token !== safeLocalStorageGet("token")
      || session.launch !== currentTelegramLaunch()
      || session.generation !== getTelegramSessionGeneration()
      || user?.role !== "customer" || user.id !== session.user?.id || user.email !== session.user?.email) return;
    navigated.current = true;
    clearLogoutNotice();
    const target = logoutOutcome ? null : productNavigation.destination(googleFlow ? googleProductId : undefined);
    if (target?.type === "product") productNavigation.continueProduct(target.productId);
    navigate(telegramDestinationPath(target) || "/telegram-app/shop", { replace: true });
  }, [clearLogoutNotice, productNavigation, logoutOutcome, googleFlow, googleProductId, navigate]);
  useEffect(() => {
    markTelegramEntryInternal("ENTRY_SESSION");
    let invalidation = getTelegramSessionInvalidationGeneration();
    const changed = event => {
      const latest = getTelegramSessionInvalidationGeneration();
      if (event.type === "userChanged" && latest === invalidation) return;
      invalidation = latest;
      if (safeLocalStorageGet("token")) return;
      setError(false);
      setRestore(false);
    };
    window.addEventListener("userChanged", changed);
    window.addEventListener("storage", changed);
    markTelegramEntryInternal("ENTRY_RENDER");
    return () => {
      window.removeEventListener("userChanged", changed);
      window.removeEventListener("storage", changed);
    };
  }, []);
  useEffect(() => {
    if (!restore) return;
    markTelegramEntryInternal("ENTRY_SESSION");
    let active = true;
    const token = safeLocalStorageGet("token");
    const launch = currentTelegramLaunch();
    const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
    const request = verifyTelegramSession(api);
    // Starting a new bootstrap advances the shared generation synchronously.
    const generation = getTelegramSessionGeneration();
    request.then(verifiedToken => {
      if (!active) return;
      if (verifiedToken !== token || safeLocalStorageGet("token") !== token
        || currentTelegramLaunch() !== launch || getTelegramSessionGeneration() !== generation) {
        setError(true); return;
      }
      onSignedIn({ token, launch, generation, user: getTelegramSessionUser() });
    }).catch(() => {
      if (!active) return;
      const currentToken = safeLocalStorageGet("token");
      // A failed restore can still open a public product, but an old result
      // must not move a different launch or newly signed-in session.
      if (currentTelegramLaunch() === launch
        && (!currentToken || (currentToken === token && getTelegramSessionGeneration() === generation))) setPublicFallback(true);
      if (!currentToken) setRestore(false);
      else {
        setError(true);
        // A failed session restore must not be treated as proof that this
        // launch may open a product. Validate the signed Telegram payload
        // independently before allowing the public product destination.
        const rawStartParam = safeTelegramRead(() => window.Telegram?.WebApp?.initDataUnsafe?.start_param);
        if (typeof rawStartParam === "string" && rawStartParam.length > 0 && currentTelegramLaunch() === launch) {
          const validationApi = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
          validationApi.post("/telegram-mini-app/validate", { init_data: launch }).then(({ data }) => {
            if (active && data?.valid === true && currentTelegramLaunch() === launch) setValidatedLaunch(launch);
          }).catch(() => {});
        }
      }
    });
    markTelegramEntryInternal("ENTRY_RENDER");
    return () => { active = false; };
  }, [restore, attempt, onSignedIn, productNavigation]);
  const onInitDataValidationResult = useCallback((launch, valid) => {
    setValidatedLaunch(valid && launch === entrySession.launch && launch === currentTelegramLaunch() ? launch : null);
  }, [entrySession.launch]);
  useEffect(() => {
    if (connectExisting || googlePendingAtEntry || !destination || navigated.current || (restore && !publicFallback)
      || validatedLaunch !== entrySession.launch || validatedLaunch !== currentTelegramLaunch()) return;
    const token = safeLocalStorageGet("token");
    if (currentTelegramLaunch() !== entrySession.launch || (token && token !== entrySession.token)) return;
    if (!productNavigation.claimAutomatic()) return;
    navigated.current = true;
    navigate(telegramDestinationPath(destination), { replace: true });
  }, [destination, restore, publicFallback, entrySession, validatedLaunch, navigate, connectExisting, googlePendingAtEntry, productNavigation]);
  markTelegramEntryInternal("ENTRY_TRANSLATIONS");
  const notice = logoutNotice && <p role="status">{entryText(t, logoutNotice === "unconfirmed" ? "logoutLocalOnly" : "telegramSignedOut")}</p>;
  const restoreText = restore ? entryText(t, error ? "telegramRestoreSessionFailed" : "telegramOpeningShop") : "";
  const retryText = restore && error ? entryText(t, "retry") : "";
  markTelegramEntryInternal("ENTRY_RENDER");
  return <TelegramStartupErrorBoundary errorCode="BBS-ENTRY-SHELL"><EntryCard telegramTheme={telegramTheme}>
    {notice}
    {switchRecovery && <p role="alert">{entryText(t, "telegramSwitchUncertain")}</p>}
    {!restore ? <TelegramStartupErrorBoundary errorCode="BBS-ENTRY-STATE"><StrictTelegramMiniApp destination={destination} googleFlow={googleFlow} {...telegramTheme} onSignedIn={onSignedIn} onInitDataValidationResult={onInitDataValidationResult} connectExisting={connectExisting} accountCreated={accountCreated} /></TelegramStartupErrorBoundary> : <>
      {error ? <><div role="alert"><p>{restoreText}</p><button type="button" onClick={() => { setError(false); setAttempt(value => value + 1); }}>{retryText}</button></div><BrowseProducts /></>
        : <p role="status">{restoreText}</p>}
      <TechnicalDetails {...telegramTheme} />
    </>}
  </EntryCard></TelegramStartupErrorBoundary>;
}

function StrictTelegramMiniApp({ webApp, connected, onSignedIn, onInitDataValidationResult, connectExisting, accountCreated, googleFlow, destination }) {
  const { t } = useTelegramLanguage();
  const [verifiedLaunch] = useState(() => safeTelegramRead(() => webApp?.initData));
  const validationRequest = useRef(null);
  const [validation, setValidation] = useState(null);
  const [validationRevision, setValidationRevision] = useState(0);
  const accountRequest = useRef(null);
  const [accountStatus, setAccountStatus] = useState(null);
  const [accountRevision, setAccountRevision] = useState(0);
  const [linkSuccess, setLinkSuccess] = useState(false);
  const [googleLinkRefresh, setGoogleLinkRefresh] = useState(false);
  const [googleProcessing, setGoogleProcessing] = useState(false);
  const [googleContinuation, setGoogleContinuation] = useState(null);
  const refreshAfterLink = (source, completion) => {
    setGoogleContinuation(source === "google" && completion?.account?.email && completion.challengeId ? {
      ...completion, token: safeLocalStorageGet("token"), launch: currentTelegramLaunch(), generation: getTelegramSessionGeneration(),
    } : null);
    setGoogleLinkRefresh(source === "google");
    setLinkSuccess(true);
    setAccountStatus(null);
    accountRequest.current = null;
    setAccountRevision((revision) => revision + 1);
  };

  useEffect(() => {
    if (!connected || !validation?.valid) return;
    let active = true;
    const launch = safeTelegramRead(() => webApp?.initData);
    if (!launch) return;
    if (!accountRequest.current) {
      const api = axios.create({
        baseURL: axios.defaults.baseURL,
        headers: { Authorization: null },
        timeout: 15000,
      });
      accountRequest.current = api.post("/telegram-mini-app/link-status", { init_data: launch })
        .then(({ data }) => {
          if (data?.valid !== true || typeof data.linked !== "boolean") return { valid: false };
          if (!data.linked) return { valid: true, linked: false };
          if (data.requires_account_selection === true) {
            const accounts = readAccountChoices(data.accounts);
            return accounts && accounts.length > 1 ? { valid: true, linked: true, accounts } : { valid: false };
          }
          return typeof data.account?.email === "string" && Boolean(data.account.email)
            ? { valid: true, linked: true, account: data.account } : { valid: false };
        })
        .catch(failure => ({ valid: false, reopen: failure.response?.status === 401 }));
    }
    accountRequest.current.then((result) => {
      if (active) {
        // A newer Google flow, logout or account switch must not be erased by
        // this older link-status response or trigger its automatic login.
        if (googleContinuation && (safeLocalStorageGet("token") !== googleContinuation.token
          || getTelegramSessionGeneration() !== googleContinuation.generation
          || isTelegramSessionChanging() || readTelegramGooglePending().kind !== "none")) {
          setAccountStatus({ valid: false });
          return;
        }
        if (currentTelegramLaunch() === launch && result.valid && result.linked) clearTelegramGooglePending();
        setAccountStatus(currentTelegramLaunch() === launch ? result : { valid: false, reopen: true });
      }
    });
    return () => { active = false; };
  }, [connected, validation, webApp, accountRevision, googleContinuation]);

  useEffect(() => {
    if (!connected) return;
    let active = true;
    const launch = safeTelegramRead(() => webApp?.initData);
    if (!validationRequest.current) {
      // Separate interceptors: validation failure must not clear a BBS session.
      const api = axios.create({
        baseURL: axios.defaults.baseURL,
        headers: { Authorization: null },
        timeout: 15000,
      });
      validationRequest.current = launch
        ? api.post("/telegram-mini-app/validate", { init_data: launch })
          .then(({ data }) => ({ valid: data?.valid === true }))
          .catch(failure => ({ valid: false, reopen: failure.response?.status === 401 }))
        : Promise.resolve({ valid: false, reopen: true });
    }
    validationRequest.current.then((result) => {
      if (active) {
        const currentResult = currentTelegramLaunch() === launch ? result : { valid: false, reopen: true };
        setValidation(currentResult);
        onInitDataValidationResult?.(launch, currentResult.valid === true);
      }
    });
    return () => { active = false; };
  }, [connected, webApp, validationRevision, onInitDataValidationResult]);
  const launchChanged = connected && currentTelegramLaunch() !== verifiedLaunch;
  const opening = connected && !launchChanged && (!validation || (validation.valid && !accountStatus));
  const reopen = launchChanged || validation?.reopen || accountStatus?.reopen;
  const failed = connected && (validation?.valid === false || accountStatus?.valid === false);

  const retry = () => {
    if (validation?.valid !== true) {
      validationRequest.current = null;
      setValidation(null);
      setValidationRevision(value => value + 1);
    } else {
      accountRequest.current = null;
      setAccountStatus(null);
      setAccountRevision(value => value + 1);
    }
  };
  return <>
    {!connected ? <><p className="telegram-mini-app__welcome">{entryText(t, "telegramWelcome")}</p><p>{entryText(t, "telegramShopDirect")}</p></>
      : opening ? <p role="status">{entryText(t, googleLinkRefresh ? "telegramGoogleFinishing" : "telegramOpeningShop")}</p>
        : reopen ? <TelegramReopenGuidance googleFlow={googleFlow} accountCreated={accountCreated} />
          : failed ? <div role="alert"><p>{entryText(t, "telegramOpenShopFailed")}</p><button type="button" onClick={retry}>{entryText(t, "retry")}</button></div>
            : accountStatus.linked ? <TelegramStartupErrorBoundary errorCode="BBS-ENTRY-LOGIN"><TelegramLogin webApp={webApp} linkedAccount={accountStatus.account} linkedAccounts={accountStatus.accounts} onSignedIn={onSignedIn} connectedAccount={linkSuccess} verifiedLaunch={verifiedLaunch} googleContinuation={googleContinuation} /></TelegramStartupErrorBoundary>
              : <UnlinkedEntry destination={destination} googleFlow={googleFlow} googleRecoveryFailed={googleLinkRefresh} googleProcessing={googleProcessing} onGoogleProcessing={setGoogleProcessing} connectExisting={connectExisting} accountCreated={accountCreated} webApp={webApp} onLinked={refreshAfterLink} verifiedLaunch={verifiedLaunch} />}
    {!opening && (!googleContinuation || failed || reopen) && !googleProcessing && <BrowseProducts />}
    <TechnicalDetails webApp={webApp} connected={connected} validation={connected ? validation : undefined} />
  </>;
}
