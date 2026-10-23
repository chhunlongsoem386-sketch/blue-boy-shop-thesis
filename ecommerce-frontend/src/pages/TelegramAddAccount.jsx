import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { useTelegramLanguage } from '../context/useTelegramLanguage';
import TelegramRegistrationLayout from '../components/TelegramRegistrationLayout';
import TelegramGoogleLink from '../components/TelegramGoogleLink';
import { clearTelegramGooglePending } from '../utils/telegramGoogleLink';
import { safeTelegramRead } from '../utils/telegramBridge';
import { registrationApi, validRegistrationEmail } from '../utils/telegramRegistration';
import { connectTelegramAccount, safeLinkErrors } from '../utils/telegramAccountLink';
import './telegram-add-account.css';

export default function TelegramAddAccount({ existing = false }) {
  const { t } = useTelegramLanguage();
  const context = useOutletContext();
  const navigate = useNavigate();
  const { session, isCurrent, verifyCurrent, verifiedEmail } = context;
  const [success, setSuccess] = useState(false);
  const [googleProcessing, setGoogleProcessing] = useState(false);
  const [email, setEmail] = useState(() => existing ? verifiedEmail.current : '');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    if (existing) verifiedEmail.current = '';
    return () => { alive.current = false; };
  }, [existing, verifiedEmail]);
  const added = () => { if (alive.current && isCurrent()) setSuccess(true); };
  const googleAdded = () => {
    if (alive.current && isCurrent()) navigate('/telegram-app/shop', { replace: true });
  };
  const submit = async event => {
    event.preventDefault();
    if (busy.current) return;
    if (!validRegistrationEmail(email.trim()) || !password || password.length > 4096) {
      setPassword(''); setError('telegramLinkInvalidInput'); return;
    }
    busy.current = true; setPending(true); setError('');
    try {
      if (!await verifyCurrent() || !alive.current || !isCurrent()) return;
      const { data } = await connectTelegramAccount(registrationApi(), session.launch, email, password);
      if (!alive.current || !isCurrent()) return;
      if (data?.linked !== true) throw new Error('Unexpected connection response');
      added();
    } catch (failure) {
      if (!alive.current || !isCurrent()) return;
      // This public endpoint's 401 is a password/launch failure, not A's bearer.
      setError(failure.response?.status === 429 ? 'rateLimited' : safeLinkErrors.get(failure.response?.data?.message) || 'telegramAddFailed');
    } finally {
      busy.current = false;
      if (alive.current) { setPassword(''); setPending(false); }
    }
  };
  return <TelegramRegistrationLayout addExistingAccount={existing && !success} addAccountHub={!existing && !success} success={success} title={success ? t.telegramAccountConnected : existing ? t.telegramConnectExistingAccount : t.telegramAddAccount}>
    {success ? <>
      <p role="status">{t.telegramAddConnected}</p><p>{t.telegramAddStay}</p>
      <p className="telegram-mini-app__connected-status-note"><i className="bi bi-telegram" aria-hidden="true" /><i className="bi bi-check-circle-fill" aria-hidden="true" /><span>{t.telegramSignInAvailable}</span></p>
      <Link className="telegram-mini-app__browse-link telegram-mini-app__success-primary" to="/telegram-app/shop"><i className="bi bi-bag" aria-hidden="true" /><span>{t.backToShop}</span></Link>
      <Link className="telegram-mini-app__browse-link telegram-mini-app__success-secondary" to="/telegram-app/switch-account"><i className="bi bi-arrow-left-right" aria-hidden="true" /><span>{t.telegramSwitchAccount}</span></Link>
    </> : <>
      <p id={existing ? "telegram-add-existing-notice" : undefined} className={!existing ? "telegram-add-hub__notice" : undefined}>{!existing && <i className="bi bi-shield-check" aria-hidden="true" />}<span>{t.telegramAddStay}</span></p>
      {existing ? error === 'telegramSessionUnverified' ? <p role="alert">{t.telegramAddReopen}</p> : <form className="telegram-mini-app__link-form" onSubmit={submit} aria-label={t.telegramConnectExistingAccount} aria-describedby="telegram-add-existing-notice" aria-busy={pending}>
        <div className="telegram-mini-app__connect-field">
          <label htmlFor="telegram-add-email">{t.email}</label>
          <div className="telegram-mini-app__connect-input">
            <i className="bi bi-envelope" aria-hidden="true" />
            <input id="telegram-add-email" type="email" autoComplete="email" autoCapitalize="none" maxLength={255} required disabled={pending} value={email} onChange={event => setEmail(event.target.value)} />
          </div>
        </div>
        <div className="telegram-mini-app__connect-field">
          <label htmlFor="telegram-add-password">{t.password}</label>
          <div className="telegram-mini-app__connect-input">
            <i className="bi bi-lock" aria-hidden="true" />
            <input id="telegram-add-password" type="password" autoComplete="current-password" maxLength={4096} required disabled={pending} value={password} onChange={event => setPassword(event.target.value)} />
          </div>
        </div>
        {error && <p className="telegram-mini-app__connect-error" role="alert">{error === 'rateLimited' ? t.emailChange.limited : t[error]}</p>}
        <button className="telegram-mini-app__connect-submit" type="submit" disabled={pending}><i className="bi bi-arrow-right" aria-hidden="true" /><span>{pending ? t.telegramLinking : t.telegramConnectAccountAction}</span></button>
        <p className="telegram-mini-app__connect-trust"><i className="bi bi-shield-check" aria-hidden="true" /><span>{t.telegramSecureAccountConnection}</span></p>
      </form> : <>
        <p>{t.telegramAddChoose}</p>
        <TelegramGoogleLink choiceCard mode="add-account" webApp={safeTelegramRead(() => window.Telegram?.WebApp)} verifiedLaunch={session.launch}
          beforeRequest={verifyCurrent} isCurrentSession={isCurrent} onAccountAdded={googleAdded} onProcessingChange={setGoogleProcessing} />
        {!googleProcessing && <>
        <Link className="telegram-add-hub__choice" onClick={() => clearTelegramGooglePending()} to="/telegram-app/accounts/add/existing" aria-labelledby="telegram-add-existing-title" aria-describedby="telegram-add-existing-help">
          <i className="bi bi-person-check" aria-hidden="true" /><span className="telegram-add-hub__choice-text"><strong id="telegram-add-existing-title">{t.telegramConnectExistingAccount}</strong><span id="telegram-add-existing-help">{t.telegramAddExistingHelp}</span></span><i className="bi bi-chevron-right" aria-hidden="true" />
        </Link>
        <Link className="telegram-add-hub__choice" onClick={() => clearTelegramGooglePending()} to="/telegram-app/accounts/add/register" aria-labelledby="telegram-add-create-title" aria-describedby="telegram-add-create-help">
          <i className="bi bi-person-plus" aria-hidden="true" /><span className="telegram-add-hub__choice-text"><strong id="telegram-add-create-title">{t.createAccountTitle}</strong><span id="telegram-add-create-help">{t.telegramAddCreateHelp}</span></span><i className="bi bi-chevron-right" aria-hidden="true" />
        </Link>
        </>}
      </>}
      {!googleProcessing && <Link className="telegram-mini-app__browse-link telegram-mini-app__connect-back" onClick={() => clearTelegramGooglePending()} to={existing ? '/telegram-app/accounts/add' : '/telegram-app/shop'}><i className="bi bi-arrow-left" aria-hidden="true" />{t.back}</Link>}
    </>}
  </TelegramRegistrationLayout>;
}
