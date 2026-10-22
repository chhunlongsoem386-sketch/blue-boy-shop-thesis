import { readyTelegram } from "../utils/telegramBridge";
import { useTelegramTheme } from "../context/telegramTheme";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import TelegramLanguageSelector from "./TelegramLanguageSelector";
import { useTelegramLanguage } from "../context/useTelegramLanguage";
import "../pages/telegram-mini-app.css";
import "../pages/telegram-registration.css";

export default function TelegramRegistrationLayout({ title, children, createAccount = false, verifyEmail = false, success = false, addAccountHub = false, addExistingAccount = false }) {
  const { t } = useTelegramLanguage();
  const [webApp] = useState(() => window.Telegram?.WebApp);
  const { theme } = useTelegramTheme();
  useEffect(() => { if (webApp) readyTelegram(webApp); }, [webApp]);
  const premium = createAccount || verifyEmail || success || addAccountHub || addExistingAccount;
  const content = <>
    {children}
    <Link className={`telegram-mini-app__browse-link${premium ? " telegram-mini-app__connect-browse" : ""}`} to="/telegram-app/shop">
      {premium && <i className="bi bi-bag" aria-hidden="true" />}{t.browseProductsAction}
    </Link>
  </>;
  return <main className={`telegram-mini-app telegram-registration${createAccount ? " telegram-registration--create" : verifyEmail ? " telegram-registration--verify" : success ? " telegram-registration--success" : addAccountHub ? " telegram-registration--add-hub" : addExistingAccount ? " telegram-registration--add-existing" : ""}`} data-telegram-theme={webApp?.platform && webApp.platform !== "unknown" ? theme : undefined}>
    <section className="telegram-mini-app__card" aria-labelledby="telegram-registration-title">
      <TelegramLanguageSelector />
      {premium ? <>
        <img className="telegram-mini-app__logo" src="/images/profile.jpg" alt="" width="48" height="48" />
        <h1>{t.blueBoyShop}</h1>
        <div className={`telegram-mini-app__connect${success ? " telegram-mini-app__success" : ""}`}>
          <header className="telegram-mini-app__connect-heading">
            {success && <i className="bi bi-check-circle telegram-mini-app__success-icon" aria-hidden="true" />}
            <h2 id="telegram-registration-title">{title}</h2>
            {createAccount && <p id="telegram-register-help">{t.telegramCreateAccountHelp}</p>}
          </header>
          {content}
        </div>
      </> : <>
        <p>{t.blueBoyShop}</p>
        <h1 id="telegram-registration-title">{title}</h1>
        {content}
      </>}
    </section>
  </main>;
}
