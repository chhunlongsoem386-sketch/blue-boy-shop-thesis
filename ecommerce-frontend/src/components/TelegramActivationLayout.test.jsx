// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { StrictMode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import TelegramActivationLayout from './TelegramActivationLayout';
import langData from '../lang';
import axios from 'axios';
vi.mock('axios', () => ({ default: { defaults: { baseURL: '/api' }, create: vi.fn() } }));
function Destination() {
  const location = useLocation();
  return <p>{location.pathname}|{location.key}</p>;
}
afterEach(() => { cleanup(); localStorage.clear(); delete window.Telegram; window.history.replaceState({}, '', '/'); vi.clearAllMocks(); });
function setup() {
  const listeners = new Set();
  const post = vi.fn(async () => ({ data: { valid: true } }));
  axios.create.mockReturnValue({ post });
  const app = { initData: 'signed-activation-launch', initDataUnsafe: { start_param: 'product_49' },
    onEvent: vi.fn((event, callback) => listeners.add(callback)),
    offEvent: vi.fn((event, callback) => listeners.delete(callback)) };
  window.Telegram = { WebApp: app };
  const view = render(<StrictMode><MemoryRouter initialEntries={['/telegram-app/product/49']}><Routes>
    <Route element={<TelegramActivationLayout lang="KH" setLang={vi.fn()} />}>
      <Route path="/telegram-app/product/:id" element={<Destination />} />
      <Route path="/telegram-app/shop" element={<Destination />} />
    </Route>
  </Routes></MemoryRouter></StrictMode>);
  return { app, listeners, post, ...view, activate: () => act(() => { [...listeners].forEach(callback => callback()); }) };
}
it('validates changed product before SPA routing once, with StrictMode cleanup', async () => {
  const { app, activate, listeners, unmount, post } = setup();
  expect(listeners.size).toBe(2);
  app.initDataUnsafe.start_param = 'product_50'; activate();
  await waitFor(() => expect(screen.getByText(/product\/50/)).toBeInTheDocument());
  expect(post).toHaveBeenCalledWith('/telegram-mini-app/validate', { init_data: app.initData });
  const value = screen.getByText(/product\/50/).textContent;
  activate(); expect(screen.getByText(/product\/50/).textContent).toBe(value);
  app.initDataUnsafe.start_param = '../admin'; activate();
  expect(screen.getByText(/product\/50/).textContent).toBe(value);
  unmount(); expect(listeners.size).toBe(0);
  expect(app.offEvent).toHaveBeenCalledWith('activated', expect.any(Function));
});
it('validates an activated shop destination and avoids duplicate same-route navigation', async () => {
  const { app, activate, post } = setup();
  app.initDataUnsafe.start_param = 'shop'; activate();
  await waitFor(() => expect(screen.getByText(/\/telegram-app\/shop/)).toBeInTheDocument());
  expect(post).toHaveBeenCalledExactlyOnceWith('/telegram-mini-app/validate', { init_data: app.initData });
  const location = screen.getByText(/\/telegram-app\/shop/).textContent;
  activate();
  expect(screen.getByText(/\/telegram-app\/shop/).textContent).toBe(location);
  expect(post).toHaveBeenCalledTimes(1);
});
it('validates updated URL when WebApp hint remains stale without bouncing back', async () => {
  const { activate } = setup();
  window.history.replaceState({}, '', '/?tgWebAppStartParam=product_51'); activate();
  await waitFor(() => expect(screen.getByText(/product\/51/)).toBeInTheDocument());
  const value = screen.getByText(/product\/51/).textContent;
  activate(); expect(screen.getByText(/product\/51/).textContent).toBe(value);
});
it('does not route an activated product when initData is rejected', async () => {
  const { app, activate } = setup();
  axios.create.mockReturnValue({ post: vi.fn(async () => ({ data: { valid: false } })) });
  app.initDataUnsafe.start_param = 'product_52'; activate();
  await waitFor(() => expect(axios.create).toHaveBeenCalled());
  expect(screen.queryByText(/product\/52/)).not.toBeInTheDocument();
});
it('does not route an activated product while initData validation is pending', async () => {
  const { app, activate } = setup();
  let resolve;
  axios.create.mockReturnValue({ post: vi.fn(() => new Promise(done => { resolve = done; })) });
  app.initDataUnsafe.start_param = 'product_53'; activate();
  await waitFor(() => expect(axios.create).toHaveBeenCalled());
  expect(screen.queryByText(/product\/53/)).not.toBeInTheDocument();
  await act(async () => resolve({ data: { valid: true } }));
  await waitFor(() => expect(screen.getByText(/product\/53/)).toBeInTheDocument());
});
it('leaves route unchanged when Telegram exposes no new hint', () => {
  const { activate } = setup();
  const value = screen.getByText(/product\/49/).textContent;
  activate(); expect(screen.getByText(/product\/49/).textContent).toBe(value);
});
it('provides the same language, cart and account header across Mini App route changes', () => {
  const listeners = new Set();
  const app = { onEvent: vi.fn((event, callback) => listeners.add(callback)), offEvent: vi.fn((event, callback) => listeners.delete(callback)) };
  window.Telegram = { WebApp: app };
  render(<MemoryRouter initialEntries={['/telegram-app/product/49']}><Routes>
    <Route element={<TelegramActivationLayout lang="EN" setLang={vi.fn()} />}>
      <Route path="/telegram-app/product/:id" element={<Destination />} />
      <Route path="/telegram-app/shop" element={<Destination />} />
      <Route path="/telegram-app/cart" element={<Destination />} />
    </Route>
  </Routes></MemoryRouter>);
  const header = screen.getByRole('banner');
  expect(header).toHaveClass('telegram-mini-app-header');
  expect(within(header).getByRole('combobox')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: langData.EN.cart })).toHaveAttribute('href', '/telegram-app/cart');
  expect(screen.getByRole('button', { name: langData.EN.account })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: langData.EN.blueBoyShop }));
  expect(screen.getByRole('banner')).toBe(header);
  expect(screen.getByText(/^\/telegram-app\/shop\|/)).toBeInTheDocument();
});
