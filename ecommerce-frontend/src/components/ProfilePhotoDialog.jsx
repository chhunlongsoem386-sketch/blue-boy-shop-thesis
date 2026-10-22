import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import axios from "axios";
import UserAvatar from "./UserAvatar";
import ProfilePhotoCropper from "./ProfilePhotoCropper";
import { exportProfileCrop } from "../utils/profileCrop";
import ProfilePhotoViewer from "./ProfilePhotoViewer";
import { storeUpdatedUser } from "../utils/profilePhoto";
import { safeTelegramRead } from "../utils/telegramBridge";

const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
const validationKeys = [
  "profilePhotoInvalidImage", "profilePhotoTooLarge", "profilePhotoDimensions",
];

export default function ProfilePhotoDialog({ user, t, onClose, context = "customer", portalContainer, onUserUpdated }) {
  const isTelegramIOS = Boolean(
    portalContainer && safeTelegramRead(() => window.Telegram?.WebApp?.platform) === "ios"
  );
  const dialogRef = useRef(null);
  const inputRef = useRef(null);
  const canvasRef = useRef(null);
  const alive = useRef(false);
  const [cropReady, setCropReady] = useState(false);
  const titleId = useId();
  const helpId = useId();
  const [selection, setSelection] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [viewedPhoto, setViewedPhoto] = useState(null);
  const requestInFlight = useRef(false);

  useEffect(() => {
    alive.current = true;
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    dialog.showModal();
    return () => {
      alive.current = false;
      dialog.close();
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  useEffect(() => {
    const url = selection?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [selection]);

  const choosePhoto = (event) => {
    const files = Array.from(event.currentTarget.files ?? []);
    if (import.meta.env.DEV) {
      console.debug("[ProfilePhotoDialog] file selection", {
        eventFired: true,
        filesLength: files.length,
        files: files.map(({ name, type, size, lastModified }) => ({ name, type, size, lastModified })),
      });
    }
    const file = files[0];
    if (!file) return;
    setMessage("");
    setSelection(null);
    setCropReady(false);
    event.target.value = "";

    if (!allowedTypes.includes(file.type)) {
      setError("profilePhotoInvalidImage");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("profilePhotoTooLarge");
      return;
    }

    setError("");
    setSelection({ file, url: URL.createObjectURL(file) });
  };

  const savePhoto = async (remove = false) => {
    if (requestInFlight.current || (!remove && (!selection || !cropReady))) return;
    requestInFlight.current = true;
    setBusy(true);
    setError("");
    setMessage("");

    try {
      let response;
      if (remove) {
        response = await axios.delete("/me/profile-photo");
      } else {
        const data = new FormData();
        const file = await exportProfileCrop(canvasRef.current);
        if (!alive.current) return;
        data.append("profile_photo", file);
        response = await axios.post("/me/profile-photo", data);
      }

      if (!alive.current) return;
      onUserUpdated?.(response.data.user);
      storeUpdatedUser(response.data.user);
      setSelection(null);
      setMessage(remove ? "profilePhotoRemoved" : "profilePhotoUpdated");
    } catch (failure) {
      if (!alive.current) return;
      const validationKey = failure.response?.data?.errors?.profile_photo?.[0];
      setError(
        failure.response?.status === 413 ? "profilePhotoTooLarge" :
        validationKeys.includes(validationKey) ? validationKey : "profilePhotoFailed"
      );
    } finally {
      requestInFlight.current = false;
      if (alive.current) setBusy(false);
    }
  };

  return createPortal(
    <>
    <dialog
      ref={dialogRef}
      className={`profile-photo-dialog compact-profile-photo-dialog${user.role === "customer" ? " customer-profile-photo-dialog" : ""}${context === "admin" ? " admin-profile-photo-dialog" : ""}`}
      aria-labelledby={titleId}
      aria-describedby={helpId}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
        if (event.key !== "Tab") return;

        const buttons = [...event.currentTarget.querySelectorAll('button:not(:disabled), input:not(:disabled):not([hidden]), [tabindex="0"]')];
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (!first) {
          event.preventDefault();
        } else if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!requestInFlight.current) onClose();
      }}
    >
      <form onSubmit={(event) => { event.preventDefault(); savePhoto(); }} aria-busy={busy}>
        <div className="profile-photo-modal-header"><h2 id={titleId}>{t.photoPolish.title}</h2><button type="button" className="profile-photo-close" aria-label={t.close} disabled={busy} onClick={onClose}><i className="bi bi-x-lg" aria-hidden="true" /></button></div>
        <p id={helpId}>{t.photoPolish.help}</p>
        {selection ? <ProfilePhotoCropper compact key={selection.url} src={selection.url} t={t} canvasRef={canvasRef} disabled={busy} onReady={setCropReady} onError={setError} /> : <UserAvatar
          user={user}
          className="profile-photo-preview"
          onView={!selection && !busy ? setViewedPhoto : undefined}
          viewLabel={t.profilePhotoView}
        />}
        {!selection && <p className="profile-photo-name">{user.name}</p>}
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={choosePhoto}
          hidden
        />
        <button type="button" className="profile-photo-choose" disabled={busy} onClick={() => inputRef.current.click()}>
          <i className="bi bi-camera" aria-hidden="true"></i>
          {selection ? t.profileCropChooseDifferent : t.photoPolish.choose}
        </button>
        {isTelegramIOS && <p className="profile-photo-ios-help">{t.photoPolish.iosPhotoLibraryHint}</p>}
        {error && <p className="profile-photo-error" role="alert">{t[error]}</p>}
        <p className="profile-photo-status" role="status">{busy ? t.profilePhotoSaving : message ? t[message] : ""}</p>
        <div className="profile-photo-actions">
          {user.profile_photo && !selection && (
            <button type="button" className="profile-photo-remove" disabled={busy} onClick={() => savePhoto(true)}>
              {t.profilePhotoRemove}
            </button>
          )}
          {selection && <button type="button" disabled={busy} onClick={onClose}>{t.cancel}</button>}
          {selection && <button type="submit" className="profile-photo-save" disabled={busy || !selection || !cropReady}>{t.profilePhotoSave}</button>}
        </div>
      </form>
    </dialog>
    {viewedPhoto && <ProfilePhotoViewer src={viewedPhoto} t={t} onClose={() => setViewedPhoto(null)} />}
    </>,
    portalContainer || document.body
  );
}
