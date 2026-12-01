// Cognito Hosted UI, authorization code flow with PKCE. Shared by the web sign-in
// (page redirect, webCognito.ts) and the extension sign-in (chrome.identity,
// extensionCognito.ts). No chrome.* or DOM-location code here.
//
// The app client has no secret, so the token endpoint takes client_id alone. Its
// callback and logout URLs are in backend/SAMproject/templates/shared-template.yaml.

export type CognitoConfig = { domain: string; clientId: string; redirectUri: string };

export type Tokens = {
  idToken: string;
  /** Kept to get a new ID token when this one expires. Absent if Cognito didn't send one. */
  refreshToken?: string;
  /** Epoch ms. */
  expiresAt: number;
};

/** Cognito domain and client ID from the env, or null if either is missing. */
export function readCognitoEnv(env: Record<string, string | undefined>): { domain: string; clientId: string } | null {
  const domain = (env.WXT_COGNITO_DOMAIN || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
  const clientId = env.WXT_COGNITO_CLIENT_ID || '';
  return domain && clientId ? { domain, clientId } : null;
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

export function authorizeUrl(config: CognitoConfig, state: string, challenge: string): string {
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

/** Ends the Hosted UI session too, so the next sign-in asks for the password again. */
export function logoutUrl(config: CognitoConfig): string {
  const url = new URL(`https://${config.domain}/logout`);
  url.search = new URLSearchParams({ client_id: config.clientId, logout_uri: config.redirectUri }).toString();
  return url.href;
}

/**
 * Reads the code from the URL Cognito redirected to, after checking `state`.
 * Throws a user-facing message on a mismatch or a Cognito error (e.g. the user cancelled).
 */
export function codeFromRedirect(redirectedTo: string, expectedState: string): string {
  const params = new URL(redirectedTo).searchParams;
  if (params.get('error')) throw new Error('Sign-in was cancelled or failed. Try again.');
  const code = params.get('code');
  if (!code || params.get('state') !== expectedState) {
    throw new Error('Sign-in failed: the response did not match this browser’s request. Try again.');
  }
  return code;
}

async function tokenRequest(config: CognitoConfig, params: Record<string, string>, fetchImpl: typeof fetch) {
  let response: Response;
  try {
    response = await fetchImpl(`https://${config.domain}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: config.clientId, ...params }),
    });
  } catch {
    throw new Error('Cannot reach the sign-in service. Check your connection and try again.');
  }
  const data = await response.json().catch(() => null) as
    { id_token?: string; refresh_token?: string; expires_in?: number } | null;
  if (!response.ok || !data?.id_token) throw new Error('Sign-in failed. Try again.');
  return data as { id_token: string; refresh_token?: string; expires_in?: number };
}

/** Exchanges the authorization code (plus the PKCE verifier) for tokens. */
export async function exchangeCode(config: CognitoConfig, code: string, verifier: string, fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<Tokens> {
  const data = await tokenRequest(config, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: config.redirectUri,
    code_verifier: verifier,
  }, fetchImpl);
  return { idToken: data.id_token, refreshToken: data.refresh_token, expiresAt: now + (data.expires_in ?? 3600) * 1000 };
}

/** A new ID token from the refresh token. Cognito doesn't send a new refresh token, so the old one is kept. */
export async function refreshTokens(config: CognitoConfig, refreshToken: string, fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<Tokens> {
  const data = await tokenRequest(config, { grant_type: 'refresh_token', refresh_token: refreshToken }, fetchImpl);
  return { idToken: data.id_token, refreshToken: data.refresh_token ?? refreshToken, expiresAt: now + (data.expires_in ?? 3600) * 1000 };
}

export interface TokenStore {
  get(): Promise<Tokens | null>;
  set(tokens: Tokens): Promise<void>;
  clear(): Promise<void>;
}

/** Leaves a margin so a token doesn't expire between this check and API Gateway's. */
const EXPIRY_MARGIN_MS = 60_000;

/**
 * The current ID token, refreshed when it's close to expiring. Null when signed out or the
 * refresh fails (the stored tokens are then cleared, so the user is asked to sign in).
 * Concurrent callers share one refresh.
 */
export function createIdTokenGetter(config: CognitoConfig, store: TokenStore, fetchImpl: typeof fetch = fetch) {
  let pending: Promise<string | null> | null = null;
  return function getIdToken(): Promise<string | null> {
    pending ??= (async () => {
      const tokens = await store.get();
      if (!tokens) return null;
      if (tokens.expiresAt > Date.now() + EXPIRY_MARGIN_MS) return tokens.idToken;
      if (!tokens.refreshToken) { await store.clear(); return null; }
      try {
        const next = await refreshTokens(config, tokens.refreshToken, fetchImpl);
        await store.set(next);
        return next.idToken;
      } catch {
        await store.clear();
        return null;
      }
    })().finally(() => { pending = null; });
    return pending;
  };
}
