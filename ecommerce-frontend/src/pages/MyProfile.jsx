import VerifiedEmailIndicator from "../components/VerifiedEmailIndicator";
import ProfileActionModal from "../components/ProfileActionModal";
import SavedAddressesSection from "../components/SavedAddressesSection";
import CustomerEmailChangeSection from "../components/CustomerEmailChangeSection";
import CustomerPasswordSection from "../components/CustomerPasswordSection";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import langData from "../lang";
import UserAvatar from "../components/UserAvatar";
import ProfilePhotoDialog from "../components/ProfilePhotoDialog";
import SoundToggle from "../components/SoundToggle";
import { readStoredUser, storeUpdatedUser } from "../utils/profilePhoto";
import { useTheme } from "../context/useTheme";
import { safeTelegramRead } from "../utils/telegramBridge";
import { useTelegramTheme } from "../context/telegramTheme";
import { getTelegramSessionUser, updateTelegramSessionUser, verifyTelegramSession } from "../utils/telegramSession";
import "./telegram-mini-app.css";
import "./my-profile.css";

const themeOptions = [
  { value: "light", labelKey: "lightMode", icon: "bi-sun" },
  { value: "dark", labelKey: "darkMode", icon: "bi-moon-stars" },
  { value: "system", labelKey: "systemTheme", icon: "bi-display" },
];
const telegramThemeOptions = [
  { value: "telegram", labelKey: "followTelegram", icon: "bi-telegram" },
  { value: "light", labelKey: "lightMode", icon: "bi-sun" },
  { value: "dark", labelKey: "darkMode", icon: "bi-moon-stars" },
];

const languageOptions = [
  { value: "EN", labelKey: "english", flag: "https://flagcdn.com/w20/us.png" },
  { value: "KH", labelKey: "khmer", flag: "https://flagcdn.com/w20/kh.png" },
  { value: "CN", labelKey: "chinese", flag: "https://flagcdn.com/w20/cn.png" },
];

