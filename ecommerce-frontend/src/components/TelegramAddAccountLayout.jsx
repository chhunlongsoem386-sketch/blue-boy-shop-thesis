import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import axios from 'axios';
import { useTelegramLanguage } from '../context/useTelegramLanguage';
import { accountSwitchSession, isAccountSwitchSession } from '../utils/telegramAccountSwitch';
import { getTelegramSessionUser, invalidateTelegramSessionIfCurrent, verifyTelegramSession } from '../utils/telegramSession';
import { safeTelegramRead, subscribeTelegramEvent } from '../utils/telegramBridge';
import TelegramRegistrationLayout from './TelegramRegistrationLayout';

// This context observes A; it never installs a token or selects another account.
export default function TelegramAddAccountLayout() {
  const { t } = useTelegramLanguage();
  const [status, setStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  const [verifiedSession, setVerifiedSession] = useState(null);
  const session = useRef(null);
  const alive = useRef(false);
  const verifiedEmail = useRef('');
  const isCurrent = useCallback(() => alive.current && isAccountSwitchSession(session.current) && Boolean(getTelegramSessionUser()), []);
  const verifyCurrent = useCallback(async () => {
    const captured = session.current;
    if (!isCurrent()) { if (alive.current) setStatus('signin'); return false; }
    try {
      const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
      const { data } = await api.get('/me', { headers: { Authorization: `Bearer ${captured.token}` } });
      if (!isCurrent()) { if (alive.current) setStatus('signin'); return false; }
      const user = getTelegramSessionUser();
      if (data?.role !== 'customer' || String(data.id) !== String(user.id) || data.email !== user.email) {
        invalidateTelegramSessionIfCurrent(captured.token); setStatus('signin'); return false;
      }
      return true;
    } catch (failure) {
      if (!alive.current) return false;
      if (failure.response?.status === 401 && isAccountSwitchSession(captured)) invalidateTelegramSessionIfCurrent(captured.token);
      setStatus(!isCurrent() ? 'signin' : 'error');
      return false;
    }
  }, [isCurrent]);
  useEffect(() => {
    alive.current = true;
    let active = true;
    const changed = () => { if (session.current && !isCurrent()) setStatus('signin'); };
    window.addEventListener('userChanged', changed);
    window.addEventListener('storage', changed);
    const stop = subscribeTelegramEvent(safeTelegramRead(() => window.Telegram?.WebApp), 'activated', () => {
      if (session.current) void verifyCurrent();
    });
    (async () => {
      try {
        const api = axios.create({ baseURL: axios.defaults.baseURL, headers: { Authorization: null }, timeout: 15000 });
        const token = await verifyTelegramSession(api);
        if (!active) return;
        session.current = accountSwitchSession();
        setVerifiedSession(session.current);
        if (token !== session.current.token || !isCurrent()) { setStatus('signin'); return; }
        if (await verifyCurrent() && active) setStatus('ready');
      } catch {
        if (active) setStatus(getTelegramSessionUser() ? 'error' : 'signin');
      }
    })();
    return () => { active = false; alive.current = false; stop(); window.removeEventListener('userChanged', changed); window.removeEventListener('storage', changed); };
  }, [attempt, isCurrent, verifyCurrent]);
  if (status === 'ready') return <Outlet context={{ session: verifiedSession, isCurrent, verifyCurrent, verifiedEmail }} />;
  return <TelegramRegistrationLayout title={t.telegramAddAccount}>
    {status === 'loading' ? <p role="status">{t.loading}</p> : status === 'signin' ? <>
      <p role="alert">{t.bbsSignInAgain}</p><Link to="/telegram-app">{t.returnToMiniApp}</Link>
    </> : <><p role="alert">{t.telegramAddFailed}</p><button onClick={() => { setStatus('loading'); setAttempt(value => value + 1); }}>{t.retry}</button></>}
  </TelegramRegistrationLayout>;
}
