import { useState } from 'react';
import { platform } from '@platform';
import type { AuthSession } from '../utils/authSession';
import { Button } from './Button';

/**
 * Header sign-in state. Full: "Signed in as …" plus Sign in / Sign out buttons (web).
 * Compact: a small Sign out button with the email as its tooltip (extension header,
 * where sign-in itself happens on the sign-in screen).
 */
export function AuthControls({ session, compact = false }: { session: AuthSession; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const signOut = () => {
    setBusy(true);
    void platform.auth.signOut().catch(() => {}).finally(() => setBusy(false));
  };

  if (session.status === 'signedIn') {
    if (compact) {
      return (
        <button type="button" className="open-panel" onClick={signOut} disabled={busy}
          title={session.email ? `Signed in as ${session.email}` : 'Signed in'}>
          Sign out
        </button>
      );
    }
    return (
      <>
        <span className="web-signed-in" title="Signed in with Amazon Cognito">Signed in{session.email ? ` as ${session.email}` : ''}</span>
        <Button variant="secondary" onClick={signOut} disabled={busy}>Sign out</Button>
      </>
    );
  }
  if (session.status === 'signedOut' && !compact) {
    return <Button variant="secondary" onClick={() => void platform.auth.signIn()}>Sign in</Button>;
  }
  return null;
}
