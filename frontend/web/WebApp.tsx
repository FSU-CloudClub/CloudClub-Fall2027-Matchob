import { useEffect, useState, type ComponentType } from 'react';
import { platform } from '@platform';
import { Button } from '../components/Button';
import { ThemeToggle } from '../components/ThemeToggle';
import { PrivacyScreen } from '../features/privacy/PrivacyScreen';
import { ProfileGate } from '../features/profile/ProfileGate';
import { ResumeVault } from '../features/resumes/ResumeVault';
import { JobDescriptionScreen } from '../pages/JobDescriptionScreen';
import { LandingScreen } from '../pages/LandingScreen';
import { RecommendationReviewScreen } from '../pages/RecommendationReviewScreen';
import { ResumeContextScreen } from '../pages/ResumeContextScreen';
import { SupportingContextScreen } from '../pages/SupportingContextScreen';
import { backendMode } from '../services/config';
import { flowSteps, stepBlockedReason } from '../utils/flow';
import { FlowProvider, useFlow } from '../utils/flowState';
import { hasAcceptedPrivacy, subscribePrivacy } from '../utils/privacy';
import { useAuthSession, type AuthSession } from '../utils/authSession';

function ExtensionOnlyScreen() {
  return (
    <section className="screen" aria-labelledby="extension-only-title">
      <p className="eyebrow">Browser extension only</p>
      <h2 id="extension-only-title">Autofill</h2>
      <p>
        Autofill fills job applications on the page you’re viewing, so it only works in the Matchob
        browser extension. Open the application in Chrome, click the Matchob icon, then open the side panel.
      </p>
    </section>
  );
}

// Same steps and labels as the extension popup (utils/flow.ts); the last one is extension-only.
const steps: Array<{ label: string; Screen: ComponentType }> = [
  { label: flowSteps[0], Screen: LandingScreen },
  { label: flowSteps[1], Screen: ResumeVault },
  { label: flowSteps[2], Screen: ResumeContextScreen },
  { label: flowSteps[3], Screen: JobDescriptionScreen },
  { label: flowSteps[4], Screen: SupportingContextScreen },
  { label: flowSteps[5], Screen: RecommendationReviewScreen },
  { label: flowSteps[6], Screen: ExtensionOnlyScreen },
];

export function AuthControls({ session }: { session: AuthSession }) {
  if (session.status === 'signedIn') {
    return (
      <>
        <span className="web-signed-in" title="Signed in with Amazon Cognito">Signed in{session.email ? ` as ${session.email}` : ''}</span>
        <Button variant="secondary" onClick={() => void platform.auth.signOut()}>Sign out</Button>
      </>
    );
  }
  if (session.status === 'signedOut') {
    return <Button variant="secondary" onClick={() => void platform.auth.signIn()}>Sign in</Button>;
  }
  return null;
}

function WebHeader({ onPrivacy, session }: { onPrivacy?: () => void; session: AuthSession }) {
  return (
    <header className="web-header">
      <span className="brand-mark" aria-hidden="true">M</span>
      <strong>Matchob</strong>
      {backendMode === 'mock' && <span className="web-demo-tag" title="No server is used; data stays in this browser.">Demo mode</span>}
      <nav className="web-header__actions">
        {onPrivacy && <button type="button" className="privacy-link" onClick={onPrivacy}>Privacy &amp; your data</button>}
        <AuthControls session={session} />
        <ThemeToggle defaultTheme="light" />
      </nav>
    </header>
  );
}

export function WebApp({ authError }: { authError?: string }) {
  return (
    <FlowProvider>
      <WebFlow authError={authError} />
    </FlowProvider>
  );
}

function WebFlow({ authError }: { authError?: string }) {
  const flow = useFlow();
  const { step, setStep } = flow;
  const [accepted, setAccepted] = useState(hasAcceptedPrivacy);
  const blocked = stepBlockedReason(step, flow);
  // The step list can't jump past a step whose rule isn't met (today: the job title).
  const firstBlocked = steps.findIndex((_, i) => stepBlockedReason(i, flow) !== null);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const Screen = steps[step]?.Screen ?? LandingScreen;
  const session = useAuthSession();

  // Another tab accepted the notice or deleted the data.
  useEffect(() => subscribePrivacy(setAccepted), []);

  if (!accepted) {
    const justDeleted = new URLSearchParams(window.location.search).has('deleted');
    return (
      <div className="web-shell">
        <WebHeader session={session} />
        <main className="web-main"><PrivacyScreen mode="consent" justDeleted={justDeleted} onAccept={() => setAccepted(true)} /></main>
      </div>
    );
  }

  return (
      <div className="web-shell">
        <WebHeader onPrivacy={() => setShowPrivacy(true)} session={session} />
        {authError && <p className="panel-error web-banner" role="alert">{authError}</p>}
        <div className="web-body">
          <nav className="web-steps" aria-label="Steps">
            <ol>
              {steps.map((s, i) => (
                <li key={s.label}>
                  <button
                    type="button"
                    aria-current={!showPrivacy && i === step ? 'step' : undefined}
                    disabled={firstBlocked !== -1 && i > firstBlocked}
                    title={firstBlocked !== -1 && i > firstBlocked ? stepBlockedReason(firstBlocked, flow) ?? undefined : undefined}
                    onClick={() => { setShowPrivacy(false); setStep(i); }}
                  >
                    {s.label}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
          <main className="web-main">
            <ProfileGate>
              {showPrivacy ? (
                <PrivacyScreen mode="manage" onClose={() => setShowPrivacy(false)} />
              ) : (
                <>
                  <Screen />
                  <div className="navigation">
                    {step > 0 ? <Button variant="secondary" onClick={() => setStep(step - 1)}>Back</Button> : <span />}
                    {step < steps.length - 1 && (
                      <Button disabled={blocked !== null} aria-describedby={blocked ? 'nav-blocked' : undefined} onClick={() => setStep(step + 1)}>
                        {step === 0 ? 'Get Started' : 'Next'}
                      </Button>
                    )}
                  </div>
                  {blocked && <p id="nav-blocked" className="panel-error">{blocked}</p>}
                  <p className="step-label">{steps[step]?.label} · {step + 1} of {steps.length}</p>
                </>
              )}
            </ProfileGate>
          </main>
        </div>
      </div>
  );
}
