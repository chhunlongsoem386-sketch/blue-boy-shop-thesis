import { useEffect, useRef, useState } from "react";
import { isSoundEnabled, setSoundEnabled } from "../utils/sounds";
import { playSelection } from "../utils/sounds";

function SoundToggle({ t, className = "", style = {}, showText = true, mode = "toggle", activateOnEnable = false }) {
  const [enabled, setEnabled] = useState(isSoundEnabled);
  const activationPlayed = useRef(false);

  useEffect(() => {
    const handlePreferenceChange = (event) => {
      setEnabled(Boolean(event.detail?.enabled));
    };

    window.addEventListener("bbsSoundPreferenceChanged", handlePreferenceChange);
    return () =>
      window.removeEventListener("bbsSoundPreferenceChanged", handlePreferenceChange);
  }, []);

  const label = enabled ? t.soundOn : t.soundOff;
  const title = enabled ? t.muteSound : t.unmuteSound;
  const updatePreference = (nextEnabled) => {
    setEnabled(nextEnabled);
    setSoundEnabled(nextEnabled);
    // A direct Sound On tap both changes the shared preference and gives iOS
    // WebViews a user-initiated playback opportunity. Rejected playback is
    // already swallowed by the shared helper; never autoplay on mount.
    if (activateOnEnable && nextEnabled && !activationPlayed.current) {
      activationPlayed.current = true;
      playSelection();
    }
  };

  if (mode === "segmented") {
    return (
      <div className={className} style={style} role="group" aria-label={t.sound}>
        <button type="button" className={enabled ? "is-active" : ""} aria-pressed={enabled} onClick={() => updatePreference(true)}>
          <i className="bi bi-volume-up" aria-hidden="true" />
          <span>{t.soundOn}</span>
        </button>
        <button type="button" className={!enabled ? "is-active" : ""} aria-pressed={!enabled} onClick={() => updatePreference(false)}>
          <i className="bi bi-volume-mute" aria-hidden="true" />
          <span>{t.soundOff}</span>
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      className={className}
      style={style}
      onClick={() => updatePreference(!enabled)}
      title={`${label} — ${title}`}
      aria-label={t.sound}
      aria-pressed={enabled}
    >
      <i className={`bi ${enabled ? "bi-volume-up" : "bi-volume-mute"}`} aria-hidden="true"></i>
      {showText && <span>{label}</span>}
    </button>
  );
}

export default SoundToggle;
