import { safeLocalStorageGet } from "../utils/safeStorage.js";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useTelegramLanguage } from "../context/useTelegramLanguage";
import { useTelegramTheme } from "../context/telegramTheme";
import { getTelegramSessionGeneration, getTelegramSessionUser } from "../utils/telegramSession";
import { logoutTelegramSession } from "../utils/telegramLogout";
import "./telegram-logout-button.css";

const sameConfirmationSession = session => session && session.token === safeLocalStorageGet("token")
  && session.launch === window.Telegram?.WebApp?.initData && session.generation === getTelegramSessionGeneration();

function LogoutConfirmation({ pending, onCancel, onConfirm, returnFocus, fallbackFocus }) {
  const { t } = useTelegramLanguage();
  const { theme } = useTelegramTheme();
  const cancel = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const focusTarget = returnFocus.current;
    const fallbackTarget = fallbackFocus?.current;
    cancel.current.focus();
    return () => {
      if (focusTarget?.isConnected && !focusTarget.closest("[hidden]")) focusTarget.focus();
      else if (fallbackTarget?.isConnected) fallbackTarget.focus();
    };
  }, [fallbackFocus, returnFocus]);
  return <div className="telegram-logout-overlay" data-telegram-theme={theme} role="presentation">
    <div className="telegram-logout-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-busy={pending}
      onKeyDown={event => {
      if (event.key === "Escape") {
        event.preventDefault(); event.stopPropagation();
        if (!pending) onCancel();
      }
      if (event.key !== "Tab") return;
      const buttons = [...event.currentTarget.querySelectorAll("button:not(:disabled)")];
      const first = buttons[0], last = buttons.at(-1);
      if (!first) event.preventDefault();
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }}>
      <div className="telegram-logout-dialog__icon" aria-hidden="true"><i className="bi bi-box-arrow-right" /></div>
      <h2 id={titleId}>{t.telegramLogoutConfirmTitle}</h2>
      <p className="telegram-logout-dialog__message">{t.telegramLogoutConfirmMessage}</p>
      <div className="telegram-logout-dialog__actions">
        <button ref={cancel} type="button" className="telegram-logout-dialog__cancel" onClick={onCancel} disabled={pending}>{t.cancel}</button>
        <button type="button" className="telegram-logout-dialog__confirm" onClick={onConfirm} disabled={pending}>{pending ? t.telegramSigningOut : t.telegramSignOut}</button>
      </div>
    </div>
  </div>;
}

export default function TelegramLogoutButton({ className = "telegram-mini-app__login-button", label, returnFocusRef } = {}) {
  const { t } = useTelegramLanguage();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [, refresh] = useState(0);
  const busy = useRef(false);
  const mounted = useRef(false);
  const trigger = useRef(null);
  useEffect(() => {
    mounted.current = true;
    const changed = () => {
      refresh(value => value + 1);
      setConfirmation(current => sameConfirmationSession(current) ? current : null);
    };
    window.addEventListener("userChanged", changed);
    window.addEventListener("storage", changed);
    return () => {
      mounted.current = false;
      window.removeEventListener("userChanged", changed);
      window.removeEventListener("storage", changed);
    };
  }, []);

  const signOut = async () => {
    if (busy.current) return;
    // Confirmation belongs to the session shown when the dialog was opened.
    if (!sameConfirmationSession(confirmation) || getTelegramSessionUser()?.role !== "customer") {
      setConfirmation(null);
      return;
    }
    busy.current = true;
    setPending(true);
    try {
      const result = await logoutTelegramSession();
      // Finish the explicit sign-out even if its button's route was left while
      // waiting. A newer login must keep its route, credentials and draft.
      if (result.cleared && !safeLocalStorageGet("token")
        && getTelegramSessionGeneration() === result.generation) {
        navigate("/telegram-app", { replace: true, state: { telegramLogout: result.revocation } });
      }
    } finally {
      busy.current = false;
      if (mounted.current) { setPending(false); setConfirmation(null); }
    }
  };

  if (getTelegramSessionUser()?.role !== "customer") return null;
  const open = Boolean(sameConfirmationSession(confirmation));
  const cancel = () => { if (!busy.current) setConfirmation(null); };
  const dialog = open && <LogoutConfirmation pending={pending} onCancel={cancel} onConfirm={signOut} returnFocus={trigger} fallbackFocus={returnFocusRef} />;
  return <>
    <button ref={trigger} type="button" className={className} aria-haspopup="dialog" onClick={() => {
      if (busy.current || getTelegramSessionUser()?.role !== "customer") return;
      setConfirmation({ token: safeLocalStorageGet("token"), launch: window.Telegram?.WebApp?.initData, generation: getTelegramSessionGeneration() });
    }} disabled={pending || open}>{label ?? t.logout}</button>
    {/* A collapsible menu may hide the trigger, but never its modal dialog. */}
    {dialog && createPortal(dialog, document.body)}
  </>;
}
