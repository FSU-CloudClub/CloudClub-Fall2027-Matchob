import { useEffect, useRef, useState, type ComponentType } from 'react';
import { platform } from '@platform';
import { BrandMark } from '../components/BrandMark';
import { Button } from '../components/Button';
import { StepProgress } from '../components/StepProgress';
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
import { WebLanding } from './WebLanding';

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
// Step 0 is rendered as the web landing (WebLanding) instead of LandingScreen.
const steps: Array<{ label: string; Screen: ComponentType }> = [
  { label: flowSteps[0], Screen: LandingScreen },
  { label: flowSteps[1], Screen: ResumeVault },
  { label: flowSteps[2], Screen: ResumeContextScreen },
  { label: flowSteps[3], Screen: JobDescriptionScreen },
  { label: flowSteps[4], Screen: SupportingContextScreen },
  { label: flowSteps[5], Screen: RecommendationReviewScreen },
  { label: flowSteps[6], Screen: ExtensionOnlyScreen },
];

const RESUMES_STEP = 1;
const JOB_STEP = 3;
const REVIEW_STEP = 5;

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

type Section = { label: string; current: boolean; disabled?: boolean; title?: string; onClick: () => void };

function WebHeader({ session, sections, onHome }: { session: AuthSession; sections?: Section[]; onHome?: () => void }) {
  const brand = <><BrandMark /><span>Matchob</span></>;
  return (
    <header className="web-top">
      <div className="web-nav">
        {onHome
          ? <button type="button" className="web-nav__brand" onClick={onHome} aria-label="Matchob: back to the start">{brand}</button>
          : <span className="web-nav__brand">{brand}</span>}
        {sections && (
          <nav className="web-nav__sections" aria-label="Sections">
            <ul>
              {sections.map((s) => (
                <li key={s.label}>
                  <button type="button" aria-current={s.current ? 'page' : undefined} disabled={s.disabled} title={s.title} onClick={s.onClick}>
                    {s.label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <div className="web-nav__actions">
          {backendMode === 'mock' && <span className="web-demo-tag" title="No server is used; data stays in this browser.">Demo mode</span>}
          <AuthControls session={session} />
          <ThemeToggle defaultTheme="light" />
        </div>
      </div>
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
  // The step list and section nav can't jump past a step whose rule isn't met (today: the job title).
  const firstBlocked = steps.findIndex((_, i) => stepBlockedReason(i, flow) !== null);
  const lockedAfter = (i: number) => firstBlocked !== -1 && i > firstBlocked;
  const lockReason = firstBlocked !== -1 ? stepBlockedReason(firstBlocked, flow) ?? undefined : undefined;
  const [showPrivacy, setShowPrivacy] = useState(false);
  const Screen = steps[step]?.Screen ?? LandingScreen;
  const session = useAuthSession();
  const scrollToAccepted = useRef(false);

  // Another tab accepted the notice or deleted the data.
  useEffect(() => subscribePrivacy(setAccepted), []);

  // "Accepted suggestions" opens the review step, then scrolls to the summary once it renders.
  useEffect(() => {
    if (!scrollToAccepted.current || step !== REVIEW_STEP || showPrivacy) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      const target = document.getElementById('rec-accepted-title');
      if (target || ++tries > 40) {
        window.clearInterval(timer);
        scrollToAccepted.current = false;
        target?.closest('section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 150);
    return () => window.clearInterval(timer);
  }, [step, showPrivacy]);

  function go(target: number) {
    setShowPrivacy(false);
    setStep(target);
    window.scrollTo({ top: 0 });
  }

  if (!accepted) {
    const justDeleted = new URLSearchParams(window.location.search).has('deleted');
    return (
      <div className="web-shell web-shell--hero">
        <WebHeader session={session} />
        <main className="web-hero-main">
          <div className="web-hero-card">
            <PrivacyScreen mode="consent" justDeleted={justDeleted} onAccept={() => setAccepted(true)} />
          </div>
        </main>
      </div>
    );
  }

  const sections: Section[] = [
    { label: 'Resumes', current: !showPrivacy && (step === 1 || step === 2), onClick: () => go(RESUMES_STEP) },
    { label: 'Job analysis', current: !showPrivacy && step >= 3 && step <= 5, onClick: () => go(JOB_STEP) },
    {
      label: 'Accepted suggestions',
      current: false,
      disabled: lockedAfter(REVIEW_STEP),
      title: lockedAfter(REVIEW_STEP) ? lockReason : undefined,
      onClick: () => { scrollToAccepted.current = true; go(REVIEW_STEP); },
    },
    { label: 'Privacy & data', current: showPrivacy, onClick: () => { setShowPrivacy(true); window.scrollTo({ top: 0 }); } },
  ];

  const onLanding = step === 0 && !showPrivacy;

  return (
    <div className={`web-shell${onLanding ? ' web-shell--hero' : ''}`}>
      <WebHeader session={session} sections={sections} onHome={() => go(0)} />
      {authError && <p className="panel-error web-banner" role="alert">{authError}</p>}
      {onLanding ? (
        <main className="web-hero-main">
          {/* The profile gate still comes first: a new user sees Create profile here. */}
          <div className="web-gate-on-hero">
            <ProfileGate>
              <WebLanding onStart={() => go(RESUMES_STEP)} onJobAnalysis={() => go(JOB_STEP)} />
            </ProfileGate>
          </div>
        </main>
      ) : (
        <div className="web-body">
          <nav className="web-steps" aria-label="Steps">
            <p className="web-steps__title">Your application</p>
            <ol>
              {steps.map((s, i) => (
                <li key={s.label}>
                  <button
                    type="button"
                    aria-current={!showPrivacy && i === step ? 'step' : undefined}
                    data-done={!showPrivacy && i < step ? 'true' : undefined}
                    disabled={lockedAfter(i)}
                    title={lockedAfter(i) ? lockReason : undefined}
                    onClick={() => go(i)}
                  >
                    {s.label}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
          <main className="web-main">
            <div className="web-card">
              <ProfileGate>
                {showPrivacy ? (
                  <PrivacyScreen mode="manage" onClose={() => setShowPrivacy(false)} />
                ) : (
                  <>
                    <StepProgress current={step} total={steps.length} label={steps[step]?.label ?? ''} />
                    <Screen />
                    <div className="navigation">
                      {step > 0 ? <Button variant="secondary" onClick={() => go(step - 1)}>Back</Button> : <span />}
                      {step < steps.length - 1 && (
                        <Button disabled={blocked !== null} aria-describedby={blocked ? 'nav-blocked' : undefined} onClick={() => go(step + 1)}>
                          {step === 0 ? 'Get Started' : 'Next'}
                        </Button>
                      )}
                    </div>
                    {blocked && <p id="nav-blocked" className="panel-error">{blocked}</p>}
                    <p className="step-label">{steps[step]?.label} · {step + 1} of {steps.length}</p>
                  </>
                )}
              </ProfileGate>
            </div>
          </main>
        </div>
      )}
    </div>
  );
}
