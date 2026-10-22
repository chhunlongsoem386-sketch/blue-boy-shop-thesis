import { useEffect, useState } from "react";
import "../styles/login-entrance.css";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function shouldAnimate() {
  try {
    return !window.matchMedia?.(REDUCED_MOTION).matches;
  } catch {
    // Keep the form usable if the motion preference cannot be read.
    return false;
  }
}

export default function LoginAnimationStage({ children }) {
  const [running, setRunning] = useState(shouldAnimate);
  const settle = () => setRunning(false);

  useEffect(() => {
    let media;
    try { media = window.matchMedia?.(REDUCED_MOTION); } catch { /* Motion preference is optional. */ }
    const changed = () => { if (media?.matches) setRunning(false); };
    media?.addEventListener?.("change", changed);
    return () => media?.removeEventListener?.("change", changed);
  }, []);

  return <div
    className="login-entrance-stage"
    data-entrance={running ? "running" : "settled"}
    onFocusCapture={settle}
    onPointerDownCapture={settle}
    onKeyDownCapture={settle}
    onAnimationEnd={(event) => {
      if (["bbs-login-card-enter", "bbs-login-card-mobile"].includes(event.animationName)) settle();
    }}
  >
    <div className="login-entrance-mascot" aria-hidden="true">
      <div className="bbs-login-mascot" data-pose={running ? "sequence" : "final"} />
    </div>
    {children}
  </div>;
}
