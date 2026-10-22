// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter, Outlet, Route, Routes, useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import { render, changeLanguage } from '../testUtils/telegramLanguage';
import langData from '../lang';
import TelegramManageAccounts from './TelegramManageAccounts';
import TelegramAccounts from './TelegramAccounts';
import TelegramSwitchAccount from './TelegramSwitchAccount';
import TelegramSessionTransitionGate from '../components/TelegramSessionTransitionGate';
import TelegramActivationLayout from '../components/TelegramActivationLayout';
import TelegramMiniApp from './TelegramMiniApp';
import TelegramShop from './TelegramShop';
import TelegramCart from './TelegramCart';
import TelegramOrders from './TelegramOrders';
import TelegramCheckoutShippingAddress from './TelegramCheckoutShippingAddress';
import TelegramAbaPayment from './TelegramAbaPayment';
import { clearTelegramSessionBinding, primeTelegramSessionBinding, getTelegramSessionUser, getTelegramSessionGeneration, trackTelegramMutation } from '../utils/telegramSession';
import { clearTelegramCheckoutDraft, saveTelegramCheckoutDraft, TELEGRAM_CHECKOUT_DRAFT_KEY } from '../utils/telegramCheckoutDraft';
vi.mock('axios', () => ({ default: { defaults: { baseURL: '/api', headers: { common: {} } }, create: vi.fn() } }));
const a = { link_id: 'A'.repeat(64), name: 'A Customer', email: 'a@example.com' };
const b = { link_id: 'B'.repeat(64), name: 'B Customer', email: 'b@example.com' };
const user = account => ({ id: account === a ? 1 : 2, role: 'customer', name: account.name, email: account.email });
const c = { link_id: 'C'.repeat(64), name: 'C Customer', email: 'c@example.com' };
const list = { current_account: a, accounts: [{ ...b, is_current: false }, { ...a, is_current: true }, { ...c, is_current: false }] };
const disconnected = (current = false) => ({ data: { disconnected: true, current_account_disconnected: current } });
const deferred = () => { let resolve, reject; const promise = new Promise((r,j) => { resolve=r; reject=j; }); return { promise, resolve, reject }; };
function NavigationProbe() {
  const navigate = useNavigate(), location = useLocation();
  return <><span data-testid="path">{location.pathname}</span>
    {['shop','accounts/manage','switch-account','cart','orders','checkout/shipping-address','payment/OLD'].map(path => <button key={path} onClick={() => navigate(`/telegram-app/${path}`)}>{`Go ${path}`}</button>)}</>;
}
beforeEach(() => {
  window.Telegram = { WebApp: { initData: 'launch', platform: 'tdesktop', colorScheme: 'dark', ready: vi.fn(), onEvent: vi.fn(), offEvent: vi.fn() } };
  localStorage.setItem('token', 'switch-A'); localStorage.setItem('user', JSON.stringify(user(a)));
  primeTelegramSessionBinding({ initData: 'launch', token: 'switch-A', account: a, user: user(a) });
});
afterEach(() => { cleanup(); clearTelegramSessionBinding(); clearTelegramCheckoutDraft(); localStorage.clear(); sessionStorage.clear(); delete window.Telegram; delete axios.defaults.headers.common.Authorization; vi.restoreAllMocks(); vi.clearAllMocks(); });
function SharedLayout() {
  const [lang, setLang] = useState(() => localStorage.getItem('lang') || 'EN');
  return <TelegramActivationLayout lang={lang} setLang={setLang} />;
}
function setup({ path = 'accounts/manage', accounts = () => Promise.resolve({ data: list }), disconnectRequest = () => Promise.resolve(disconnected()), me = () => Promise.resolve({ data: user(b) }), resource, sharedHeader = false } = {}) {
  const post = vi.fn((url, ...args) => {
    if (url.endsWith('/linked-accounts')) return accounts(...args);
    if (url.endsWith('/accounts')) return accounts(...args);
    if (url.endsWith('/disconnect-account')) return disconnectRequest(...args);
    if (url.endsWith('/restore-session')) return Promise.resolve({ data: { restored: true, user: user(a) } });
    if (url.endsWith('/validate')) return Promise.resolve({ data: { valid: true } });
    if (url.endsWith('/link-status')) return Promise.resolve({ data: { valid: true, linked: false } });
    throw Error('Unexpected mutation');
  });
  const get = vi.fn((url, config) => {
    if (url === '/me') return me(config);
    if (resource) { const response = resource(url, config); if (response) return response; }
    if (url === '/me/recoverable-payment') return Promise.resolve({ data: { recoverable_payment: null } });
    if (url === '/me/addresses') return Promise.resolve({ data: { addresses: [] } });
    return Promise.resolve({ data: [] });
  });
  const api = { post, get, put: vi.fn(), delete: vi.fn(), patch: vi.fn() }; axios.create.mockReturnValue(api);
  render(<MemoryRouter initialEntries={[`/telegram-app/${path}`]}><NavigationProbe /><Routes><Route element={sharedHeader ? <SharedLayout /> : <Outlet />}><Route element={<TelegramSessionTransitionGate />}>
    <Route path="/telegram-app" element={<TelegramMiniApp />} />
    <Route path="/telegram-app/accounts" element={<TelegramAccounts />} />
    <Route path="/telegram-app/accounts/manage" element={<TelegramManageAccounts />} />
    <Route path="/telegram-app/switch-account" element={<TelegramSwitchAccount />} />
    <Route path="/telegram-app/shop" element={<TelegramShop />} />
    <Route path="/telegram-app/cart" element={<TelegramCart />} />
    <Route path="/telegram-app/orders" element={<TelegramOrders />} />
    <Route path="/telegram-app/checkout/shipping-address" element={<TelegramCheckoutShippingAddress />} />
    <Route path="/telegram-app/payment/:merchantTranId" element={<TelegramAbaPayment />} />
  </Route></Route></Routes></MemoryRouter>);
  return api;
}
function changeAppLanguage(code) {
  fireEvent.click(within(document.querySelector('.telegram-mini-app-header')).getByRole('combobox'));
  fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: code }));
}
async function selectAndConfirm(account = b) {
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`${account.name} ${account.email}`) }));
  fireEvent.click(screen.getByRole('button', { name: langData.EN.telegramManageDisconnect }));
  fireEvent.click(screen.getByRole('button', { name: account === a ? langData.EN.telegramManageDisconnectSignOut : langData.EN.telegramManageDisconnectAccount }));
}

