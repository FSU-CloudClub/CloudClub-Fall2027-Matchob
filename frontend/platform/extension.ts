import { browser } from 'wxt/browser';
import { extensionAuth } from './auth/extensionCognito';
import { OPEN_IN_KEY, applyDefaultSurface, readDefaultSurface } from './surfacePreference';
import { copyTextToClipboard, createLocalStore, type Platform, type SessionStore, type Surfaces } from './types';

// Extension implementation (aliased as '@platform' by wxt.config.ts).

// chrome.storage.session: in memory, never written to disk, cleared when the browser closes.
// Falls back to memory only if unavailable.
const memory = new Map<string, unknown>();
const session = () => { try { return browser?.storage?.session ?? null; } catch { return null; } };

const sessionStore: SessionStore = {
  async get<T>(key: string) {
    const store = session();
    if (!store) return (memory.get(key) as T | undefined) ?? null;
    try { return ((await store.get(key))[key] as T | undefined) ?? null; } catch { return null; }
  },
  async set(key, value) {
    const store = session();
    if (!store) { memory.set(key, value); return; }
    try { await store.set({ [key]: value }); } catch { memory.set(key, value); }
  },
  async remove(key) {
    memory.delete(key);
    try { await session()?.remove(key); } catch { /* nothing saved */ }
  },
  async removeByPrefix(prefix, keep) {
    for (const key of [...memory.keys()]) if (key.startsWith(prefix) && key !== keep) memory.delete(key);
    const store = session();
    if (!store) return;
    try {
      const keys = Object.keys(await store.get(null)).filter((k) => k.startsWith(prefix) && k !== keep);
      if (keys.length) await store.remove(keys);
    } catch { /* nothing saved */ }
  },
  subscribe(prefix, onChange) {
    const store = session();
    if (!store?.onChanged) return () => {};
    // Fires in every extension page, including the one that wrote the value.
    const listener = (changes: Record<string, { newValue?: unknown }>) => {
      for (const [key, change] of Object.entries(changes)) {
        if (key.startsWith(prefix)) onChange(key, change.newValue ?? null);
      }
    };
    store.onChanged.addListener(listener);
    return () => store.onChanged.removeListener(listener);
  },
};

const surfaces: Surfaces = {
  openSidePanel() {
    // Called synchronously from the click handler so Chrome sees the user gesture.
    if (!browser.sidePanel?.open) return Promise.reject(new Error('The side panel requires a newer version of Chrome.'));
    return browser.sidePanel.open({ windowId: browser.windows.WINDOW_ID_CURRENT });
  },
  getDefault: readDefaultSurface,
  async setDefault(surface) {
    await browser.storage.local.set({ [OPEN_IN_KEY]: surface });
    // Apply now too; the background worker also applies it on change and at startup.
    await applyDefaultSurface(surface);
  },
};

export const platform: Platform = {
  kind: 'extension',
  capabilities: { autofill: true, sidePanel: true },
  surfaces,
  localStore: createLocalStore(),
  sessionStore,
  sessionStoreLifetime: 'until you close the browser',
  async openResumePreview(resume) {
    const url = new URL(browser.runtime.getURL('/resume-preview.html'));
    url.searchParams.set('id', resume.id);
    url.searchParams.set('name', resume.name);
    await browser.tabs.create({ url: url.href });
  },
  copyText: copyTextToClipboard,
  auth: extensionAuth(),
};
