import { webAuth } from './auth/webCognito';
import { copyTextToClipboard, createLocalStore, type Platform, type SessionStore } from './types';

// Web implementation (aliased as '@platform' by vite.web.config.ts). No chrome.* here.

// sessionStorage: kept for this tab (survives reloads), cleared when the tab closes.
const sessionStore: SessionStore = {
  async get<T>(key: string) {
    try { return JSON.parse(sessionStorage.getItem(key) ?? 'null') as T | null; } catch { return null; }
  },
  async set(key, value) {
    try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* not persisted */ }
  },
  async remove(key) {
    try { sessionStorage.removeItem(key); } catch { /* nothing saved */ }
  },
  async removeByPrefix(prefix, keep) {
    try {
      const keys: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i);
        if (key?.startsWith(prefix) && key !== keep) keys.push(key);
      }
      for (const key of keys) sessionStorage.removeItem(key);
    } catch { /* nothing saved */ }
  },
  // sessionStorage belongs to one tab, so no other page can change it.
  subscribe: () => () => {},
};

export const platform: Platform = {
  kind: 'web',
  capabilities: { autofill: false, sidePanel: false },
  surfaces: null,
  localStore: createLocalStore(),
  sessionStore,
  sessionStoreLifetime: 'until you close this tab',
  async openResumePreview(resume) {
    const url = new URL('resume-preview.html', location.href);
    url.searchParams.set('id', resume.id);
    url.searchParams.set('name', resume.name);
    // ('noopener' would make window.open return null even on success, so clear opener instead.)
    const opened = window.open(url.href, '_blank');
    if (!opened) throw new Error('The preview was blocked. Allow pop-ups for this site.');
    opened.opener = null;
  },
  copyText: copyTextToClipboard,
  auth: webAuth(),
};
