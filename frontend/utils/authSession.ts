import { useEffect, useState } from 'react';
import { platform } from '@platform';

// Sign-in state for display. With the deployed backend, the profile, resumes and live
// suggestions all need sign-in (ProfileGate asks first). With the local or mock backend,
// only live suggestions do. This only changes what the page shows: API Gateway still
// checks the token on every call.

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
    const read = () => {
      void platform.auth.getIdToken().then((token) => {
        if (active) setSession(token ? { status: 'signedIn', email: idTokenEmail(token) } : { status: 'signedOut' });
      });
    };
    read();
    // Signed in or out here, in the other surface, or the API rejected the token.
    const unsubscribe = platform.auth.subscribe(read);
    return () => { active = false; unsubscribe(); };
  }, []);
  return session;
}
