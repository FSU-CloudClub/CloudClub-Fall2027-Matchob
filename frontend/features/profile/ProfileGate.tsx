import { useCallback, useEffect, useState, type PropsWithChildren } from 'react';
import { platform } from '@platform';
import { Button } from '../../components/Button';
import { backendMode } from '../../services/config';
import { profileApi } from '../../services/profileApi';
import { useAuthSession } from '../../utils/authSession';
import { SignInScreen } from '../auth/SignInScreen';
import { notifyProfileChanged, subscribeProfileChanged } from '../../utils/flowState';
import { CreateProfileScreen } from './CreateProfileScreen';
import './profile.css';

type GateState =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'error'; message: string }
  | { status: 'ready' };

// With the deployed backend, everything needs sign-in, so this asks for it first.
// New users have no profile, and every resume route returns 404 until one exists.
// This gate then checks GET /profile and sends them to Create profile.
const needsSignIn = backendMode === 'api' && platform.auth.enabled;

export function ProfileGate({ children }: PropsWithChildren) {
  const session = useAuthSession();
  if (needsSignIn && session.status === 'checking') return <GateMessage title="Checking sign-in…" busy />;
  if (needsSignIn && session.status === 'signedOut') return <SignInScreen />;
  // Keyed on the account, so signing in as someone else checks their profile.
  const account = session.status === 'signedIn' ? session.email ?? 'signed-in' : 'local';
  return <ProfileCheck key={account}>{children}</ProfileCheck>;
}

function GateMessage({ title, busy = false }: { title: string; busy?: boolean }) {
  return (
    <section className="screen profile-gate" aria-labelledby="profile-gate-title" aria-busy={busy}>
      <p className="eyebrow">Your profile</p>
      <h2 id="profile-gate-title">{title}</h2>
      {busy && <span className="profile-spinner" role="status" aria-label="Loading" />}
    </section>
  );
}

function ProfileCheck({ children }: PropsWithChildren) {
  const [state, setState] = useState<GateState>({ status: 'loading' });

  const check = useCallback(async () => {
    setState({ status: 'loading' });
    try {
      setState((await profileApi.getProfile()) ? { status: 'ready' } : { status: 'missing' });
    } catch (error) {
      setState({ status: 'error', message: error instanceof Error ? error.message : 'Could not load your profile.' });
    }
  }, []);

  useEffect(() => { void check(); }, [check]);
  // The other surface created or deleted the profile: check again.
  useEffect(() => subscribeProfileChanged(() => { void check(); }), [check]);

  if (state.status === 'ready') return <>{children}</>;
  if (state.status === 'missing') {
    return <CreateProfileScreen onCreated={() => { setState({ status: 'ready' }); notifyProfileChanged(); }} />;
  }

  return (
    <section className="screen profile-gate" aria-labelledby="profile-gate-title" aria-busy={state.status === 'loading'}>
      <p className="eyebrow">Your profile</p>
      <h2 id="profile-gate-title">{state.status === 'loading' ? 'Loading your profile…' : 'Couldn’t load your profile'}</h2>
      {state.status === 'loading' && <span className="profile-spinner" role="status" aria-label="Loading" />}
      {state.status === 'error' && (
        <>
          <p className="profile-error" role="alert">{state.message}</p>
          <div className="profile-actions">
            <Button onClick={() => void check()}>Try again</Button>
            {/* Lets the sample-data parts of the app still be explored. */}
            <Button variant="secondary" onClick={() => setState({ status: 'ready' })}>Continue without a profile</Button>
          </div>
          <p className="profile-note">Without a profile, the Resume Vault won’t work.</p>
        </>
      )}
    </section>
  );
}
