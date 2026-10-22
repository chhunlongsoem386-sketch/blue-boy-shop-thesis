import { useState } from "react";
import { profilePhotoUrl } from "../utils/profilePhoto";
import "./profile-photo.css";

function AvatarContent({ src, fallback, className, style, onView, viewLabel }) {
  const [failed, setFailed] = useState(false);
  const hasPhoto = Boolean(src) && !failed;
  const content = hasPhoto ? (
    <img src={src} alt="" onError={() => setFailed(true)} />
  ) : fallback;

  if (hasPhoto && onView) {
    return (
      <button
        type="button"
        className={`user-avatar user-avatar-view ${className}`}
        style={style}
        onClick={() => onView(src)}
        aria-label={viewLabel}
        title={viewLabel}
        aria-haspopup="dialog"
      >
        {content}
        <span className="user-avatar-view-cue" aria-hidden="true">
          <i className="bi bi-arrows-fullscreen"></i>
        </span>
      </button>
    );
  }

  return <span className={`user-avatar ${className}`} style={style} aria-hidden="true">{content}</span>;
}

export default function UserAvatar({ user, className = "", style, fallback, previewUrl, onView, viewLabel }) {
  const src = previewUrl || profilePhotoUrl(user);

  return (
    <AvatarContent
      key={src}
      src={src}
      className={className}
      style={style}
      onView={onView}
      viewLabel={viewLabel}
      fallback={fallback ?? <i className="bi bi-person-fill" aria-hidden="true"></i>}
    />
  );
}
