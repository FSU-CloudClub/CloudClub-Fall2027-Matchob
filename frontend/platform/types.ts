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
}

/** Async store for sensitive data (resume text, suggestion decisions). Not written to long-term storage where the platform allows. */
export interface SessionStore {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
  /** Removes every key starting with `prefix`. */
  removeByPrefix(prefix: string): Promise<void>;
}

export interface Platform {
  kind: 'extension' | 'web';
  capabilities: {
    /** Scanning and filling job application pages (needs the extension). */
    autofill: boolean;
  };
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
