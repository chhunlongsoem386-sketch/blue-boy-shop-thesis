import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { initializeTheme, createThemeStore } from '../src/utils/theme.js';
import viteConfig from '../vite.config.js';

function environment(saved, dark = false, blocked = false) {
  const values = new Map(saved === undefined ? [] : [['bbs.theme', saved]]);
  const mediaListeners = new Set();
  const events = new Map();
  const media = {
    matches: dark,
    addEventListener: (_, listener) => mediaListeners.add(listener),
    removeEventListener: (_, listener) => mediaListeners.delete(listener),
  };
  const browser = {
    document: { documentElement: { dataset: {}, style: {} } },
    get localStorage() {
      if (blocked) throw new Error('Storage blocked');
      return storage;
    },
    matchMedia: () => media,
    addEventListener: (name, listener) => events.set(name, listener),
    removeEventListener: name => events.delete(name),
  };
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  return { browser, values, mediaListeners, events,
    osChange(dark) { media.matches = dark; [...mediaListeners].forEach(listener => listener()); },
  };
}

const cases = [
  [undefined, true, false, 'light', 'light'],
  ['light', true, false, 'light', 'light'],
  ['dark', false, false, 'dark', 'dark'],
  ['system', false, false, 'system', 'light'],
  ['system', true, false, 'system', 'dark'],
  ['invalid', true, false, 'light', 'light'],
  ['dark', true, true, 'light', 'light'],
];
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const plugin = viteConfig.plugins.find(plugin => plugin.name === 'bbs-theme-initialization');
const transformed = plugin.transformIndexHtml.handler(html);
const script = transformed.match(/<script>([\s\S]*?)<\/script>/)[1];
for (const [saved, dark, blocked, preference, resolved] of cases) {
  test(`bootstrap/provider agree: ${saved}, OS dark=${dark}, storage blocked=${blocked}`, () => {
    const early = environment(saved, dark, blocked);
    vm.runInNewContext(script, { window: early.browser });
    const mounted = environment(saved, dark, blocked);
    const store = createThemeStore(mounted.browser);
    assert.deepEqual(store.getSnapshot(), { themePreference: preference, resolvedTheme: resolved });
    assert.deepEqual(early.browser.document.documentElement, mounted.browser.document.documentElement);
    assert.equal(early.browser.document.documentElement.style.colorScheme, resolved);
    assert.equal(early.browser.document.documentElement.dataset.theme, resolved);
  });
}
test('bootstrap precedes styles and React entry; no module/deferred execution', () => {
  assert.ok(transformed.indexOf('<script>') < transformed.indexOf('<link'));
  assert.ok(transformed.indexOf('<script>') < transformed.indexOf('type="module"'));
});
test('System tracks OS, explicit preferences ignore OS, subscription cleanup works', () => {
  const env = environment('system');
  const store = createThemeStore(env.browser);
  let changes = 0;
  const unsubscribe = store.subscribe(() => changes++);
  env.osChange(true);
  assert.equal(store.getSnapshot().resolvedTheme, 'dark');
  store.setThemePreference('light');
  assert.equal(env.mediaListeners.size, 0);
  env.osChange(false); env.osChange(true);
  assert.equal(store.getSnapshot().resolvedTheme, 'light');
  store.setThemePreference('dark');
  env.osChange(false);
  assert.equal(store.getSnapshot().resolvedTheme, 'dark');
  store.setThemePreference('system');
  assert.equal(store.getSnapshot().resolvedTheme, 'light');
  assert.equal(env.values.get('bbs.theme'), 'system');
  assert.equal(initializeTheme(env.browser).resolvedTheme, 'light');
  assert.ok(changes >= 4);
  unsubscribe();
  assert.equal(env.mediaListeners.size, 0);
  assert.equal(env.events.size, 0);
  const again = store.subscribe(() => {});
  assert.equal(env.mediaListeners.size, 1);
  again();
});
test('blocked storage still permits an in-memory preference', () => {
  const { browser } = environment(undefined, false, true);
  const store = createThemeStore(browser);
  assert.doesNotThrow(() => store.setThemePreference('dark'));
  assert.equal(store.getSnapshot().resolvedTheme, 'dark');
  store.setThemePreference('invalid');
  assert.equal(store.getSnapshot().resolvedTheme, 'light');
});
test('cross-tab changes, invalid values, and clear synchronize without touching auth', () => {
  const env = environment('light');
  env.values.set('token', 'untouched');
  const store = createThemeStore(env.browser);
  const stop = store.subscribe(() => {});
  env.events.get('storage')({ key: 'bbs.theme', newValue: 'dark' });
  assert.equal(store.getSnapshot().resolvedTheme, 'dark');
  env.events.get('storage')({ key: 'token', newValue: null });
  assert.equal(store.getSnapshot().resolvedTheme, 'dark');
  env.events.get('storage')({ key: 'bbs.theme', newValue: 'bad' });
  assert.equal(store.getSnapshot().resolvedTheme, 'light');
  store.setThemePreference('dark');
  env.events.get('storage')({ key: null });
  assert.equal(store.getSnapshot().resolvedTheme, 'light');
  assert.equal(env.values.get('token'), 'untouched');
  stop();
});
test('System supports older media listeners and missing matchMedia', () => {
  const env = environment('system');
  const media = env.browser.matchMedia();
  media.addListener = listener => env.mediaListeners.add(listener);
  media.removeListener = listener => env.mediaListeners.delete(listener);
  delete media.addEventListener;
  delete media.removeEventListener;
  const store = createThemeStore(env.browser);
  const stop = store.subscribe(() => {});
  env.osChange(true);
  assert.equal(store.getSnapshot().resolvedTheme, 'dark');
  stop();
  assert.equal(env.mediaListeners.size, 0);
  delete env.browser.matchMedia;
  assert.equal(createThemeStore(env.browser).getSnapshot().resolvedTheme, 'light');
});
