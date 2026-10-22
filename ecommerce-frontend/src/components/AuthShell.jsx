import { useTheme } from "../context/useTheme";
import LoginAnimationStage from "./LoginAnimationStage";
import "../styles/login-compact.css";

export default function AuthShell({ t, lang, setLang, title, subtitle, titleId, className = "", cardClassName = "", enableEntrance = false, children }) {
  const { resolvedTheme, setThemePreference } = useTheme();
  const isDark = resolvedTheme === "dark";
  const themeActionLabel = isDark ? t.loginWelcome.enableLight : t.loginWelcome.enableDark;
  const shell = (
      <div className="login-shell">
        <section className={`login-card ${cardClassName}`} aria-labelledby={titleId}>
          <div className="login-card-header">
            <div className="login-brand-row">
              <div className="login-brand-mark">
                <img src="/images/profile.jpg" alt="" width="44" height="44" />
                <span>Blue Boy Shop</span>
              </div>
              <div className="login-utilities">
                <button
                  type="button"
                  className="login-theme-toggle"
                  onClick={() => setThemePreference(isDark ? "light" : "dark")}
                  aria-label={themeActionLabel}
                  title={themeActionLabel}
                >
                  <i className={`bi ${isDark ? "bi-sun" : "bi-moon"}`} aria-hidden="true" />
                  <span>{isDark ? t.lightMode : t.darkMode}</span>
                </button>
                <div className="login-language-control">
                  <select
                    aria-label={t.language}
                    value={lang}
                    onChange={(event) => {
                      setLang(event.target.value);
                      localStorage.setItem("lang", event.target.value);
                    }}
                  >
                    <option value="EN" aria-label="English">🇺🇸 EN</option>
                    <option value="KH" aria-label="Khmer">🇰🇭 KH</option>
                    <option value="CN" aria-label="Chinese">🇨🇳 CN</option>
                  </select>
                </div>
              </div>
            </div>
            <div>
              <h2 id={titleId}>{title}</h2>
              <p>{subtitle}</p>
            </div>
          </div>
          {children}
        </section>
      </div>
  );
  return <main className={`login-page login-compact ${className}`}>
    {enableEntrance ? <LoginAnimationStage>{shell}</LoginAnimationStage> : shell}
  </main>;
}
