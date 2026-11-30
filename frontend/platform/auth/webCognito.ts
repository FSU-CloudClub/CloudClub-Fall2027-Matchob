import { disabledAuth, type AuthAdapter } from './types';

// Web sign-in: Cognito Hosted UI, authorization code flow with PKCE, using a normal
// page redirect (not chrome.identity). NOT ENABLED: it only turns on when
// WXT_AUTH_ENABLED=true and the Cognito settings are present. Never tested against a
// real user pool (none is configured yet).
//
// Callback URL to register on the Cognito app client (CallbackURLs and LogoutURLs in
// backend/SAMproject/templates/shared-template.yaml): WXT_WEB_AUTH_REDIRECT_URI, which
// defaults to the web app's own URL, e.g. http://localhost:5175/ for `npm run dev:web`
// and https://<web host>/ once deployed.

const env = import.meta.env;
const TOKENS_KEY = 'matchob.auth.tokens';
const PKCE_KEY = 'matchob.auth.pkce';

type Tokens = { idToken: string; expiresAt: number };

export type CognitoWebConfig = { domain: string; clientId: string; redirectUri: string };

export function readCognitoWebConfig(): CognitoWebConfig | null {
  const domain = (env.WXT_COGNITO_DOMAIN || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
  const clientId = env.WXT_COGNITO_CLIENT_ID || '';
  const redirectUri = env.WXT_WEB_AUTH_REDIRECT_URI || `${location.origin}${location.pathname.replace(/[^/]*$/, '')}`;
  return domain && clientId ? { domain, clientId, redirectUri } : null;
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function randomString(byteLength = 32): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(byteLength)));
}

/** S256 code challenge for a PKCE verifier. */
export async function codeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

export function authorizeUrl(config: CognitoWebConfig, state: string, challenge: string): string {
  const url = new URL(`https://${config.domain}/oauth2/authorize`);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: 'openid email profile',
    state,
    code_challenge_method: 'S256',
    code_challenge: challenge,
  }).toString();
  return url.href;
}

function readTokens(): Tokens | null {
  try { return JSON.parse(sessionStorage.getItem(TOKENS_KEY) ?? 'null'); } catch { return null; }
}

export function createWebCognitoAuth(config: CognitoWebConfig): AuthAdapter {
  return {
    enabled: true,
    async getIdToken() {
      const tokens = readTokens();
      // TODO(auth): refresh tokens. For now an expired token means signing in again.
      return tokens && tokens.expiresAt > Date.now() + 30_000 ? tokens.idToken : null;
    },
    async signIn() {
      const verifier = randomString(48);
      const state = randomString(16);
      sessionStorage.setItem(PKCE_KEY, JSON.stringify({ verifier, state }));
      location.assign(authorizeUrl(config, state, await codeChallenge(verifier)));
    },
    async signOut() {
      sessionStorage.removeItem(TOKENS_KEY);
      const url = new URL(`https://${config.domain}/logout`);
      url.search = new URLSearchParams({ client_id: config.clientId, logout_uri: config.redirectUri }).toString();
      location.assign(url.href);
    },
    async handleRedirect() {
      const params = new URLSearchParams(location.search);
      const code = params.get('code');
      if (!code) return;
      const saved = JSON.parse(sessionStorage.getItem(PKCE_KEY) ?? 'null') as { verifier: string; state: string } | null;
      sessionStorage.removeItem(PKCE_KEY);
      // Drop ?code&state from the address bar whatever happens next.
      history.replaceState(null, '', location.pathname);
      if (!saved || params.get('state') !== saved.state) throw new Error('Sign-in failed: the response did not match this browser’s request. Try again.');
      const response = await fetch(`https://${config.domain}/oauth2/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: config.clientId,
          code,
          redirect_uri: config.redirectUri,
          code_verifier: saved.verifier,
        }),
      });
      const data = await response.json().catch(() => null) as { id_token?: string; expires_in?: number } | null;
      if (!response.ok || !data?.id_token) throw new Error('Sign-in failed. Try again.');
      sessionStorage.setItem(TOKENS_KEY, JSON.stringify({ idToken: data.id_token, expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 }));
    },
  };
}

/** The web build's auth: disabled unless explicitly switched on and configured. */
export function webAuth(): AuthAdapter {
  if (env.WXT_AUTH_ENABLED !== 'true') return disabledAuth('Sign-in isn’t enabled yet.');
  const config = readCognitoWebConfig();
  return config ? createWebCognitoAuth(config) : disabledAuth('Sign-in is enabled but WXT_COGNITO_DOMAIN / WXT_COGNITO_CLIENT_ID are missing.');
}
