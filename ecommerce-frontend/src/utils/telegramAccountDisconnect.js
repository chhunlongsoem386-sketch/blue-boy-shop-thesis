import { safeLocalStorageGet } from './safeStorage';
import { accountSwitchSession, currentSwitchLaunch, isAccountSwitchSession, readSwitchAccounts } from './telegramAccountSwitch';
import { beginTelegramAccountTransition, getTelegramSessionGeneration, invalidateTelegramSessionIfCurrent } from './telegramSession';
import { clearTelegramCheckoutDraft } from './telegramCheckoutDraft';
import { readTelegramGooglePending, clearTelegramGooglePending } from './telegramGoogleLink';

// The wire shape is shared, but management always fetches /linked-accounts.
export function readLinkedAccounts(data) {
  const result = readSwitchAccounts(data);
  if (result.accounts.filter(account => account.is_current).length !== 1) throw new Error('Invalid linked accounts');
  return result;
}

export function disconnectRejection(error) {
  const { status, data } = error.response || {};
  if (status === 401 && data?.code === 'telegram_session_unverified') return 'telegramManageReopen';
  if ((status === 404 && data?.code === 'telegram_account_not_found')
    || (status === 422 && data?.code === 'telegram_account_request_invalid')
    || (status === 403 && ['telegram_account_mismatch', 'telegram_session_unavailable'].includes(data?.code))) return 'telegramManageRejected';
  if (status === 429) return 'telegramSwitchLimited';
  return null;
}

// Local Google context has no target-account metadata. Read its existing status
// rather than discarding a completed proof for a different account.
function reconcileGoogleContext(api, session, intent, generation) {
  if (!intent) return;
  void (async () => {
    try {
      const { data } = await api.post('/telegram-mini-app/google-link/status', {
        init_data: session.launch, challenge_id: intent.challenge_id, challenge_secret: intent.challenge_secret,
      });
      if (currentSwitchLaunch() === session.launch && getTelegramSessionGeneration() === generation
        && ['failed', 'expired', 'consumed'].includes(data?.status)) clearTelegramGooglePending(intent.challenge_id);
    } catch { /* Keep uncertain/unrelated context for the existing Google flow to reconcile. */ }
  })();
}

export async function disconnectTelegramAccount(api, session, target, onRecover = () => {}) {
  if (!isAccountSwitchSession(session)) return { kind: 'stale' };
  if (!target || !/^[A-Za-z0-9]{64}$/.test(target.link_id) || typeof target.is_current !== 'boolean') {
    return { kind: 'rejected', message: 'telegramManageRejected' };
  }
  let finish;
  try { finish = beginTelegramAccountTransition(); }
  catch { return { kind: 'rejected', message: 'telegramManageBusy' }; }
  const intent = readTelegramGooglePending().intent;
  const ownsCredentials = () => safeLocalStorageGet('token') === session.token && getTelegramSessionGeneration() === session.generation;
  const recover = () => {
    if (!ownsCredentials()) return { kind: 'stale' };
    clearTelegramCheckoutDraft();
    invalidateTelegramSessionIfCurrent(session.token);
    const outcome = { kind: 'recover', generation: getTelegramSessionGeneration() };
    // Navigate while the transition gate still blocks customer-page effects.
    onRecover(outcome);
    return outcome;
  };
  try {
    const { data } = await api.post('/telegram-mini-app/disconnect-account', { init_data: session.launch, link_id: target.link_id },
      { headers: { Authorization: `Bearer ${session.token}` } });
    if (!ownsCredentials()) return { kind: 'stale' };
    if (data?.disconnected !== true || typeof data.current_account_disconnected !== 'boolean'
      || (target.is_current && !data.current_account_disconnected)) throw new Error('Uncertain disconnect');
    if (data.current_account_disconnected) {
      const outcome = recover();
      reconcileGoogleContext(api, session, intent, outcome.generation);
      return outcome;
    }
    if (!isAccountSwitchSession(session)) return { kind: 'stale' };
    reconcileGoogleContext(api, session, intent, session.generation);
    return { kind: 'disconnected' };
  } catch (error) {
    if (!ownsCredentials()) return { kind: 'stale' };
    if (isAccountSwitchSession(session)) {
      const message = disconnectRejection(error);
      if (message) return { kind: 'rejected', message };
    }
    if (target.is_current || error.response?.status === 401) return recover();
    // B may have been removed; A's credential was not the revocation target.
    return isAccountSwitchSession(session) ? { kind: 'uncertain' } : { kind: 'stale' };
  } finally { finish(); }
}

export const canNavigateAfterDisconnect = outcome => outcome.kind === 'recover'
  && !accountSwitchSession().token && getTelegramSessionGeneration() === outcome.generation;