it('routes the account menu Manage Account action to the Mini App profile', async () => {
  localStorage.setItem('lang', 'EN');
  setup({path:'shop', sharedHeader:true});
  fireEvent.click(screen.getByRole('button',{name:user(a).name}));
  const management=await screen.findByRole('link',{name:langData.EN.telegramAccountsTitle});
  expect(management).toHaveAttribute('href','/telegram-app/profile');
  const names=[langData.EN.myOrders,langData.EN.telegramAccountsTitle];
  const links=screen.getAllByRole('link').filter(link=>names.includes(link.textContent)).map(link=>link.textContent);
  expect(links).toEqual(names); expect(screen.getByRole('button',{name:langData.EN.telegramSignOut})).toBeInTheDocument();
  expect(screen.queryByRole('link',{name:langData.EN.telegramSwitchAccount})).not.toBeInTheDocument();
});
it('offers the existing Switch Account route from the Manage Accounts hub in EN/KH/CN', async () => {
  localStorage.setItem('lang', 'EN');
  setup({path:'accounts', sharedHeader:true});
  for (const code of ['EN','KH','CN']) {
    changeAppLanguage(code);
    expect(screen.getByRole('heading',{name:langData[code].telegramAccountsTitle})).toBeInTheDocument();
    expect(screen.getByRole('link',{name:langData[code].telegramSwitchAccount})).toHaveAttribute('href','/telegram-app/switch-account');
  }
});
it('uses linked-accounts only and displays all customer links, without guessing eligibility or exposing selectors', async () => {
  const api=setup(); await screen.findByRole('button',{name:new RegExp(c.email)});
  expect(api.post).toHaveBeenCalledExactlyOnceWith('/telegram-mini-app/linked-accounts',{init_data:'launch'},expect.objectContaining({headers:{Authorization:'Bearer switch-A'}}));
  for(const account of [a,b,c]) {
    expect(screen.getByRole('button',{name:new RegExp(account.email)})).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(account.link_id);
  }
});
it.each([a,b])('selection and Cancel make no mutation and explain data preservation for $name', async account => {
  const api=setup(); fireEvent.click(await screen.findByRole('button',{name:new RegExp(account.email)}));
  expect(api.post).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button',{name:langData.EN.telegramManageDisconnect}));
  expect(screen.getByText(langData.EN.telegramManageDataRemains)).toBeInTheDocument();
  expect(screen.getByText(account===a?langData.EN.telegramManageAllDevices:langData.EN.telegramAddStay)).toBeInTheDocument();
  expect(screen.getByRole('button',{name:account===a?langData.EN.telegramManageDisconnectSignOut:langData.EN.telegramManageDisconnectAccount})).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:langData.EN.cancel})); expect(api.post).toHaveBeenCalledTimes(1);
});
it('non-current success preserves A token, user, binding, generation and draft and refetches list', async () => {
  saveTelegramCheckoutDraft({selectedAddressId:9,paymentMethod:'ABA',deliveryNote:'A only'});
  const draft=sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY), storedUser=localStorage.getItem('user'), generation=getTelegramSessionGeneration();
  let removed=false;
  const api=setup({accounts:()=>Promise.resolve({data:removed?{current_account:a,accounts:list.accounts.filter(row=>row.link_id!==b.link_id)}:list}),disconnectRequest:()=>{removed=true;return Promise.resolve(disconnected());}});
  await selectAndConfirm(); await screen.findByText(langData.EN.telegramManageSuccess);
  await screen.findByRole('button',{name:new RegExp(c.email)});
  expect(screen.queryByRole('button',{name:new RegExp(b.email)})).not.toBeInTheDocument();
  expect(localStorage.getItem('token')).toBe('switch-A'); expect(localStorage.getItem('user')).toBe(storedUser);
  expect(getTelegramSessionUser()).toEqual(user(a)); expect(getTelegramSessionGeneration()).toBe(generation);
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBe(draft);
  expect(api.post.mock.calls.map(([url])=>url)).toEqual(['/telegram-mini-app/linked-accounts','/telegram-mini-app/disconnect-account','/telegram-mini-app/linked-accounts']);
  fireEvent.click(screen.getByRole('button',{name:'Go switch-account'}));
  await screen.findByRole('button',{name:new RegExp(c.email)}); expect(screen.queryByRole('button',{name:new RegExp(b.email)})).not.toBeInTheDocument();
});
it.each([false,true])('current success cleans session, returns to normal entry, including last link=%s', async last => {
  saveTelegramCheckoutDraft({selectedAddressId:9});
  axios.defaults.headers.common.Authorization='Bearer switch-A';
  const api=setup({accounts:()=>Promise.resolve({data:last?{current_account:a,accounts:[{...a,is_current:true}]}:list}),disconnectRequest:()=>Promise.resolve(disconnected(true))});
  await selectAndConfirm(a);
  await waitFor(()=>expect(screen.getByTestId('path')).toHaveTextContent(/^\/telegram-app$/));
  await screen.findByText(langData.EN.telegramEntrySubtitle);
  expect(localStorage.getItem('token')).toBeNull(); expect(localStorage.getItem('user')).toBeNull(); expect(getTelegramSessionUser()).toBeNull();
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toBeNull(); expect(axios.defaults.headers.common.Authorization).toBeUndefined();
  expect(api.post.mock.calls.filter(([url])=>url.endsWith('/disconnect-account'))).toHaveLength(1);
  expect(api.post.mock.calls.some(([url])=>url.endsWith('/login')||url.endsWith('/switch-account')||url==='/logout')).toBe(false);
});
it.each(['EN', 'KH', 'CN'])('stale launch shows neutral security guidance in %s and Back preserves the shopping session', async code => {
  saveTelegramCheckoutDraft({ selectedAddressId: 9 });
  const api = setup({accounts:()=>Promise.reject({response:{status:401,data:{code:'telegram_session_unverified'}}})});
  await screen.findByText(langData.EN.telegramManageReopen);
  changeLanguage(code);
  const t = langData[code];
  expect(screen.getByRole('heading', { name: t.telegramSwitchSecurityTitle })).toBeInTheDocument();
  expect(screen.getByText(t.telegramManageReopen)).toBeInTheDocument();
  const notice = screen.getByRole('status');
  expect(notice).toHaveClass('telegram-mini-app__security-notice');
  expect(notice.querySelector('.bi-shield-lock')).toHaveAttribute('aria-hidden', 'true');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(api.post).toHaveBeenCalledOnce();
  expect(api.post.mock.calls[0][0]).toBe('/telegram-mini-app/linked-accounts');
  expect(api.put).not.toHaveBeenCalled(); expect(api.patch).not.toHaveBeenCalled(); expect(api.delete).not.toHaveBeenCalled();
  const back = screen.getByRole('link', { name: t.back });
  expect(back).toHaveClass('telegram-mini-app__security-back');
  expect(back).toHaveAttribute('href', '/telegram-app/shop');
  expect(back.querySelector('.bi-arrow-left')).toHaveAttribute('aria-hidden', 'true');
  fireEvent.click(back);
  await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/telegram-app/shop'));
  expect(api.post).toHaveBeenCalledOnce();
  expect(localStorage.getItem('token')).toBe('switch-A');
  expect(getTelegramSessionUser()).toEqual(user(a));
  expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toContain('9');
});
it.each([[401,'telegram_session_unverified','telegramManageReopen'],[404,'telegram_account_not_found','telegramManageRejected'],[422,'telegram_account_request_invalid','telegramManageRejected']])('definite action rejection %s retains A and uses safe wording', async (status,code,key) => {
  saveTelegramCheckoutDraft({selectedAddressId:9});
  const api=setup({disconnectRequest:()=>Promise.reject({response:{status,data:{code,message:'private server internals'}}})});
  await selectAndConfirm(a); await screen.findByText(langData.EN[key]);
  expect(getTelegramSessionUser()).toEqual(user(a)); expect(sessionStorage.getItem(TELEGRAM_CHECKOUT_DRAFT_KEY)).toContain('9');
  expect(document.body.textContent).not.toContain('private server internals'); expect(api.post.mock.calls.filter(([url])=>url.endsWith('/disconnect-account'))).toHaveLength(1);
});
it('lost non-current response preserves A, offers refresh and never automatically retries', async () => {
  let removed=false;
  const api=setup({accounts:()=>Promise.resolve({data:removed?{current_account:a,accounts:list.accounts.filter(row=>row.link_id!==b.link_id)}:list}),disconnectRequest:()=>{removed=true;return Promise.reject(Error('offline'));}});
  await selectAndConfirm(); await screen.findByText(langData.EN.telegramManageUncertain);
  expect(getTelegramSessionUser()).toEqual(user(a));
  expect(api.post.mock.calls.filter(([url])=>url.endsWith('/linked-accounts'))).toHaveLength(1);
  fireEvent.click(screen.getByRole('button',{name:langData.EN.telegramManageRefresh}));
  await screen.findByRole('button',{name:new RegExp(c.email)});
  expect(screen.queryByRole('button',{name:new RegExp(b.email)})).not.toBeInTheDocument();
  expect(api.post.mock.calls.filter(([url])=>url.endsWith('/disconnect-account'))).toHaveLength(1);
});
it('lost current response fails closed and returns to entry without retry', async () => {
  const api=setup({disconnectRequest:()=>Promise.reject(Error('offline'))});
  await selectAndConfirm(a); await screen.findByText(langData.EN.telegramEntrySubtitle);
  expect(localStorage.getItem('token')).toBeNull(); expect(api.post.mock.calls.filter(([url])=>url.endsWith('/disconnect-account'))).toHaveLength(1);
});
it('blocks duplicates, selection and other customer UI until disconnect settles', async () => {
  const wait=deferred(); const api=setup({disconnectRequest:()=>wait.promise});
  fireEvent.click(await screen.findByRole('button',{name:new RegExp(b.email)}));
  fireEvent.click(screen.getByRole('button',{name:langData.EN.telegramManageDisconnect}));
  const button=screen.getByRole('button',{name:langData.EN.telegramManageDisconnectAccount});
  fireEvent.click(button); fireEvent.click(button);
  expect(screen.getByRole('button',{name:langData.EN.telegramManageDisconnecting})).toBeDisabled();
  expect(screen.queryByRole('button',{name:new RegExp(c.email)})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Go cart'}));
  expect(api.get.mock.calls.some(([url])=>url==='/cart')).toBe(false);
  await act(async()=>wait.resolve(disconnected()));
  expect(api.post.mock.calls.filter(([url])=>url.endsWith('/disconnect-account'))).toHaveLength(1);
});
it('blocks disconnect when another account-scoped mutation is still pending', async () => {
  const wait=deferred(); const running=trackTelegramMutation(()=>wait.promise);
  const api=setup(); await selectAndConfirm(); await screen.findByText(langData.EN.telegramManageBusy);
  expect(api.post.mock.calls.some(([url])=>url.endsWith('/disconnect-account'))).toBe(false);
  await act(async()=>wait.resolve()); await running;
});
it.each(['list','disconnect'])('late %s response cannot clear or overwrite a newer session', async mode => {
  const wait=deferred();
  setup(mode==='list'?{accounts:()=>wait.promise}:{disconnectRequest:()=>wait.promise});
  if(mode==='disconnect') await selectAndConfirm(a);
  else await act(async()=>Promise.resolve());
  await act(async()=>{clearTelegramSessionBinding();localStorage.setItem('token','newer-B');localStorage.setItem('user',JSON.stringify(user(b)));primeTelegramSessionBinding({initData:'launch',token:'newer-B',account:b,user:user(b)});window.dispatchEvent(new Event('userChanged'));});
  await act(async()=>wait.resolve(mode==='list'?{data:list}:disconnected(true)));
  expect(localStorage.getItem('token')).toBe('newer-B'); expect(getTelegramSessionUser()).toEqual(user(b));
  expect(screen.getByTestId('path')).toHaveTextContent('/telegram-app/accounts/manage');
  expect(screen.queryByRole('button',{name:new RegExp(a.email)})).not.toBeInTheDocument();
});
it('unmounted current action still clears revoked credentials and goes to entry safely', async () => {
  const wait=deferred(); setup({disconnectRequest:()=>wait.promise}); await selectAndConfirm(a);
  fireEvent.click(screen.getByRole('button',{name:'Go orders'}));
  await act(async()=>wait.resolve(disconnected(true)));
  await screen.findByText(langData.EN.telegramEntrySubtitle); expect(localStorage.getItem('token')).toBeNull();
});
it('EN/KH/CN confirmations and live Telegram theme preserve all behavior', async () => {
  const api=setup(); await screen.findByRole('button',{name:new RegExp(b.email)});
  for(const code of ['EN','KH','CN']) {
    changeLanguage(code); expect(screen.getByRole('heading',{name:langData[code].telegramManageTitle})).toBeInTheDocument();
    for(const account of [a,b]) {
      fireEvent.click(screen.getByRole('button',{name:new RegExp(account.email)}));
      fireEvent.click(screen.getByRole('button',{name:langData[code].telegramManageDisconnect}));
      expect(screen.getByText(langData[code].telegramManageDataRemains)).toBeInTheDocument();
      expect(screen.getByRole('button',{name:account===a?langData[code].telegramManageDisconnectSignOut:langData[code].telegramManageDisconnectAccount})).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button',{name:langData[code].cancel}));
    }
    expect(document.body.textContent).not.toContain('undefined');
  }
  expect(screen.getByRole('main')).toHaveAttribute('data-telegram-theme','dark');
  act(()=>{window.Telegram.WebApp.colorScheme='light';for(const [event,handler] of window.Telegram.WebApp.onEvent.mock.calls) if(event==='themeChanged') handler();});
  expect(screen.getByRole('main')).toHaveAttribute('data-telegram-theme','light'); expect(api.post).toHaveBeenCalledOnce();
});
it('list failure allows a read-only retry, and unmount cleans theme listeners', async () => {
  let failed=true; setup({accounts:()=>failed?Promise.reject(Error('offline')):Promise.resolve({data:list})});
  await screen.findByText(langData.EN.telegramSwitchLoadFailed); failed=false;fireEvent.click(screen.getByRole('button',{name:langData.EN.retry}));
  await screen.findByRole('button',{name:new RegExp(b.email)});
  const listener=window.Telegram.WebApp.onEvent.mock.calls.find(([event])=>event==='themeChanged')[1];
  fireEvent.click(screen.getByRole('button',{name:'Go shop'})); expect(window.Telegram.WebApp.offEvent).toHaveBeenCalledWith('themeChanged',listener);
});

it('direct reload restores the existing session before loading management with its bearer', async () => {
  clearTelegramSessionBinding(); const api=setup();
  await screen.findByRole('button',{name:new RegExp(b.email)});
  expect(api.post.mock.calls.map(([url])=>url)).toEqual(['/telegram-mini-app/restore-session','/telegram-mini-app/linked-accounts']);
  expect(getTelegramSessionUser()).toEqual(user(a));
});
it('missing session shows sign-in guidance without a management or login request', async () => {
  clearTelegramSessionBinding(); localStorage.removeItem('token'); const api=setup();
  await screen.findByText(langData.EN.bbsSignInAgain); expect(api.post).not.toHaveBeenCalled();
});
