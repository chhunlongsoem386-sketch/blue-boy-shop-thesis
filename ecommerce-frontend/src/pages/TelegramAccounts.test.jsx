// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axios from 'axios';
import TelegramAccounts from './TelegramAccounts';
import { render, changeLanguage } from '../testUtils/telegramLanguage';
import langData from '../lang';

vi.mock('axios', () => ({ default: { create: vi.fn(), get: vi.fn(), post: vi.fn() } }));
beforeEach(() => {
  window.Telegram = { WebApp: { colorScheme: 'dark', onEvent: vi.fn(), offEvent: vi.fn() } };
});
afterEach(() => { cleanup(); delete window.Telegram; vi.clearAllMocks(); });
function show() {
  return render(<MemoryRouter initialEntries={['/telegram-app/accounts']}><Routes>
    <Route path="/telegram-app/accounts" element={<TelegramAccounts />} />
    <Route path="/telegram-app/switch-account" element={<p>Switch account destination</p>} />
    <Route path="/telegram-app/accounts/add" element={<p>Add destination</p>} />
    <Route path="/telegram-app/accounts/manage" element={<p>Linked destination</p>} />
    <Route path="/telegram-app/shop" element={<p>Shop destination</p>} />
  </Routes></MemoryRouter>);
}
it.each(['EN', 'KH', 'CN'])('renders a navigation-only hub in %s with existing destinations', code => {
  show(); changeLanguage(code);
  const t = langData[code];
  expect(screen.getByRole('heading', { name: t.telegramAccountsTitle })).toBeInTheDocument();
  expect(screen.getByText(t.telegramAccountsHelp)).toBeInTheDocument();
  expect(screen.getByRole('main')).toHaveAttribute('data-telegram-theme', 'dark');
  expect(document.querySelector('.telegram-mini-app__logo')).toHaveAttribute('width', '48');
  for (const [title, help, path, icon] of [
    [t.telegramSwitchAccount, undefined, 'switch-account', 'arrow-left-right'],
    [t.telegramAddAccount, t.telegramAccountsAddHelp, 'add', 'person-plus'],
    [t.telegramManageTitle, t.telegramAccountsLinkedHelp, 'manage', 'people'],
  ]) {
    const link = screen.getByRole('link', { name: title });
    expect(link).toHaveAttribute('href', path === 'switch-account' ? '/telegram-app/switch-account' : '/telegram-app/accounts/' + path);
    if (help) expect(link).toHaveAccessibleDescription(help);
    expect(link.querySelector(`.bi-${icon}`)).toHaveAttribute('aria-hidden', 'true');
  }
  expect(screen.getByRole('link', { name: t.back })).toHaveAttribute('href', '/telegram-app/shop');
  expect(axios.create).not.toHaveBeenCalled(); expect(axios.get).not.toHaveBeenCalled(); expect(axios.post).not.toHaveBeenCalled();
});
it.each([
  ['telegramSwitchAccount', 'Switch account destination'],
  ['telegramAddAccount', 'Add destination'],
  ['telegramManageTitle', 'Linked destination'],
  ['back', 'Shop destination'],
])('navigates explicitly via %s without account requests', (key, destination) => {
  show(); fireEvent.click(screen.getByRole('link', { name: langData.EN[key] }));
  expect(screen.getByText(destination)).toBeInTheDocument();
  expect(axios.create).not.toHaveBeenCalled(); expect(axios.post).not.toHaveBeenCalled();
});
it('follows theme changes and removes the listener on unmount', () => {
  const { unmount } = show();
  const app = window.Telegram.WebApp;
  const [event, listener] = app.onEvent.mock.calls[0];
  expect(event).toBe('themeChanged');
  act(() => { app.colorScheme = 'light'; listener(); });
  expect(screen.getByRole('main')).toHaveAttribute('data-telegram-theme', 'light');
  unmount(); expect(app.offEvent).toHaveBeenCalledWith(event, listener);
});
it('renders safely without the Telegram bridge', () => {
  delete window.Telegram; show();
  expect(screen.getByRole('heading', { name: langData.EN.telegramAccountsTitle })).toBeInTheDocument();
  expect(screen.getByRole('main')).toHaveAttribute('data-telegram-theme', 'light');
});
