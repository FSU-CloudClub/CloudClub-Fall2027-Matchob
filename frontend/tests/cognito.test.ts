import { describe, expect, it, vi } from 'vitest';
import {
  authorizeUrl,
  codeChallenge,
  codeFromRedirect,
  createIdTokenGetter,
  exchangeCode,
  logoutUrl,
  readCognitoEnv,
  type TokenStore,
  type Tokens,
} from '../platform/auth/cognito';
import { apiBaseUrl, isLocalUrl } from '../services/http';

const config = { domain: 'matchob-dev.auth.us-east-1.amazoncognito.com', clientId: 'client123', redirectUri: 'https://abc.chromiumapp.org/' };

function memoryStore(initial: Tokens | null = null): TokenStore & { value: Tokens | null } {
  const store = {
    value: initial,
    async get() { return store.value; },
    async set(tokens: Tokens) { store.value = tokens; },
    async clear() { store.value = null; },
  };
  return store;
}

const tokenReply = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

describe('Cognito config', () => {
  it('reads the domain without scheme or trailing slash, and needs both values', () => {
    expect(readCognitoEnv({ WXT_COGNITO_DOMAIN: 'https://x.auth.us-east-1.amazoncognito.com/', WXT_COGNITO_CLIENT_ID: 'c' }))
      .toEqual({ domain: 'x.auth.us-east-1.amazoncognito.com', clientId: 'c' });
    expect(readCognitoEnv({ WXT_COGNITO_DOMAIN: 'x' })).toBeNull();
    expect(readCognitoEnv({ WXT_COGNITO_CLIENT_ID: 'c' })).toBeNull();
  });
});

describe('Hosted UI URLs', () => {
  it('authorize: code flow with PKCE S256 and the registered redirect', async () => {
    const challenge = await codeChallenge('verifier');
    const url = new URL(authorizeUrl(config, 'state1', challenge));
    expect(url.origin + url.pathname).toBe('https://matchob-dev.auth.us-east-1.amazoncognito.com/oauth2/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: 'code', client_id: 'client123', redirect_uri: 'https://abc.chromiumapp.org/',
      scope: 'openid email profile', state: 'state1', code_challenge_method: 'S256', code_challenge: challenge,
    });
  });

  it('PKCE challenge matches the RFC 7636 example', async () => {
    expect(await codeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });

  it('logout returns to the same redirect URL', () => {
    const url = new URL(logoutUrl(config));
    expect(url.pathname).toBe('/logout');
    expect(url.searchParams.get('logout_uri')).toBe('https://abc.chromiumapp.org/');
    expect(url.searchParams.get('client_id')).toBe('client123');
  });
});

describe('codeFromRedirect', () => {
  it('returns the code when the state matches', () => {
    expect(codeFromRedirect('https://abc.chromiumapp.org/?code=c1&state=s1', 's1')).toBe('c1');
  });
  it('rejects a different state, a missing code, or a Cognito error', () => {
    expect(() => codeFromRedirect('https://abc.chromiumapp.org/?code=c1&state=other', 's1')).toThrow(/did not match/);
    expect(() => codeFromRedirect('https://abc.chromiumapp.org/?state=s1', 's1')).toThrow(/did not match/);
    expect(() => codeFromRedirect('https://abc.chromiumapp.org/?error=access_denied&state=s1', 's1')).toThrow(/cancelled/);
  });
});

describe('token exchange', () => {
  it('posts the code and verifier without a client secret', async () => {
    const fetchImpl = tokenReply({ id_token: 'id1', refresh_token: 'r1', expires_in: 3600 });
    const tokens = await exchangeCode(config, 'code1', 'verifier1', fetchImpl, 1_000);
    expect(tokens).toEqual({ idToken: 'id1', refreshToken: 'r1', expiresAt: 3_601_000 });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://matchob-dev.auth.us-east-1.amazoncognito.com/oauth2/token');
    expect(Object.fromEntries(new URLSearchParams(init.body as URLSearchParams))).toEqual({
      client_id: 'client123', grant_type: 'authorization_code', code: 'code1',
      redirect_uri: 'https://abc.chromiumapp.org/', code_verifier: 'verifier1',
    });
  });

  it('fails with a user-facing message when Cognito refuses', async () => {
    await expect(exchangeCode(config, 'bad', 'v', tokenReply({ error: 'invalid_grant' }, 400))).rejects.toThrow('Sign-in failed. Try again.');
  });
});

describe('getIdToken', () => {
  it('returns a fresh token without calling Cognito', async () => {
    const fetchImpl = tokenReply({});
    const getIdToken = createIdTokenGetter(config, memoryStore({ idToken: 'id1', refreshToken: 'r1', expiresAt: Date.now() + 3_600_000 }), fetchImpl);
    expect(await getIdToken()).toBe('id1');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('refreshes an expiring token once for concurrent callers and keeps the refresh token', async () => {
    const store = memoryStore({ idToken: 'old', refreshToken: 'r1', expiresAt: Date.now() + 1_000 });
    const fetchImpl = tokenReply({ id_token: 'new', expires_in: 3600 });
    const getIdToken = createIdTokenGetter(config, store, fetchImpl);
    expect(await Promise.all([getIdToken(), getIdToken()])).toEqual(['new', 'new']);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(store.value?.refreshToken).toBe('r1');
  });

  it('signs out when the refresh fails or there is no refresh token', async () => {
    const failing = memoryStore({ idToken: 'old', refreshToken: 'r1', expiresAt: 0 });
    expect(await createIdTokenGetter(config, failing, tokenReply({}, 400))()).toBeNull();
    expect(failing.value).toBeNull();
    const noRefresh = memoryStore({ idToken: 'old', expiresAt: 0 });
    expect(await createIdTokenGetter(config, noRefresh, tokenReply({}))()).toBeNull();
    expect(noRefresh.value).toBeNull();
  });

  it('null when signed out', async () => {
    expect(await createIdTokenGetter(config, memoryStore(), tokenReply({}))()).toBeNull();
  });
});

describe('API base URLs', () => {
  it('each service uses its own deployed URL, falling back to the local backend', () => {
    const vars = {
      WXT_PROFILE_API_URL: 'https://p.execute-api.us-east-1.amazonaws.com/dev/',
      WXT_RESUMES_API_URL: 'https://r.execute-api.us-east-1.amazonaws.com/dev',
    };
    expect(apiBaseUrl('profile', vars)).toBe('https://p.execute-api.us-east-1.amazonaws.com/dev');
    expect(apiBaseUrl('resumes', vars)).toBe('https://r.execute-api.us-east-1.amazonaws.com/dev');
    expect(apiBaseUrl('profile', { WXT_API_BASE_URL: 'http://localhost:4000' })).toBe('http://localhost:4000');
    expect(apiBaseUrl('resumes', {})).toBe('http://localhost:3001');
  });

  it('only localhost counts as local', () => {
    expect(isLocalUrl('http://localhost:5175/live-profile')).toBe(true);
    expect(isLocalUrl('http://127.0.0.1:3001')).toBe(true);
    expect(isLocalUrl('https://p.execute-api.us-east-1.amazonaws.com/dev')).toBe(false);
    expect(isLocalUrl('not a url')).toBe(false);
  });
});
