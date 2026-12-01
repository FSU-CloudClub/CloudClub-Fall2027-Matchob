import {
  authorizeUrl,
  codeChallenge,
  codeFromRedirect,
  createIdTokenGetter,
  exchangeCode,
  logoutUrl,
  randomString,
  readCognitoEnv,
  type CognitoConfig,
  type TokenStore,
  type Tokens,
} from './cognito';
import { disabledAuth, type AuthAdapter } from './types';

// Web sign-in: Cognito Hosted UI, authorization code flow with PKCE, using a normal
// page redirect (not chrome.identity). Only on when WXT_AUTH_ENABLED=true and the
// Cognito settings are present.
//
// Callback URL registered on the Cognito app client (CallbackURLs and LogoutURLs in
// backend/SAMproject/templates/shared-template.yaml): WXT_WEB_AUTH_REDIRECT_URI, which
// defaults to the web app's own URL, e.g. http://localhost:5175/ for `npm run dev:web`.
// A deployed web host needs its URL added there too.

const env = import.meta.env;
// Outside the 'matchob.' prefix that "Delete my data" clears (utils/flowState.tsx).
const TOKENS_KEY = 'matchobAuth.tokens';
const PKCE_KEY = 'matchobAuth.pkce';

export function readCognitoWebConfig(): CognitoConfig | null {
  const cognito = readCognitoEnv(env);
  if (!cognito) return null;
  const redirectUri = env.WXT_WEB_AUTH_REDIRECT_URI || `${location.origin}${location.pathname.replace(/[^/]*$/, '')}`;
  return { ...cognito, redirectUri };
}

// sessionStorage: this tab only, cleared when it closes. Listeners are this page's own,
// since no other page can change this tab's sessionStorage.
function sessionTokenStore(notify: () => void): TokenStore {
  return {
    async get() {
      try { return JSON.parse(sessionStorage.getItem(TOKENS_KEY) ?? 'null') as Tokens | null; } catch { return null; }
    },
    async set(tokens) { sessionStorage.setItem(TOKENS_KEY, JSON.stringify(tokens)); notify(); },
    async clear() { sessionStorage.removeItem(TOKENS_KEY); notify(); },
  };
}

export function createWebCognitoAuth(config: CognitoConfig): AuthAdapter {
  const listeners = new Set<() => void>();
  const store = sessionTokenStore(() => listeners.forEach((listener) => listener()));
  return {
    enabled: true,
    getIdToken: createIdTokenGetter(config, store),
    async signIn() {
      const verifier = randomString(48);
      const state = randomString(16);
      sessionStorage.setItem(PKCE_KEY, JSON.stringify({ verifier, state }));
      location.assign(authorizeUrl(config, state, await codeChallenge(verifier)));
    },
    async signOut() {
      await store.clear();
      location.assign(logoutUrl(config));
    },
    async handleRedirect() {
      const params = new URLSearchParams(location.search);
      if (!params.get('code') && !params.get('error')) return;
      const saved = JSON.parse(sessionStorage.getItem(PKCE_KEY) ?? 'null') as { verifier: string; state: string } | null;
      sessionStorage.removeItem(PKCE_KEY);
      const redirectedTo = location.href;
      // Drop ?code&state from the address bar whatever happens next.
      history.replaceState(null, '', location.pathname);
      if (!saved) throw new Error('Sign-in failed: the response did not match this browser’s request. Try again.');
      const code = codeFromRedirect(redirectedTo, saved.state);
      await store.set(await exchangeCode(config, code, saved.verifier));
    },
    clearSession: () => store.clear(),
    subscribe(onChange) {
      listeners.add(onChange);
      return () => { listeners.delete(onChange); };
    },
  };
}

/** The web build's auth: disabled unless explicitly switched on and configured. */
export function webAuth(): AuthAdapter {
  if (env.WXT_AUTH_ENABLED !== 'true') return disabledAuth('Sign-in isn’t enabled yet.');
  const config = readCognitoWebConfig();
  return config ? createWebCognitoAuth(config) : disabledAuth('Sign-in is enabled but WXT_COGNITO_DOMAIN / WXT_COGNITO_CLIENT_ID are missing.');
}
