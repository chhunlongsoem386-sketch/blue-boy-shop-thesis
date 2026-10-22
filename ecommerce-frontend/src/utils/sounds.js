export const SOUND_PREFERENCE_KEY = "bbsUiSoundEnabled";

const soundFiles = {
  success: "/sounds/success.wav",
  error: "/sounds/error.wav",
  warning: "/sounds/warning.wav",
  notification: "/sounds/notification.wav",
  selection: "/sounds/select.wav",
  addToCart: "/sounds/add-to-cart.wav",
  orderSuccess: "/sounds/order-success.wav",
  statusSuccess: "/sounds/status-success.wav",
};

const players = new Map();
const lastPlayedAt = new Map();
const MIN_PLAY_INTERVAL_MS = 140;

const canUseAudio = () => typeof window !== "undefined" && typeof Audio !== "undefined";

export const isSoundEnabled = () => {
  if (typeof window === "undefined") return true;
  return localStorage.getItem(SOUND_PREFERENCE_KEY) !== "off";
};

export const setSoundEnabled = (enabled) => {
  if (typeof window === "undefined") return;

  localStorage.setItem(SOUND_PREFERENCE_KEY, enabled ? "on" : "off");
  window.dispatchEvent(
    new CustomEvent("bbsSoundPreferenceChanged", { detail: { enabled } })
  );
};

const getPlayer = (soundName) => {
  if (!canUseAudio()) return null;

  if (!players.has(soundName)) {
    const audio = new Audio(soundFiles[soundName]);
    audio.preload = "auto";
    audio.volume = 0.45;
    players.set(soundName, audio);
  }

  return players.get(soundName);
};

const playSound = (soundName) => {
  if (!isSoundEnabled()) return;

  const now = Date.now();
  const lastPlayed = lastPlayedAt.get(soundName) || 0;

  if (now - lastPlayed < MIN_PLAY_INTERVAL_MS) return;

  const player = getPlayer(soundName);
  if (!player) return;

  lastPlayedAt.set(soundName, now);

  try {
    player.pause();
    player.currentTime = 0;
    const playPromise = player.play();

    if (playPromise?.catch) {
      playPromise.catch(() => {});
    }
  } catch {
    // Sound feedback must never interrupt the user action.
  }
};

export const playSuccess = () => playSound("success");
export const playError = () => playSound("error");
export const playWarning = () => playSound("warning");
export const playNotification = () => playSound("notification");
export const playSelection = () => playSound("selection");
export const playAddToCart = () => playSound("addToCart");
export const playPlaceOrderSuccess = () => playSound("orderSuccess");
export const playStatusSuccess = () => playSound("statusSuccess");
export const playButtonAction = () => playSound("success");
