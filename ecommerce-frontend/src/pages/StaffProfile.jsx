import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import langData from "../lang";
import ProfileActionModal from "../components/ProfileActionModal";
import ProfilePhotoDialog from "../components/ProfilePhotoDialog";
import SoundToggle from "../components/SoundToggle";
import UserAvatar from "../components/UserAvatar";
import VerifiedEmailIndicator from "../components/VerifiedEmailIndicator";
import { useTheme } from "../context/useTheme";
import { readStoredUser, storeUpdatedUser } from "../utils/profilePhoto";
import "./my-profile.css";
import "./staff-profile.css";

const themeOptions = [
  { value: "light", labelKey: "lightMode", icon: "bi-sun" },
  { value: "dark", labelKey: "darkMode", icon: "bi-moon-stars" },
  { value: "system", labelKey: "systemTheme", icon: "bi-display" },
];

const languageOptions = [
  { value: "EN", flag: "https://flagcdn.com/w20/us.png" },
  { value: "KH", flag: "https://flagcdn.com/w20/kh.png" },
  { value: "CN", flag: "https://flagcdn.com/w20/cn.png" },
];

export default function WorkspaceProfile({ lang, setLang }) {
  const t = langData[lang] || langData.EN;
  const s = t.staffProfile;
  const { themePreference, setThemePreference } = useTheme();
  const navigate = useNavigate();
  const editTrigger = useRef(null);
  const passwordTrigger = useRef(null);
  const [user, setUser] = useState(readStoredUser);
  const profileUserId = useRef(user?.id);
  const [name, setName] = useState(user?.name || "");
  const [panel, setPanel] = useState(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [passwords, setPasswords] = useState({ current_password: "", password: "", password_confirmation: "" });

  useEffect(() => {
    let active = true;
    axios.get("/me/workspace-profile").then(({ data }) => {
      if (!active) return;
      setUser(data.user);
      setName(data.user.name);
      storeUpdatedUser(data.user);
    }).catch(() => active && setError("loadFailed"));

    const refreshUser = () => {
      const current = readStoredUser();
      if (["admin", "staff"].includes(current?.role) && String(current?.id) === String(profileUserId.current)) {
        setUser(current);
        setName(current.name);
      }
    };
    window.addEventListener("userChanged", refreshUser);
    return () => {
      active = false;
      window.removeEventListener("userChanged", refreshUser);
    };
  }, []);

  const selectLanguage = (nextLanguage) => {
    localStorage.setItem("lang", nextLanguage);
    setLang(nextLanguage);
  };

  const saveName = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { data } = await axios.put("/me/workspace-profile", { name });
      setUser(data.user);
      setName(data.user.name);
      storeUpdatedUser(data.user);
      setMessage("profileUpdated");
      setPanel(null);
    } catch (failure) {
      setError(failure.response?.status === 422 ? "invalidName" : "saveFailed");
    } finally {
      setBusy(false);
    }
  };

  const savePassword = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await axios.put("/me/workspace-profile/password", passwords);
      setPasswords({ current_password: "", password: "", password_confirmation: "" });
      setMessage("passwordUpdated");
      setPanel(null);
    } catch (failure) {
      const code = failure.response?.data?.code;
      setError(["incorrectPassword", "samePassword", "invalidPassword"].includes(code) ? code : "passwordFailed");
    } finally {
      setBusy(false);
    }
  };

  if (!user) return <main className="my-profile profile-dashboard staff-profile"><p role="status">{error ? s[error] : t.loading}</p></main>;

  const memberSince = user.created_at ? new Intl.DateTimeFormat(lang === "KH" ? "km-KH" : lang === "CN" ? "zh-CN" : "en-US", { dateStyle: "medium" }).format(new Date(user.created_at)) : "-";

  return (
    <main className="my-profile profile-dashboard staff-profile">
      <header className="profile-dashboard-header">
        <button type="button" aria-label={t.back} onClick={() => navigate(-1)}><i className="bi bi-arrow-left" aria-hidden="true" /></button>
        <h1>{t.myProfileText.title}</h1>
      </header>

      <section className="my-profile-card profile-dashboard-summary">
        <button type="button" className="profile-dashboard-avatar" aria-label={s.changePhoto} onClick={() => setPhotoOpen(true)}>
          <UserAvatar user={user} className="my-profile-avatar" /><i className="bi bi-camera" aria-hidden="true" />
        </button>
        <div className="profile-dashboard-identity">
          <h2>{user.name}</h2>
          <p className="profile-email-line"><span>{user.email}</span>{user.email_verified_at && <VerifiedEmailIndicator label={s.emailVerified} />}</p>
          <span className="staff-profile-badge">{t[user.role] || user.role}</span>
        </div>
        <button ref={editTrigger} type="button" className="account-primary profile-dashboard-edit" onClick={() => { setError(""); setMessage(""); setPanel("edit"); }}>{s.editProfile}</button>
      </section>

      <section className="my-profile-card my-profile-preferences profile-inline-settings" aria-labelledby="staff-settings-title">
        <h2 id="staff-settings-title">{s.settings}</h2>
        <div className="my-profile-preference-grid">
          <div className="my-profile-preference-row"><div className="my-profile-preference-label"><i className="bi bi-circle-half" aria-hidden="true" /><span>{t.themeLabel}</span></div><div className="my-profile-segmented" role="group" aria-label={t.themeLabel}>{themeOptions.map((option) => <button key={option.value} type="button" className={themePreference === option.value ? "is-active" : ""} aria-pressed={themePreference === option.value} onClick={() => setThemePreference(option.value)}><i className={`bi ${option.icon}`} aria-hidden="true" /><span>{t[option.labelKey]}</span></button>)}</div></div>
          <div className="my-profile-preference-row"><div className="my-profile-preference-label"><i className="bi bi-translate" aria-hidden="true" /><span>{t.language}</span></div><div className="my-profile-segmented my-profile-language-options" role="group" aria-label={t.language}>{languageOptions.map((option) => <button key={option.value} type="button" className={lang === option.value ? "is-active" : ""} aria-pressed={lang === option.value} onClick={() => selectLanguage(option.value)}><img src={option.flag} alt="" width="18" height="12" /><span><strong>{option.value}</strong></span></button>)}</div></div>
          <div className="my-profile-preference-row my-profile-sound-row"><div className="my-profile-preference-label"><i className="bi bi-volume-up" aria-hidden="true" /><span>{t.sound}</span></div><SoundToggle t={t} mode="segmented" className="my-profile-segmented my-profile-sound-options" /></div>
        </div>
      </section>

      <div className="profile-dashboard-menu">
        <button ref={passwordTrigger} type="button" className="profile-dashboard-row" onClick={() => { setError(""); setMessage(""); setPanel("password"); }}><i className="bi bi-shield-lock" aria-hidden="true" /><span><strong>{s.security}</strong><small>{s.changePassword}</small></span><i className="bi bi-chevron-right" aria-hidden="true" /></button>
      </div>

      {message && <p className="staff-profile-message" role="status">{s[message]}</p>}
      <section className="profile-dashboard-information" aria-labelledby="staff-account-title"><h2 id="staff-account-title">{s.accountInformation}</h2><p>{s.email}: {user.email}</p><p>{s.role}: {t[user.role] || user.role}</p><p>{s.memberSince}: {memberSince}</p></section>

      {panel === "edit" && <ProfileActionModal title={s.editProfile} closeLabel={t.close} busy={busy} returnFocus={() => editTrigger.current} onClose={() => !busy && setPanel(null)}><form className="staff-profile-form" onSubmit={saveName}><label htmlFor="staff-profile-name">{s.name}</label><input id="staff-profile-name" value={name} maxLength={255} autoComplete="name" disabled={busy} onChange={(event) => setName(event.target.value)} required />{error && <p className="account-error" role="alert">{s[error]}</p>}<button className="account-primary" type="submit" disabled={busy}>{busy ? s.saving : s.save}</button></form></ProfileActionModal>}

      {panel === "password" && <ProfileActionModal title={s.changePassword} closeLabel={t.close} busy={busy} returnFocus={() => passwordTrigger.current} onClose={() => !busy && setPanel(null)}><form className="staff-profile-form" onSubmit={savePassword}><label htmlFor="staff-current-password">{s.currentPassword}</label><input id="staff-current-password" type="password" autoComplete="current-password" maxLength={4096} value={passwords.current_password} disabled={busy} onChange={(event) => setPasswords({ ...passwords, current_password: event.target.value })} required /><label htmlFor="staff-new-password">{s.newPassword}</label><input id="staff-new-password" type="password" autoComplete="new-password" minLength={8} maxLength={4096} value={passwords.password} disabled={busy} onChange={(event) => setPasswords({ ...passwords, password: event.target.value })} required /><label htmlFor="staff-confirm-password">{s.confirmPassword}</label><input id="staff-confirm-password" type="password" autoComplete="new-password" minLength={8} maxLength={4096} value={passwords.password_confirmation} disabled={busy} onChange={(event) => setPasswords({ ...passwords, password_confirmation: event.target.value })} required />{error && <p className="account-error" role="alert">{s[error]}</p>}<button className="account-primary" type="submit" disabled={busy}>{busy ? s.saving : s.savePassword}</button></form></ProfileActionModal>}

      {photoOpen && <ProfilePhotoDialog context="admin" user={user} t={t} onClose={() => setPhotoOpen(false)} />}
    </main>
  );
}
