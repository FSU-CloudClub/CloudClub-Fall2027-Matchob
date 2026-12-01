import { browser } from 'wxt/browser';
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

// Extension sign-in: Cognito Hosted UI, authorization code flow with PKCE, through
// chrome.identity.launchWebAuthFlow. Only on when WXT_AUTH_ENABLED=true and the Cognito
// settings are present.
//
// The redirect URL is chrome.identity.getRedirectURL(): https://<extension-id>.chromiumapp.org/.
// The ID is pinned by the manifest key in wxt.config.ts, and that URL is registered in
// CallbackURLs and LogoutURLs (backend/SAMproject/templates/shared-template.yaml).
//
// The flow runs in the background service worker (entrypoints/background.ts): the popup
// closes as soon as the sign-in window takes focus, which would stop it halfway. Pages
// ask the worker by message and learn the result from the token store's change event.
//
// Tokens live in chrome.storage.session: memory only, cleared when the browser closes,
// shared by the popup, side panel and worker, and not readable by content scripts.

// Outside the 'matchob.' prefix that "Delete my data" clears (utils/flowState.tsx).
const TOKENS_KEY = 'matchobAuth.tokens';
export const AUTH_MESSAGE = 'matchob:auth';

type AuthRequest = { type: typeof AUTH_MESSAGE; action: 'signIn' | 'signOut' };
type AuthReply = { ok: true } | { ok: false; error: string };

function extensionConfig(): CognitoConfig | null {
  const cognito = readCognitoEnv(import.meta.env);
  return cognito ? { ...cognito, redirectUri: browser.identity.getRedirectURL() } : null;
}

const tokenStore: TokenStore = {
  async get() {
    return ((await browser.storage.session.get(TOKENS_KEY))[TOKENS_KEY] as Tokens | undefined) ?? null;
  },
  async set(tokens) { await browser.storage.session.set({ [TOKENS_KEY]: tokens }); },
  async clear() { await browser.storage.session.remove(TOKENS_KEY); },
};

// ── Background worker side ─────────────────────────────────────────────────

async function runSignIn(config: CognitoConfig) {
  const verifier = randomString(48);
  const state = randomString(16);
  const url = authorizeUrl(config, state, await codeChallenge(verifier));
  let redirectedTo: string | undefined;
  try {
    redirectedTo = await browser.identity.launchWebAuthFlow({ url, interactive: true });
  } catch {
    // Closing the window, or a redirect URL Cognito doesn't accept, both land here.
    throw new Error('Sign-in was cancelled or failed. Try again.');
  }
  if (!redirectedTo) throw new Error('Sign-in was cancelled or failed. Try again.');
  await tokenStore.set(await exchangeCode(config, codeFromRedirect(redirectedTo, state), verifier));
}

async function runSignOut(config: CognitoConfig) {
  await tokenStore.clear();
  // Ends the Hosted UI session too, so the next sign-in asks for the password. Cognito
  // redirects straight back, so no window is needed; if this fails, tokens are gone anyway.
  try { await browser.identity.launchWebAuthFlow({ url: logoutUrl(config), interactive: false }); } catch { /* signed out locally */ }
}

/** Called once from entrypoints/background.ts. */
export function registerAuthHandler() {
  if (import.meta.env.WXT_AUTH_ENABLED !== 'true') return;
  const config = extensionConfig();
  if (!config) return;
  browser.runtime.onMessage.addListener((message: unknown, _sender, sendResponse: (reply: AuthReply) => void) => {
    const request = message as Partial<AuthRequest> | null;
    if (request?.type !== AUTH_MESSAGE) return undefined;
    const run = request.action === 'signOut' ? runSignOut : runSignIn;
    run(config)
      .then(() => sendResponse({ ok: true }))
      .catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Sign-in failed.' }));
    return true; // Keeps the channel open for the async reply.
  });
}

// ── Page side (popup, side panel, resume preview) ──────────────────────────

async function ask(action: AuthRequest['action']) {
  const reply = await browser.runtime.sendMessage({ type: AUTH_MESSAGE, action } satisfies AuthRequest) as AuthReply | undefined;
  if (!reply) throw new Error('Sign-in isn’t available. Reload the extension and try again.');
  if (!reply.ok) throw new Error(reply.error);
}

export function extensionAuth(): AuthAdapter {
  if (import.meta.env.WXT_AUTH_ENABLED !== 'true') return disabledAuth('Sign-in isn’t enabled in this build.');
  const config = extensionConfig();
  if (!config) return disabledAuth('Sign-in is enabled but WXT_COGNITO_DOMAIN / WXT_COGNITO_CLIENT_ID are missing.');
  return {
    enabled: true,
    getIdToken: createIdTokenGetter(config, tokenStore),
    signIn: () => ask('signIn'),
    signOut: () => ask('signOut'),
    handleRedirect: async () => {},
    clearSession: () => tokenStore.clear(),
    subscribe(onChange) {
      const listener = (changes: Record<string, unknown>) => { if (TOKENS_KEY in changes) onChange(); };
      browser.storage.session.onChanged.addListener(listener);
      return () => browser.storage.session.onChanged.removeListener(listener);
    },
  };
}
