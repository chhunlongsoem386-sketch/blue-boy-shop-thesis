import { useTelegramTheme } from "../context/telegramTheme";
import { Link } from 'react-router-dom';
import TelegramLanguageSelector from '../components/TelegramLanguageSelector';
import { useTelegramLanguage } from '../context/useTelegramLanguage';
import './telegram-mini-app.css';
import './telegram-accounts.css';

// Navigation only. Each destination retains its existing session verification.
export default function TelegramAccounts() {
  const { t } = useTelegramLanguage();
  const { theme } = useTelegramTheme();

  return <main className="telegram-mini-app telegram-accounts" data-telegram-theme={theme}>
    <section className="telegram-mini-app__card" aria-labelledby="telegram-accounts-title">
      <TelegramLanguageSelector />
      <img className="telegram-mini-app__logo" src="/images/profile.jpg" alt="" width="48" height="48" />
      <h1>{t.blueBoyShop}</h1>
      <div className="telegram-mini-app__connect telegram-accounts__content">
        <header className="telegram-mini-app__connect-heading">
          <h2 id="telegram-accounts-title">{t.telegramAccountsTitle}</h2>
          <p>{t.telegramAccountsHelp}</p>
        </header>
        <Link className="telegram-accounts__row" to="/telegram-app/switch-account" aria-label={t.telegramSwitchAccount}>
          <i className="bi bi-arrow-left-right" aria-hidden="true" />
          <span className="telegram-accounts__text"><strong>{t.telegramSwitchAccount}</strong></span>
          <i className="bi bi-chevron-right" aria-hidden="true" />
        </Link>
        <Link className="telegram-accounts__row" to="/telegram-app/accounts/add" aria-labelledby="telegram-accounts-add-title" aria-describedby="telegram-accounts-add-help">
          <i className="bi bi-person-plus" aria-hidden="true" />
          <span className="telegram-accounts__text"><strong id="telegram-accounts-add-title">{t.telegramAddAccount}</strong><span id="telegram-accounts-add-help">{t.telegramAccountsAddHelp}</span></span>
          <i className="bi bi-chevron-right" aria-hidden="true" />
        </Link>
        <Link className="telegram-accounts__row" to="/telegram-app/accounts/manage" aria-labelledby="telegram-accounts-linked-title" aria-describedby="telegram-accounts-linked-help">
          <i className="bi bi-people" aria-hidden="true" />
          <span className="telegram-accounts__text"><strong id="telegram-accounts-linked-title">{t.telegramManageTitle}</strong><span id="telegram-accounts-linked-help">{t.telegramAccountsLinkedHelp}</span></span>
          <i className="bi bi-chevron-right" aria-hidden="true" />
        </Link>
        <Link className="telegram-mini-app__browse-link telegram-mini-app__connect-back" to="/telegram-app/shop"><i className="bi bi-arrow-left" aria-hidden="true" />{t.back}</Link>
      </div>
    </section>
  </main>;
}
