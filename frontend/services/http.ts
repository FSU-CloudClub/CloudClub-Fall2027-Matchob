import { platform } from '@platform';

// JSON requests to the resumes and profile APIs (backend mode "api").
//
// Deployed, each service has its own API Gateway, so each has its own URL:
//   WXT_RESUMES_API_URL / WXT_PROFILE_API_URL (the stack outputs ResumesApiUrl / ProfileApiUrl).
// Locally, backend/SAMproject/dev.py serves both on one port: WXT_API_BASE_URL
// (default http://localhost:3001) is used for whichever of the two isn't set.
//
// With sign-in on, every call sends the Cognito ID token, which API Gateway checks.
// Without it, only a localhost backend is allowed, with the test identity X-Local-User.

export type ApiService = 'resumes' | 'profile';

const env = import.meta.env;
const fallbackBase = env.WXT_API_BASE_URL || 'http://localhost:3001';

export function apiBaseUrl(service: ApiService, vars: Record<string, string | undefined> = env): string {
  const specific = service === 'resumes' ? vars.WXT_RESUMES_API_URL : vars.WXT_PROFILE_API_URL;
  return (specific || vars.WXT_API_BASE_URL || 'http://localhost:3001').replace(/\/$/, '');
}

export function isLocalUrl(url: string): boolean {
  try { return ['localhost', '127.0.0.1'].includes(new URL(url).hostname); } catch { return false; }
}

const localUser = env.WXT_LOCAL_USER || '12345';

export async function request<T>(service: ApiService, path: string, method = 'GET', body?: unknown): Promise<T> {
  const auth = platform.auth;
  const base = apiBaseUrl(service);
  const isLocal = isLocalUrl(base);
  if (!isLocal && !auth.enabled) {
    throw new Error('The deployed backend needs sign-in. Set WXT_AUTH_ENABLED=true, or use a localhost API URL.');
  }
  const token = auth.enabled ? await auth.getIdToken() : null;
  if (auth.enabled && !token) throw new Error('Please sign in again.');
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: token } : { 'X-Local-User': localUser }),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw new Error(isLocal && base === fallbackBase.replace(/\/$/, '') && !auth.enabled
      ? 'Cannot reach the local backend. Start backend/SAMproject/dev.py and try again.'
      : 'Cannot reach Matchob’s servers. Check your connection and try again.');
  }
  if (response.status === 401 && auth.enabled) {
    // API Gateway rejected the token (expired or revoked): forget it so the app asks to sign in.
    await auth.clearSession();
    throw new Error('Please sign in again.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || data?.message || `Request failed (${response.status})`);
  }
  if (data === null) throw new Error('The backend returned an invalid response.');
  return data as T;
}
