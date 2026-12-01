import { useState } from 'react';
import { platform } from '@platform';
import { Button } from '../../components/Button';

/**
 * Shown by ProfileGate when the app uses the deployed backend and nobody is signed in.
 * Extension: Cognito's sign-in page opens in its own window. If this was the popup, it
 * closes; open Matchob again after signing in. Web: the page goes to Cognito and back.
 */
export function SignInScreen({ error: initialError = '' }: { error?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);

  async function signIn() {
    setBusy(true);
    setError('');
    try {
      await platform.auth.signIn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-in failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="screen profile-gate" aria-labelledby="sign-in-title">
      <p className="eyebrow">Welcome</p>
      <h2 id="sign-in-title">Sign in to Matchob</h2>
      <p>Your profile, resumes and AI suggestions are tied to your Matchob account.</p>
      <div className="profile-actions">
        <Button onClick={() => void signIn()} disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
      </div>
      {error && <p className="profile-error" role="alert">{error}</p>}
      {platform.kind === 'extension' && (
        <p className="profile-note">Sign-in opens in a new window. If Matchob closes, open it again once you’ve signed in.</p>
      )}
    </section>
  );
}
