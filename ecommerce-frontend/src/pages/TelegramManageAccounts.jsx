import { useEffect, useRef, useState } from 'react';
import { useTelegramTheme } from "../context/telegramTheme";
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useTelegramLanguage } from '../context/useTelegramLanguage';
import { verifyTelegramSession, invalidateTelegramSessionIfCurrent } from '../utils/telegramSession';
import { accountSwitchSession, isAccountSwitchSession } from '../utils/telegramAccountSwitch';
import { canNavigateAfterDisconnect, disconnectRejection, disconnectTelegramAccount, readLinkedAccounts } from '../utils/telegramAccountDisconnect';
import { safeTelegramRead, subscribeTelegramEvent } from '../utils/telegramBridge';
import TelegramLanguageSelector from '../components/TelegramLanguageSelector';
import './telegram-mini-app.css';

const createApi = () => axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });

export default function TelegramManageAccounts() {
  const { t } = useTelegramLanguage();
  const navigate = useNavigate();
  const [result, setResult] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [target, setTarget] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const { theme } = useTelegramTheme();
  const busy = useRef(false);
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  useEffect(() => {
    let active = true;
    let session;
    const controller = new AbortController();
    const changed = () => {
      if (active && session && !isAccountSwitchSession(session)) {
        controller.abort(); setTarget(null); setResult({ status: 'signin' });
      }
    };
    window.addEventListener('userChanged', changed);
    window.addEventListener('storage', changed);
    const stop = subscribeTelegramEvent(safeTelegramRead(() => window.Telegram?.WebApp), 'activated', changed);
    (async () => {
      try {
        const api = createApi();
        const token = await verifyTelegramSession(api);
        if (!active) return;
        session = accountSwitchSession();
        if (session.token !== token || !isAccountSwitchSession(session)) { setResult({ status: 'signin' }); return; }
        const { data } = await api.post('/telegram-mini-app/linked-accounts', { init_data: session.launch },
          { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
        if (active && isAccountSwitchSession(session)) setResult({ status: 'ready', ...readLinkedAccounts(data), session });
      } catch (error) {
        if (!active) return;
        if (session && !isAccountSwitchSession(session)) { setResult({ status: 'signin' }); return; }
        const message = disconnectRejection(error);
        if (message === 'telegramManageReopen') setResult({ status: 'reopen' });
        else if (!session || error.response?.status === 401) {
          if (session) invalidateTelegramSessionIfCurrent(session.token);
          setResult({ status: 'signin' });
        } else setResult({ status: 'error' });
      }
    })();
    return () => { active = false; controller.abort(); stop(); window.removeEventListener('userChanged', changed); window.removeEventListener('storage', changed); };
  }, [attempt]);
  const refresh = () => { setTarget(null); setConfirming(false); setResult({ status: 'loading' }); setAttempt(value => value + 1); };
  const disconnect = async () => {
    if (busy.current || !target || !confirming) return;
    if (!isAccountSwitchSession(result.session)) { setTarget(null); setResult({ status: 'signin' }); return; }
    busy.current = true; setPending(true); setNotice('');
    const session = result.session;
    const outcome = await disconnectTelegramAccount(createApi(), session, target, recovery => {
      if (canNavigateAfterDisconnect(recovery)) navigate('/telegram-app', { replace: true, state: null });
    });
    busy.current = false;
    // Security cleanup runs even if the page was left; never navigate over a
    // newer session, or let a late list/disconnect response overwrite it.
    if (outcome.kind !== 'recover' && alive.current) {
      setPending(false); setTarget(null); setConfirming(false);
      if (!isAccountSwitchSession(session) || outcome.kind === 'stale') setResult({ status: 'signin' });
      else if (outcome.kind === 'disconnected') { setNotice('telegramManageSuccess'); refresh(); }
      else if (outcome.kind === 'uncertain') { setNotice('telegramManageUncertain'); setResult({ status: 'reconcile', session }); }
      else if (outcome.message === 'telegramManageReopen') setResult({ status: 'reopen' });
      else setNotice(outcome.message);
    }
  };
  return <main className="telegram-mini-app" data-telegram-theme={theme}>
    <section className="telegram-mini-app__card" aria-labelledby="telegram-manage-title" aria-busy={pending}>
      <TelegramLanguageSelector />
      <h1 id="telegram-manage-title">{t.telegramManageTitle}</h1>
      {pending ? <button type="button" className="telegram-mini-app__login-button" disabled>{t.telegramManageDisconnecting}</button> : <div className="telegram-mini-app__entry-state">
        {result.status === 'loading' && <p role="status">{t.loading}</p>}
        {result.status === 'signin' && <><p role="alert">{t.bbsSignInAgain}</p><Link to="/telegram-app">{t.returnToMiniApp}</Link></>}
        {result.status === 'reopen' && <section className="telegram-mini-app__security-notice" role="status" aria-labelledby="telegram-manage-security-title">
          <i className="bi bi-shield-lock" aria-hidden="true" />
          <h3 id="telegram-manage-security-title">{t.telegramSwitchSecurityTitle}</h3>
          <p>{t.telegramManageReopen}</p>
        </section>}
        {result.status === 'error' && <><p role="alert">{t.telegramSwitchLoadFailed}</p><button onClick={refresh}>{t.retry}</button></>}
        {result.status === 'reconcile' && <button className="telegram-mini-app__browse-link" onClick={refresh}>{t.telegramManageRefresh}</button>}
        {result.status === 'ready' && (target ? <section aria-labelledby="telegram-manage-selected">
          <h2 id="telegram-manage-selected">{target.name}</h2><p>{target.email}</p>
          {confirming ? <>
            <h3>{t.telegramManageConfirm}</h3>
            <p>{t.telegramManageAccessOnly}</p><p>{t.telegramManageDataRemains}</p>
            <p>{target.is_current ? t.telegramManageAllDevices : t.telegramAddStay}</p>
            <button className="telegram-mini-app__browse-link" onClick={() => { setTarget(null); setConfirming(false); }}>{t.cancel}</button>
            <button className="telegram-mini-app__login-button" onClick={disconnect}>{target.is_current ? t.telegramManageDisconnectSignOut : t.telegramManageDisconnectAccount}</button>
          </> : <>
            <button className="telegram-mini-app__login-button" onClick={() => setConfirming(true)}>{t.telegramManageDisconnect}</button>
            <button className="telegram-mini-app__browse-link" onClick={() => setTarget(null)}>{t.cancel}</button>
          </>}
        </section> : <>
          <p>{t.telegramManageSubtitle}</p>
          {result.accounts.map(account => <button key={account.link_id} type="button" className="telegram-mini-app__browse-link telegram-mini-app__account-choice"
            onClick={() => { setTarget(account); setConfirming(false); setNotice(''); }}>
            <strong>{account.name}</strong>{' '}<span>{account.email}</span>{account.is_current && <span> — {t.telegramManageCurrent}</span>}
          </button>)}
        </>)}
        {notice && <p role={notice === 'telegramManageSuccess' ? 'status' : 'alert'}>{t[notice]}</p>}
        <Link className={`telegram-mini-app__browse-link${result.status === 'reopen' ? ' telegram-mini-app__security-back' : ''}`} to="/telegram-app/shop">{result.status === 'reopen' && <i className="bi bi-arrow-left" aria-hidden="true" />}{t.back}</Link>
      </div>}
    </section>
  </main>;
}
