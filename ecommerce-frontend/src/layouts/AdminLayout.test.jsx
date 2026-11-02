// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axios from 'axios';
import { ThemeProvider } from '../context/ThemeContext';
import AdminLayout from './AdminLayout';
import ProtectedRoute from '../components/ProtectedRoute';
import { storeUpdatedUser } from '../utils/profilePhoto';
import langData from '../lang';

vi.mock('axios', () => ({ default: { get: vi.fn(), defaults: { baseURL: 'https://api.example.test/api' } } }));

function ProductsPage() {
  const [refreshCount, setRefreshCount] = useState(0);
  return (
    <>
      <h2>Products content</h2>
      <button type="button" onClick={() => setRefreshCount((count) => count + 1)}>Refresh listing</button>
      <span>{refreshCount}</span>
    </>
  );
}

beforeEach(() => {
  localStorage.setItem('token', 'admin-token');
  localStorage.setItem('user', JSON.stringify({ id: 1, role: 'admin', name: 'Admin User' }));
  axios.get.mockResolvedValue({ data: { id: 1, role: 'admin', name: 'Admin User' } });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.resetAllMocks();
});

function AdminTestApp({ initialPath, lang }) {
  const layout = (page) => (
    <ProtectedRoute roles={['admin']}>
      <AdminLayout lang={lang} setLang={() => {}}>{page}</AdminLayout>
    </ProtectedRoute>
  );

  return (
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/dashboard" element={layout(<h2>Dashboard content</h2>)} />
        <Route path="/admin/profile" element={layout(<h2>Shared profile content</h2>)} />
          <Route path="/admin/products" element={layout(<ProductsPage />)} />
          <Route path="/admin/categories" element={layout(<h2>Categories content</h2>)} />
          <Route path="/admin/inventory" element={layout(<h2>Inventory content</h2>)} />
          <Route path="/admin/orders" element={layout(<h2>Orders content</h2>)} />
          <Route path="/admin/payments" element={layout(<h2>Payments content</h2>)} />
          <Route path="/admin/reports" element={layout(<h2>Reports content</h2>)} />
      </Routes>
    </MemoryRouter>
  );
}

function renderAdminRoutes(initialPath = '/dashboard', lang = 'EN') {
  const view = render(<ThemeProvider><AdminTestApp initialPath={initialPath} lang={lang} /></ThemeProvider>);
  return {
    ...view,
    setTestLanguage: (nextLang) => view.rerender(
      <ThemeProvider><AdminTestApp initialPath={initialPath} lang={nextLang} /></ThemeProvider>
    ),
  };
}

it('updates the Admin shell language attribute when the existing language state changes', async () => {
  const { container, setTestLanguage } = renderAdminRoutes();
  await screen.findByRole('heading', { name: 'Dashboard content' });

  expect(container.querySelector('.admin-shell')).toHaveAttribute('lang', 'en');
  setTestLanguage('KH');
  expect(container.querySelector('.admin-shell')).toHaveAttribute('lang', 'km');
  expect(screen.getByRole('link', { name: 'ផ្ទាំងគ្រប់គ្រង' })).toBeInTheDocument();
  setTestLanguage('CN');
  expect(container.querySelector('.admin-shell')).toHaveAttribute('lang', 'zh-Hans');
});

it.each(['EN', 'KH', 'CN'])('keeps Admin navigation and topbar controls available in %s', async (lang) => {
  await renderAdminRoutes('/dashboard', lang);
  const t = langData[lang];

  expect(await screen.findByRole('heading', { name: 'Dashboard content' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: t.dashboard })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: t.adminProducts })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: t.backToShop })).toBeInTheDocument();
  expect(screen.getAllByRole('combobox', { name: t.themeLabel })).toHaveLength(2);
  expect(screen.getByRole('combobox', { name: t.language })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: t.fullScreen })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: t.sound })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: t.logout })).toBeInTheDocument();
});

it('keeps Dashboard content under its original entrance animation', async () => {
  const { container } = renderAdminRoutes();

  expect(await screen.findByRole('heading', { name: 'Dashboard content' })).toBeInTheDocument();
  expect(container.querySelector('.admin-page-transition-enter')).toBeNull();
  expect(container.querySelector('.admin-page-content')).toBeInTheDocument();
});

it('animates destination content after sidebar navigation while keeping the shell mounted', async () => {
  const { container } = renderAdminRoutes();
  await screen.findByRole('heading', { name: 'Dashboard content' });
  const sidebar = container.querySelector('.admin-sidebar');
  const topbar = container.querySelector('.admin-topbar');

  fireEvent.click(screen.getByRole('link', { name: 'Admin Products' }));

  expect(await screen.findByRole('heading', { name: 'Products content' })).toBeInTheDocument();
  expect(container.querySelector('.admin-page-transition-enter')).toBeInTheDocument();
  expect(container.querySelector('.admin-sidebar')).toBe(sidebar);
  expect(container.querySelector('.admin-topbar')).toBe(topbar);
  expect(container.querySelector('.admin-sidebar-link.is-active')).toHaveAttribute('href', '/admin/products');
});

it('opens the shared workspace profile from the Admin sidebar profile area', async () => {
  const { container } = renderAdminRoutes();
  await screen.findByRole('heading', { name: 'Dashboard content' });
  const sidebar = container.querySelector('.admin-sidebar');
  const topbar = container.querySelector('.admin-topbar');

  fireEvent.click(screen.getByRole('link', { name: 'My Profile: Admin User' }));

  expect(await screen.findByRole('heading', { name: 'Shared profile content' })).toBeInTheDocument();
  expect(container.querySelector('.admin-page-transition-enter')).toBeInTheDocument();
  expect(container.querySelector('.admin-sidebar')).toBe(sidebar);
  expect(container.querySelector('.admin-topbar')).toBe(topbar);
  expect(container.querySelector('.profile-photo-dialog')).toBeNull();
});

it('updates the Admin sidebar name and avatar immediately after the shared userChanged event', async () => {
  const { container } = renderAdminRoutes();
  await screen.findByRole('heading', { name: 'Dashboard content' });

  act(() => storeUpdatedUser({
    id: 1,
    role: 'admin',
    name: 'Updated Admin',
    profile_photo_url: 'https://cdn.example.test/profile-photos/admin.png',
  }));

  expect(await screen.findByRole('link', { name: 'My Profile: Updated Admin' })).toBeInTheDocument();
  expect(container.querySelector('.admin-sidebar-profile-avatar img').getAttribute('src'))
    .toBe('https://cdn.example.test/profile-photos/admin.png');
});

it('keeps the page transition mounted during same-route refresh renders', async () => {
  const { container } = renderAdminRoutes('/admin/products');
  await screen.findByRole('heading', { name: 'Products content' });
  const pageContent = container.querySelector('.admin-page-transition-enter');

  fireEvent.click(screen.getByRole('button', { name: 'Refresh listing' }));

  expect(screen.getByText('1')).toBeInTheDocument();
  expect(container.querySelector('.admin-page-transition-enter')).toBe(pageContent);
});

it.each([
  ['/admin/categories', 'Categories content'],
  ['/admin/inventory', 'Inventory content'],
  ['/admin/orders', 'Orders content'],
  ['/admin/payments', 'Payments content'],
  ['/admin/reports', 'Reports content'],
])('applies the shared page entry to %s', async (path, heading) => {
  const { container } = renderAdminRoutes(path);

  expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
  expect(container.querySelector('.admin-page-transition-enter')).toBeInTheDocument();
});
