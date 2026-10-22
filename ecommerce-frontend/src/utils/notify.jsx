import { toast } from "react-toastify";
import { playError, playNotification, playSuccess, playWarning } from "./sounds";

export const notify = {
  success: (message) => {
    playSuccess();
    return toast.success(message);
  },
  error: (message) => {
    playError();
    return toast.error(message);
  },
  info: (message) => {
    playNotification();
    return toast.info(message);
  },
  warning: (message) => {
    playWarning();
    return toast.warning(message);
  },
};

export const confirmToast = (
  message,
  {
    confirmText = "Delete",
    cancelText = "Cancel",
    title = "Are you sure?",
  } = {}
) =>
  new Promise((resolve) => {
    const toastId = toast(
      ({ closeToast }) => (
        <div className="app-confirm-toast">
          <div className="app-confirm-title">{title}</div>
          <div className="app-confirm-message">{message}</div>
          <div className="app-confirm-actions">
            <button
              type="button"
              className="app-confirm-btn app-confirm-cancel"
              onClick={() => {
                resolve(false);
                closeToast();
              }}
            >
              {cancelText}
            </button>
            <button
              type="button"
              className="app-confirm-btn app-confirm-delete"
              onClick={() => {
                resolve(true);
                closeToast();
              }}
            >
              {confirmText}
            </button>
          </div>
        </div>
      ),
      {
        autoClose: false,
        closeOnClick: false,
        closeButton: false,
        draggable: false,
        toastId: `confirm-${Date.now()}`,
      }
    );

    return toastId;
  });
