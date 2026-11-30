import type { AuthAdapter } from './auth/types';

// The only way shared code reaches browser-specific features. Shared code imports
// `platform` from '@platform'; each build points that alias at one implementation:
//   WXT (extension) → platform/extension.ts   (wxt.config.ts)
//   Vite (web app)  → platform/web.ts         (vite.web.config.ts)
// So `wxt/browser` and chrome.* can never end up in the web bundle.

/** Synchronous key-value store for small, non-sensitive data (drafts, settings). Persistent. */
export interface LocalStore {
  get<T>(key: string): T | null;
  set(key: string, value: unknown): void;
  remove(key: string): void;
  /**
   * Calls `onChange` when ANOTHER page (popup ↔ side panel, or another web tab) changes
   * `key`. Changes made by this page are not reported. Returns an unsubscribe function.
   */
  subscribe<T>(key: string, onChange: (value: T | null) => void): () => void;
}

/** Async store for sensitive data (resume text, suggestion decisions). Not written to long-term storage where the platform allows. */
export interface SessionStore {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
  /** Removes every key starting with `prefix`, except `keep` if given. */
  removeByPrefix(prefix: string, keep?: string): Promise<void>;
  /**
   * Calls `onChange` for changes to keys starting with `prefix`. May also report this
   * page's own writes, so listeners must ignore values they already have.
   * Returns an unsubscribe function. (Web: sessionStorage is per tab, so nothing to report.)
   */
  subscribe(prefix: string, onChange: (key: string, value: unknown) => void): () => void;
}

export type Surface = 'popup' | 'sidePanel';

/** Extension-only: the popup and side panel surfaces and the "Open Matchob in" preference. */
export interface Surfaces {
  /** Opens the side panel in this window. Must be called directly from a click handler (user gesture). */
  openSidePanel(): Promise<void>;
  getDefault(): Promise<Surface>;
  /** Saves the preference and applies it to the toolbar icon. */
  setDefault(surface: Surface): Promise<void>;
}

export interface Platform {
  kind: 'extension' | 'web';
  capabilities: {
    /** Scanning and filling job application pages (needs the extension). */
    autofill: boolean;
    /** A side panel exists (extension only). Gates every side-panel control. */
    sidePanel: boolean;
  };
  /** Present only when capabilities.sidePanel is true. */
  surfaces: Surfaces | null;
  localStore: LocalStore;
  sessionStore: SessionStore;
  /** Plain-language description of how long sessionStore keeps data, for UI copy. */
  sessionStoreLifetime: string;
  openResumePreview(resume: { id: string; name: string }): Promise<void>;
  copyText(text: string): Promise<void>;
  auth: AuthAdapter;
}

/** localStorage-backed LocalStore; works on web pages and extension pages. */
export function createLocalStore(): LocalStore {
  return {
    get<T>(key: string): T | null {
      try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null; } catch { return null; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable: not persisted */ }
    },
    remove(key) {
      try { localStorage.removeItem(key); } catch { /* nothing saved */ }
    },
    subscribe<T>(key: string, onChange: (value: T | null) => void) {
      // The `storage` event fires in every OTHER same-origin page: the popup and side
      // panel share the extension origin, and web tabs share the site origin.
      const listener = (event: StorageEvent) => {
        if (event.storageArea !== localStorage) return;
        // key === null means localStorage.clear(): treat as a change to every key.
        if (event.key !== null && event.key !== key) return;
        let value: T | null = null;
        try { value = event.key === null ? null : JSON.parse(event.newValue ?? 'null') as T | null; } catch { value = null; }
        onChange(value);
      };
      window.addEventListener('storage', listener);
      return () => window.removeEventListener('storage', listener);
    },
  };
}

/** Clipboard write with a fallback for contexts where navigator.clipboard is unavailable. */
export async function copyTextToClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    // Fall through to the legacy path.
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
  document.body.append(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  if (!ok) throw new Error('Copy failed. Select the text and copy it manually.');
}
