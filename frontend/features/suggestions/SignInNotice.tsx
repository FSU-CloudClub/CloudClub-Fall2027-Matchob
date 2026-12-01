import { platform } from '@platform';
import { Button } from '../../components/Button';
import type { AuthSession } from '../../utils/authSession';

export const SIGN_IN_NOTICE = 'Live AI suggestions need sign-in. Your resume and profile stay in this browser.';

/** Guest by default: shown on the review step only when sign-in is on and nobody is signed in. */
export function SignInNotice({ session }: { session: AuthSession }) {
  if (session.status !== 'signedOut') return null;
  return (
    <div className="sign-in-notice" role="status">
      <p>{SIGN_IN_NOTICE}</p>
      <Button variant="secondary" onClick={() => void platform.auth.signIn()}>Sign in</Button>
    </div>
  );
}
