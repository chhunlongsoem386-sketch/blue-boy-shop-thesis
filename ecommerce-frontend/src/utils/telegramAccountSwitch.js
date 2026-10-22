import { safeLocalStorageGet } from './safeStorage';
import { safeTelegramRead } from './telegramBridge';
import { beginTelegramAccountTransition, getTelegramSessionGeneration, invalidateTelegramSessionIfCurrent, installVerifiedTelegramSession } from './telegramSession';
import { clearTelegramCheckoutDraft } from './telegramCheckoutDraft';

export const currentSwitchLaunch = () => safeTelegramRead(() => window.Telegram?.WebApp?.initData);
export const accountSwitchSession = () => ({ token: safeLocalStorageGet('token'), launch: currentSwitchLaunch(), generation: getTelegramSessionGeneration() });
export const isAccountSwitchSession = session => Boolean(session?.token && session.launch)
  && session.token === safeLocalStorageGet('token') && session.launch === currentSwitchLaunch()
  && session.generation === getTelegramSessionGeneration();
const validAccount = account => account && typeof account.link_id === 'string' && /^[A-Za-z0-9]{64}$/.test(account.link_id)
  && typeof account.name === 'string' && typeof account.email === 'string' && Boolean(account.email);
export function readSwitchAccounts(data) {
  if (!validAccount(data?.current_account) || !Array.isArray(data.accounts)) throw new Error('Invalid accounts');
  const seen = new Set();
  const accounts = data.accounts.map(account => {
    if (!validAccount(account) || typeof account.is_current !== 'boolean' || seen.has(account.link_id)
      || account.is_current !== (account.link_id === data.current_account.link_id)) throw new Error('Invalid accounts');
    seen.add(account.link_id);
    return { link_id: account.link_id, name: account.name, email: account.email, is_current: account.is_current };
  });
  return { current_account: { link_id: data.current_account.link_id, name: data.current_account.name, email: data.current_account.email }, accounts };
}

const definiteFailure = error => {
  const { status, data } = error.response || {};
  if (status === 401 && data?.code === 'telegram_session_unverified') return 'telegramSwitchReopen';
  if (status === 403 && ['telegram_account_selection_invalid', 'telegram_account_mismatch', 'telegram_session_unavailable'].includes(data?.code)) return 'telegramSwitchRejected';
  if (status === 422 && data?.code === 'telegram_account_request_invalid') return 'telegramSwitchRejected';
  if (status === 429) return 'telegramSwitchLimited';
  return null;
};

export async function switchTelegramAccount(api, session, currentAccount, target) {
  if (!isAccountSwitchSession(session)) return { kind: 'stale' };
  let finish;
  try { finish = beginTelegramAccountTransition(); }
  catch { return { kind: 'rejected', message: 'telegramSwitchBusy' }; }
  let ownedToken = session.token, generation = session.generation, rotated = false;
  const current = token => currentSwitchLaunch() === session.launch && safeLocalStorageGet('token') === token
    && getTelegramSessionGeneration() === generation;
  try {
    const { data } = await api.post('/telegram-mini-app/switch-account', { init_data: session.launch, link_id: target.link_id },
      { headers: { Authorization: `Bearer ${session.token}` } });
    if (!current(session.token)) {
      if (safeLocalStorageGet('token') === ownedToken && getTelegramSessionGeneration() === generation) {
        clearTelegramCheckoutDraft(); invalidateTelegramSessionIfCurrent(ownedToken);
        return { kind: 'recover' };
      }
      return { kind: 'stale' };
    }
    if (data?.switched === false && validAccount(data.account) && data.account.link_id === currentAccount.link_id) return { kind: 'noop' };
    if (data?.switched !== true || !validAccount(data.account) || data.account.link_id !== target.link_id
      || data.account.email !== target.email || typeof data.token !== 'string' || !data.token || data.token === session.token) throw new Error('Uncertain switch');
    rotated = true;
    clearTelegramCheckoutDraft();
    invalidateTelegramSessionIfCurrent(session.token);
    generation = getTelegramSessionGeneration();
    ownedToken = data.token;
    await installVerifiedTelegramSession(api, data, target, session.launch, current);
    return { kind: 'switched' };
  } catch (error) {
    if (!rotated && current(session.token)) {
      const message = definiteFailure(error);
      if (message) return { kind: 'rejected', message };
    }
    // A may already be consumed. Never retry, restore A, or disturb a newer session.
    const token = safeLocalStorageGet('token');
    if (token && (token !== ownedToken || getTelegramSessionGeneration() !== generation)) return { kind: 'stale' };
    clearTelegramCheckoutDraft();
    if (token) invalidateTelegramSessionIfCurrent(token);
    return { kind: 'recover' };
  } finally { finish(); }
}
