import { useEffect, useState } from 'react';
import { platform } from '@platform';

// Sign-in state for display. Matchob is guest by default: the flow stays open
// without an account, and only live suggestions need sign-in. This only changes
// what the page shows. API Gateway still checks the token on every call.

export type AuthSession =
  | { status: 'off' }          // sign-in not enabled (extension, mock and demo builds)
  | { status: 'checking' }
  | { status: 'signedOut' }
  | { status: 'signedIn'; email: string | null };

/** The email claim from a Cognito ID token, or null. Display only: never trusted for access. */
export function idTokenEmail(token: string): string | null {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payload.length / 4) * 4, '='));
    const email = (JSON.parse(json) as { email?: unknown }).email;
    return typeof email === 'string' ? email : null;
  } catch {
    return null;
  }
}

export function useAuthSession(): AuthSession {
  const [session, setSession] = useState<AuthSession>(platform.auth.enabled ? { status: 'checking' } : { status: 'off' });
  useEffect(() => {
    if (!platform.auth.enabled) return;
    let active = true;
    void platform.auth.getIdToken().then((token) => {
      if (active) setSession(token ? { status: 'signedIn', email: idTokenEmail(token) } : { status: 'signedOut' });
    });
    return () => { active = false; };
  }, []);
  return session;
}
