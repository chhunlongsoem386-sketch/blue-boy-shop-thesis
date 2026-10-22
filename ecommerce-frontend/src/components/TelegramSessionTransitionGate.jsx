import { useSyncExternalStore } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { isTelegramSessionChanging } from '../utils/telegramSession';
import { safeTelegramRead } from '../utils/telegramBridge';
import { useTelegramLanguage } from '../context/useTelegramLanguage';
const subscribe = listener => { window.addEventListener('userChanged', listener); return () => window.removeEventListener('userChanged', listener); };
export default function TelegramSessionTransitionGate() {
  const changing = useSyncExternalStore(subscribe, isTelegramSessionChanging);
  const location = useLocation();
  const { t } = useTelegramLanguage();
  if (!changing || ['/telegram-app/switch-account', '/telegram-app/accounts/manage'].includes(location.pathname)) return <Outlet />;
  return <main className="telegram-mini-app" data-telegram-theme={safeTelegramRead(() => window.Telegram.WebApp.colorScheme, 'light')}>
    <p role="status">{t.telegramSwitchingAccount}</p>
  </main>;
}
