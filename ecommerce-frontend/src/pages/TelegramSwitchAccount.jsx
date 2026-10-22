import { useEffect, useRef, useState } from 'react';
import { useTelegramTheme } from "../context/telegramTheme";
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useTelegramLanguage } from '../context/useTelegramLanguage';
import { verifyTelegramSession, hasPendingTelegramMutation, invalidateTelegramSessionIfCurrent } from '../utils/telegramSession';
import { accountSwitchSession, isAccountSwitchSession, readSwitchAccounts, switchTelegramAccount } from '../utils/telegramAccountSwitch';
import TelegramLanguageSelector from '../components/TelegramLanguageSelector';
import './telegram-mini-app.css';
import './telegram-switch-account.css';

function AccountDetails({ account, current = false, badge }) {
  return <>
    <i className={`bi bi-${current ? 'person-check' : 'person'}`} aria-hidden="true" />
    <span className="telegram-switch__identity"><strong>{account.name}</strong>{' '}<span title={account.email}>{account.email}</span></span>
    {badge && <span className="telegram-switch__badge">{badge}</span>}
  </>;
}

export default function TelegramSwitchAccount() {
  const { t } = useTelegramLanguage();
  const navigate = useNavigate();
  const [result, setResult] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [target, setTarget] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const alive = useRef(false);
  const { theme } = useTelegramTheme();
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    let session;
    const changed = () => {
      if (active && !busy.current && session && !isAccountSwitchSession(session)) {
        controller.abort(); setResult({ status: 'signin' }); setTarget(null);
      }
    };
    window.addEventListener('userChanged', changed);
    window.addEventListener('storage', changed);
    const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
    (async () => {
      try {
        const token = await verifyTelegramSession(api);
        if (!active) return;
        session = accountSwitchSession();
        if (token !== session.token || !isAccountSwitchSession(session)) throw new Error('Session changed');
        const { data } = await api.post('/telegram-mini-app/accounts', { init_data: session.launch },
          { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
        if (active) setResult(isAccountSwitchSession(session) ? { status: 'ready', ...readSwitchAccounts(data), session } : { status: 'signin' });
      } catch (failure) {
        if (!active) return;
        if (failure.response?.status === 401 && failure.response?.data?.code === 'telegram_session_unverified') setResult({ status: 'reopen' });
        else if (!session || !isAccountSwitchSession(session) || failure.response?.status === 401) {
          if (session && failure.response?.status === 401) invalidateTelegramSessionIfCurrent(session.token);
          setResult({ status: 'signin' });
        } else setResult({ status: 'error' });
      }
    })();
    return () => { active = false; controller.abort(); window.removeEventListener('userChanged', changed); window.removeEventListener('storage', changed); };
  }, [attempt]);

  const confirm = async () => {
    if (busy.current || !target) return;
    if (!isAccountSwitchSession(result.session)) { setResult({ status: 'signin' }); return; }
    if (hasPendingTelegramMutation()) { setError('telegramSwitchBusy'); return; }
    busy.current = true; setPending(true); setError('');
    const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
    const outcome = await switchTelegramAccount(api, result.session, result.current_account, target);
    busy.current = false;
    if (outcome.kind === 'switched' || outcome.kind === 'noop') navigate('/telegram-app/shop', { replace: true, state: null });
    else if (outcome.kind === 'recover') navigate('/telegram-app', { replace: true, state: { telegramSwitchRecovery: true } });
    else if (alive.current) {
      setPending(false); setTarget(null);
      if (outcome.kind === 'stale') setResult({ status: 'signin' });
      else if (outcome.message === 'telegramSwitchReopen') setResult({ status: 'reopen' });
      else setError(outcome.message);
    }
  };
  const others = result.accounts?.filter(account => !account.is_current) || [];
  return <main className="telegram-mini-app telegram-switch" data-telegram-theme={theme}>
    <section className="telegram-mini-app__card" aria-labelledby="telegram-switch-title">
      <TelegramLanguageSelector />
      <img className="telegram-mini-app__logo" src="/images/profile.jpg" alt="" width="48" height="48" />
      <h1>{t.blueBoyShop}</h1>
      <div className="telegram-mini-app__connect telegram-switch__content">
        <header className="telegram-mini-app__connect-heading">
          <h2 id="telegram-switch-title">{t.telegramSwitchTitle}</h2>
          {!target && !pending && <p>{t.telegramSwitchHelp}</p>}
        </header>
        {pending ? <p className="telegram-switch__pending" role="status"><i className="bi bi-arrow-left-right" aria-hidden="true" />{t.telegramSwitchingAccount}</p> : <>
          {result.status === 'loading' && <p role="status">{t.loading}</p>}
          {result.status === 'signin' && <><p className="telegram-mini-app__connect-error" role="alert">{t.bbsSignInAgain}</p><Link className="telegram-mini-app__browse-link telegram-mini-app__connect-back" to="/telegram-app">{t.returnToMiniApp}</Link></>}
          {result.status === 'reopen' && <section className="telegram-switch__security" role="status" aria-labelledby="telegram-switch-security-title">
            <i className="bi bi-shield-lock" aria-hidden="true" />
            <h3 id="telegram-switch-security-title">{t.telegramSwitchSecurityTitle}</h3>
            <p>{t.telegramSwitchReopen}</p>
          </section>}
          {result.status === 'error' && <><p className="telegram-mini-app__connect-error" role="alert">{t.telegramSwitchLoadFailed}</p><button className="telegram-mini-app__browse-link telegram-mini-app__connect-back" onClick={() => { setResult({ status: 'loading' }); setAttempt(value => value + 1); }}>{t.retry}</button></>}
          {result.status === 'ready' && (target ? <section className="telegram-switch__confirmation" aria-labelledby="telegram-switch-confirm-title">
            <h3 id="telegram-switch-confirm-title">{t.telegramSwitchConfirm}</h3>
            <p>{t.telegramSwitchSessionHelp}</p>
            <section className="telegram-switch__group" aria-labelledby="telegram-switch-from-title">
              <h4 id="telegram-switch-from-title">{t.telegramSwitchCurrent}</h4>
              <div className="telegram-switch__row telegram-switch__current"><AccountDetails account={result.current_account} current /></div>
            </section>
            <i className="bi bi-arrow-down telegram-switch__direction" aria-hidden="true" />
            <section className="telegram-switch__group" aria-labelledby="telegram-switch-to-title">
              <h4 id="telegram-switch-to-title">{t.telegramSwitchTarget}</h4>
              <div className="telegram-switch__row"><AccountDetails account={target} current /></div>
            </section>
            <button type="button" className="telegram-mini-app__login-button telegram-mini-app__connect-submit" onClick={confirm}><i className="bi bi-arrow-left-right" aria-hidden="true" /><span>{t.telegramSwitchAccount}</span></button>
            <button type="button" className="telegram-mini-app__browse-link telegram-mini-app__connect-back" onClick={() => setTarget(null)}><i className="bi bi-arrow-left" aria-hidden="true" />{t.cancel}</button>
          </section> : <>
            <section className="telegram-switch__group" aria-labelledby="telegram-switch-current-title">
              <h3 id="telegram-switch-current-title">{t.telegramSwitchCurrent}</h3>
              <div className="telegram-switch__row telegram-switch__current"><AccountDetails account={result.current_account} current badge={t.telegramManageCurrent} /></div>
            </section>
            <section className="telegram-switch__group" aria-labelledby="telegram-switch-others-title">
              <h3 id="telegram-switch-others-title">{t.telegramSwitchOthers}</h3>
              {others.length ? others.map(account => <button key={account.link_id} type="button"
                className="telegram-switch__row telegram-switch__choice" onClick={() => { setError(''); setTarget(account); }}>
                <AccountDetails account={account} /><i className="bi bi-chevron-right" aria-hidden="true" />
              </button>) : <div className="telegram-switch__empty"><i className="bi bi-person" aria-hidden="true" /><p>{t.telegramSwitchNone}</p><p>{t.telegramSwitchEmptyHelp}</p></div>}
            </section>
          </>)}
          {error && <p className="telegram-mini-app__connect-error" role="alert">{t[error]}</p>}
          {!(result.status === 'ready' && target) && <Link className="telegram-mini-app__browse-link telegram-mini-app__connect-back" to="/telegram-app/shop"><i className="bi bi-arrow-left" aria-hidden="true" />{t.back}</Link>}
        </>}
      </div>
    </section>
  </main>;
}