export default function MyProfile({ lang, setLang, telegramMode = false }) {
  const t = langData[lang] || langData.EN;
  const a = t.myProfileText;
  const { themePreference, setThemePreference } = useTheme();
  const { theme: resolvedTelegramTheme, preference: telegramThemePreference, setPreference: setTelegramThemePreference } = useTelegramTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState(null);
  const [form, setForm] = useState({ name: "", phone: "" });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState({});
  const [saved, setSaved] = useState(false);
  const [panel, setPanel] = useState(null);
  const [summaryPhone, setSummaryPhone] = useState('');
  const [savedAddressCount, setSavedAddressCount] = useState(null);
  const panelTrigger = useRef(null);
  const profileRoot = useRef(null);
  const openPanel = (name, event) => { panelTrigger.current = event.currentTarget; setPanel(name); };
  const [photoOpen, setPhotoOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const telegramTheme = resolvedTelegramTheme;
  const [sessionInvalid, setSessionInvalid] = useState(false);
  const pending = useRef(false);
  const mounted = useRef(false);
  const session = useRef({ token: localStorage.getItem("token"), id: readStoredUser()?.id, initData: safeTelegramRead(() => window.Telegram.WebApp.initData, "") });
  const currentSession = useCallback(() => {
    if (!mounted.current || session.current.token !== localStorage.getItem("token") || session.current.id !== readStoredUser()?.id) return false;
    if (!telegramMode) return true;
    const verified = getTelegramSessionUser();
    return Boolean(verified && String(verified.id) === String(session.current.id));
  }, [telegramMode]);

  useEffect(() => {
    mounted.current = true;
    const update = () => {
      if (!currentSession()) {
        if (telegramMode) { setSessionInvalid(true); setUser(null); }
        else navigate("/login", { replace: true });
        return;
      }
      setUser(readStoredUser());
    };
    window.addEventListener("userChanged", update);
    return () => { mounted.current = false; window.removeEventListener("userChanged", update); };
  }, [currentSession, navigate, telegramMode]);

  useEffect(() => {
    let ignore = false;
    const load = async () => {
      try {
        let api = axios;
        if (telegramMode) {
          api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
          const token = await verifyTelegramSession(api);
          if (ignore || token !== session.current.token) return;
        }
        const config = telegramMode ? { headers: { Authorization: `Bearer ${session.current.token}` } } : undefined;
        const { data } = await api.get("/me/account", config);
      if (ignore || !currentSession()) return;
      if (telegramMode) updateTelegramSessionUser(data.user);
      setUser(data.user);
      setForm({ name: data.user.name, phone: data.customer.phone || "" });
      setSummaryPhone(data.customer.phone || "");
      storeUpdatedUser(data.user);
      setSessionInvalid(false);
      } catch (failure) {
      if (ignore) return;
      const app = safeTelegramRead(() => window.Telegram.WebApp);
      const telegramIdentityChanged = telegramMode && (
        session.current.token !== localStorage.getItem("token")
        || !session.current.initData || app?.initData !== session.current.initData
        || !app?.platform || app.platform === "unknown"
      );
      if (telegramMode && (telegramIdentityChanged || [401, 403, 422].includes(failure.response?.status))) setSessionInvalid(true);
      else if (!currentSession()) return;
      else if (failure.response?.status === 403 && !telegramMode) navigate("/home", { replace: true });
      else setError("loadFailed");
      } finally { if (!ignore) setLoading(false); }
    };
    load();
    return () => { ignore = true; };
  }, [currentSession, navigate, reload, telegramMode]);

  const save = async (event) => {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setBusy(true); setError(""); setFields({}); setSaved(false);
    try {
      const { data } = await axios.put("/me/account", form);
      if (!currentSession()) return;
      // Phone stays in page state; the auth user retains the existing flat shape.
      if (telegramMode) updateTelegramSessionUser(data.user);
      storeUpdatedUser(data.user);
      setUser(data.user);
      setForm({ name: data.user.name, phone: data.customer.phone || "" });
      setSummaryPhone(data.customer.phone || "");
      setSaved(true);
    } catch (failure) {
      if (!currentSession()) return;
      const errors = failure.response?.data?.errors || {};
      setFields({ name: Boolean(errors.name), phone: Boolean(errors.phone) });
      if (!errors.name && !errors.phone) setError("saveFailed");
    } finally {
      pending.current = false;
      if (currentSession()) setBusy(false);
    }
  };

  const rootClass = `${telegramMode ? "telegram-mini-app telegram-profile" : ""} my-profile profile-dashboard`;
  if (loading) return <main className={rootClass} data-telegram-theme={telegramMode ? telegramTheme : undefined}><p role="status">{t.loading}</p></main>;
  if (sessionInvalid && telegramMode) return <main className={rootClass} data-telegram-theme={telegramTheme}><p role="status">{t.bbsSignInAgain}</p><Link to="/telegram-app">{t.returnToMiniApp}</Link></main>;
  if (!user) return <main className={rootClass} data-telegram-theme={telegramMode ? telegramTheme : undefined}><p role="alert">{a.loadFailed}</p><button onClick={() => { setError(""); setLoading(true); setReload((n) => n + 1); }}>{a.retry}</button></main>;
  const date = user.created_at ? new Date(user.created_at) : null;
  const memberSince = !date || Number.isNaN(date.getTime()) ? t.notAvailable : new Intl.DateTimeFormat({ EN: "en", KH: "km", CN: "zh-CN" }[lang] || "en", { year: "numeric", month: "long", day: "numeric" }).format(date);
  const emailVerified = Boolean(user.email_verified_at);
  const selectLanguage = (nextLanguage) => {
    localStorage.setItem("lang", nextLanguage);
    setLang(nextLanguage);
  };
  return <main ref={profileRoot} className={rootClass} data-telegram-theme={telegramMode ? telegramTheme : undefined}>
    <header className="profile-dashboard-header">
      <button type="button" aria-label={t.shippingAddressFlow.back} onClick={() => telegramMode ? navigate(location.state?.from || "/telegram-app/shop", { replace: true }) : navigate(-1)}>
        <i className="bi bi-arrow-left" aria-hidden="true" />
      </button>
      <h1>{a.title}</h1>
    </header>
    <section className="my-profile-card profile-dashboard-summary">
      <button type="button" className="profile-dashboard-avatar" aria-label={a.changePhoto} onClick={() => setPhotoOpen(true)} disabled={busy}>
        <UserAvatar user={user} className="my-profile-avatar" />
        <i className="bi bi-camera" aria-hidden="true" />
      </button>
      <div className="profile-dashboard-identity">
        <h2>{user.name}</h2>
        <p className="profile-email-line">
          <span>{user.email}</span>
          {user.email_verified_at && <VerifiedEmailIndicator label={t.profileDashboard.emailVerified} />}
        </p>
        {summaryPhone && <p>{summaryPhone}</p>}
      </div>
      <button type="button" className="account-primary profile-dashboard-edit" onClick={event => openPanel('edit', event)}>{t.profileDashboard.edit}</button>
    </section>
    {telegramMode && <section className="telegram-connected-accounts" aria-labelledby="telegram-connected-accounts-title">
      <h2 id="telegram-connected-accounts-title"><i className="bi bi-person-check" aria-hidden="true" />{t.telegramConnectedAccountsTitle}</h2>
      <div className="telegram-connected-accounts__row">
        <i className="bi bi-telegram telegram-connected-accounts__telegram-icon" aria-hidden="true" />
        <div className="telegram-connected-accounts__details">
          <strong>Telegram</strong>
          <span className="telegram-connected-accounts__status"><i className="bi bi-check-circle-fill" aria-hidden="true" />{t.telegramConnectedStatus}</span>
          <span className="telegram-connected-accounts__signin">{t.telegramSignInAvailable}</span>
        </div>
      </div>
      <p>{t.telegramConnectedAccountsHelp}</p>
    </section>}
    <section className="my-profile-card my-profile-preferences profile-inline-settings" aria-labelledby="profile-settings-title">
      <h2 id="profile-settings-title">{t.profileDashboard.settings}</h2>
        <div className="my-profile-preference-grid">
          <div className="my-profile-preference-row">
            <div className="my-profile-preference-label"><i className="bi bi-circle-half" aria-hidden="true" /><span>{t.themeLabel}</span></div>
            {telegramMode ? <div className="my-profile-segmented telegram-profile-theme-options" role="group" aria-label={t.themeLabel}>
              {telegramThemeOptions.map(option => <button key={option.value} type="button" className={telegramThemePreference === option.value ? "is-active" : ""} aria-pressed={telegramThemePreference === option.value} onClick={() => setTelegramThemePreference(option.value)}><i className={`bi ${option.icon}`} aria-hidden="true" /><span>{t[option.labelKey]}</span></button>)}
            </div> : <div className="my-profile-segmented" role="group" aria-label={t.themeLabel}>
              {themeOptions.map((option) => <button key={option.value} type="button" className={themePreference === option.value ? "is-active" : ""} aria-pressed={themePreference === option.value} onClick={() => setThemePreference(option.value)}><i className={`bi ${option.icon}`} aria-hidden="true" /><span>{t[option.labelKey]}</span></button>)}
            </div>}
          </div>
          <div className="my-profile-preference-row">
            <div className="my-profile-preference-label"><i className="bi bi-translate" aria-hidden="true" /><span>{t.language}</span></div>
            <div className="my-profile-segmented my-profile-language-options" role="group" aria-label={t.language}>
              {languageOptions.map((option) => <button key={option.value} type="button" className={lang === option.value ? "is-active" : ""} aria-pressed={lang === option.value} onClick={() => selectLanguage(option.value)}><img src={option.flag} alt="" width="18" height="12" /><span><strong>{option.value}</strong> {a[option.labelKey]}</span></button>)}
            </div>
          </div>
          <div className="my-profile-preference-row my-profile-sound-row">
            <div className="my-profile-preference-label"><i className="bi bi-volume-up" aria-hidden="true" /><span>{t.sound}</span></div>
            <SoundToggle t={t} mode="segmented" className="my-profile-segmented my-profile-sound-options" activateOnEnable={telegramMode} />
          </div>
        </div>
    </section>
    <div className="profile-dashboard-menu">
      <Link to={telegramMode ? "/telegram-app/orders" : "/orders"} className="profile-dashboard-row"><i className="bi bi-box-seam" aria-hidden="true" /><span><strong>{t.myOrderHistory}</strong></span><i className="bi bi-chevron-right" aria-hidden="true" /></Link>
      {!telegramMode && <Link to="/wishlist" className="profile-dashboard-row"><i className="bi bi-heart" aria-hidden="true" /><span><strong>{t.myWishlist}</strong></span><i className="bi bi-chevron-right" aria-hidden="true" /></Link>}
      <SavedAddressesSection key={user.id} user={user} t={t} lang={lang} onCountChange={setSavedAddressCount} to={telegramMode ? "/telegram-app/profile/addresses" : undefined} />
      {telegramMode && <Link to="/telegram-app/accounts" className="profile-dashboard-row"><i className="bi bi-person-gear" aria-hidden="true" /><span><strong>{t.telegramAccountsTitle}</strong><small>{t.telegramManageSubtitle}</small></span><i className="bi bi-chevron-right" aria-hidden="true" /></Link>}
      <CustomerPasswordSection key={user.email} t={t} email={user.email} compact portalContainer={telegramMode ? profileRoot.current : undefined} />
      <CustomerEmailChangeSection user={user} t={t} compact portalContainer={telegramMode ? profileRoot.current : undefined}
        onUserUpdated={updatedUser => { if (telegramMode) updateTelegramSessionUser(updatedUser); }} />
    </div>
    <section className="profile-dashboard-information" aria-labelledby="account-information-title">
      <h2 id="account-information-title">{a.information}</h2>
      <dl className="profile-dashboard-information-grid">
        <div><dt>{a.accountType}</dt><dd>{t[user.role] || user.role}{user.status && <> · {t[user.status] || user.status}</>}</dd></div>
        <div><dt>{a.memberSince}</dt><dd>{memberSince}</dd></div>
        <div><dt>{a.emailStatus}</dt><dd><span className={`profile-information-status${emailVerified ? " is-verified" : " is-unverified"}`}><i className={`bi ${emailVerified ? "bi-check-circle-fill" : "bi-exclamation-circle-fill"}`} aria-hidden="true" />{emailVerified ? a.verified : a.unverified}</span></dd></div>
        {savedAddressCount !== null && <div><dt>{t.savedAddresses.title}</dt><dd>{savedAddressCount}</dd></div>}
      </dl>
    </section>
    {panel && <ProfileActionModal title={t.profileDashboard.edit} closeLabel={t.close} busy={busy} portalContainer={telegramMode ? profileRoot.current : undefined} returnFocus={() => panelTrigger.current} onClose={() => { if (!pending.current) setPanel(null); }}>
      <div className="my-profile-personal">
        <form onSubmit={save} aria-busy={busy}>
          <div className="my-profile-field">
          <label htmlFor="account-name">{a.name}</label>
          <input id="account-name" autoComplete="name" required maxLength={255} value={form.name} disabled={busy} aria-invalid={fields.name || undefined} aria-describedby={fields.name ? "account-name-error" : undefined} onChange={(e) => { setForm({ ...form, name: e.target.value }); setSaved(false); }} />
          {fields.name && <p id="account-name-error" className="account-error" role="alert">{a.invalidName}</p>}
          </div>
          <div className="my-profile-field">
          <label htmlFor="account-email">{a.email}</label>
          <div className={`account-email-field${user.email_verified_at ? " is-verified" : ""}`}>
            <input id="account-email" type="email" value={user.email} readOnly aria-describedby={user.email_verified_at ? "account-email-help account-email-verified" : "account-email-help"} />
            {user.email_verified_at && <span id="account-email-verified" className="account-email-badge" role="img" aria-label={a.verifiedEmail} title={a.verifiedEmail}><i className="bi bi-check-circle-fill" aria-hidden="true" /></span>}
          </div>
          <p id="account-email-help" className="account-help">{a.emailHelp}</p>
          </div>
          <div className="my-profile-field">
          <label htmlFor="account-phone">{a.phone}</label>
          <input id="account-phone" type="tel" autoComplete="tel" value={form.phone} disabled={busy} aria-invalid={fields.phone || undefined} aria-describedby={fields.phone ? "account-phone-error account-phone-help" : "account-phone-help"} onChange={(e) => { setForm({ ...form, phone: e.target.value }); setSaved(false); }} />
          <p id="account-phone-help" className="account-help">{a.phoneHelp}</p>
          {fields.phone && <p id="account-phone-error" className="account-error" role="alert">{a.invalidPhone}</p>}
          </div>
          {error && <p role="alert" className="account-error">{a[error]}</p>}
          <p role="status" className="account-status">{saved ? a.saved : ""}</p>
          <button className="account-primary" disabled={busy} type="submit">{busy ? t.profilePhotoSaving : a.save}</button>
        </form>
      </div>
    </ProfileActionModal>}
    {photoOpen && <ProfilePhotoDialog user={user} t={t} portalContainer={telegramMode ? profileRoot.current : undefined}
      onUserUpdated={updatedUser => { if (telegramMode) updateTelegramSessionUser(updatedUser); }} onClose={() => setPhotoOpen(false)} />}
  </main>;
}
