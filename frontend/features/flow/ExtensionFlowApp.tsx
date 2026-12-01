import { useEffect, useState, type ComponentType } from 'react';
import { platform } from '@platform';
import { AppLayout } from '../../components/AppLayout';
import { AuthControls } from '../../components/AuthControls';
import { Button } from '../../components/Button';
import { AutoFillReviewScreen } from '../../pages/AutoFillReviewScreen';
import { JobDescriptionScreen } from '../../pages/JobDescriptionScreen';
import { LandingScreen } from '../../pages/LandingScreen';
import { RecommendationReviewScreen } from '../../pages/RecommendationReviewScreen';
import { ResumeContextScreen } from '../../pages/ResumeContextScreen';
import { SupportingContextScreen } from '../../pages/SupportingContextScreen';
import { useAuthSession } from '../../utils/authSession';
import { flowSteps, stepBlockedReason } from '../../utils/flow';
import { FlowProvider, useFlow } from '../../utils/flowState';
import { hasAcceptedPrivacy, subscribePrivacy } from '../../utils/privacy';
import { PrivacyScreen } from '../privacy/PrivacyScreen';
import { ProfileGate } from '../profile/ProfileGate';
import { ResumeVault } from '../resumes/ResumeVault';
import { SurfacePreference } from './SurfacePreference';
import './flow.css';

// The extension's one flow, rendered by both the popup and the side panel from the same
// shared state (utils/flowState.tsx). The only difference between them is the last step:
// the side panel runs autofill next to the job page; the popup hands off to it.
// Extension only: imports the side panel's autofill screen.

export type ExtensionSurface = 'popup' | 'sidepanel';

const AUTOFILL_STEP = flowSteps.length - 1;

function AutofillHandoff({ onContinue }: { onContinue: () => void }) {
  return (
    <section className="screen handoff" aria-labelledby="handoff-title">
      <p className="eyebrow">Autofill</p>
      <h2 id="handoff-title">Continue in the side panel</h2>
      <p>Autofill works in the side panel, next to the job application you’re viewing. Everything you’ve done so far comes with you.</p>
      <Button onClick={onContinue}>Continue in side panel</Button>
    </section>
  );
}

function stepsFor(surface: ExtensionSurface, handoff: () => void): Array<{ label: string; Screen: ComponentType }> {
  return [
    { label: flowSteps[0], Screen: LandingScreen },
    { label: flowSteps[1], Screen: ResumeVault },
    { label: flowSteps[2], Screen: ResumeContextScreen },
    { label: flowSteps[3], Screen: JobDescriptionScreen },
    { label: flowSteps[4], Screen: SupportingContextScreen },
    { label: flowSteps[5], Screen: RecommendationReviewScreen },
    {
      label: flowSteps[6],
      Screen: surface === 'sidepanel' ? AutoFillReviewScreen : () => <AutofillHandoff onContinue={handoff} />,
    },
  ];
}

function FlowBody({ surface }: { surface: ExtensionSurface }) {
  const flow = useFlow();
  const { step, setStep } = flow;
  const [accepted, setAccepted] = useState(hasAcceptedPrivacy);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const canUsePanel = surface === 'popup' && platform.capabilities.sidePanel && platform.surfaces !== null;
  const session = useAuthSession();

  // The other surface accepted the notice, or deleted the data.
  useEffect(() => subscribePrivacy(setAccepted), []);

  /**
   * Opens the side panel at `targetStep` (default: the current step). The step is saved
   * synchronously first, so the panel opens on it; sidePanel.open runs inside this click
   * handler so Chrome sees the user gesture.
   */
  function openInSidePanel(targetStep = step) {
    if (!platform.surfaces) return;
    setPanelError(null);
    if (targetStep !== step) setStep(targetStep);
    platform.surfaces.openSidePanel()
      .then(() => window.close())
      .catch((error: unknown) => setPanelError(error instanceof Error && /newer version/.test(error.message)
        ? error.message
        : 'Could not open the side panel. Please try again.'));
  }

  const steps = stepsFor(surface, () => openInSidePanel(AUTOFILL_STEP));
  const Screen = steps[step]?.Screen ?? LandingScreen;
  const headerAction = (
    <>
      {canUsePanel && <button type="button" className="open-panel" onClick={() => openInSidePanel()} title="Open Matchob in the side panel at this step">Open in side panel</button>}
      <AuthControls session={session} compact />
    </>
  );

  if (!accepted) {
    const justDeleted = new URLSearchParams(window.location.search).has('deleted');
    return (
      <AppLayout defaultTheme="light" surface={surface} actions={headerAction}>
        <PrivacyScreen mode="consent" justDeleted={justDeleted} onAccept={() => setAccepted(true)} />
        {panelError && <p className="panel-error" role="alert">{panelError}</p>}
      </AppLayout>
    );
  }

  const isLast = step === steps.length - 1;
  const blocked = stepBlockedReason(step, flow);
  const nextIsHandoff = surface === 'popup' && step === AUTOFILL_STEP - 1;

  return (
    <AppLayout
      defaultTheme="light"
      surface={surface}
      actions={headerAction}
      progress={showPrivacy ? undefined : { current: step, total: steps.length, label: steps[step]?.label ?? '' }}
    >
      <ProfileGate>
        {showPrivacy ? (
          <PrivacyScreen mode="manage" onClose={() => setShowPrivacy(false)} />
        ) : (
          <>
            <Screen />
            {step === 0 ? (
              <Button onClick={() => setStep(1)}>Get Started</Button>
            ) : (
              <div className="navigation">
                <Button variant="secondary" onClick={() => { setPanelError(null); setStep(step - 1); }}>Back</Button>
                {nextIsHandoff ? (
                  // Popup: the autofill step lives in the side panel, so go straight there.
                  <Button onClick={() => openInSidePanel(AUTOFILL_STEP)}>Autofill in side panel</Button>
                ) : !isLast ? (
                  <Button disabled={blocked !== null} aria-describedby={blocked ? 'nav-blocked' : undefined} onClick={() => setStep(step + 1)}>Next</Button>
                ) : null}
              </div>
            )}
            {blocked && step !== 0 && <p id="nav-blocked" className="panel-error">{blocked}</p>}
            {panelError && <p className="panel-error" role="alert">{panelError}</p>}
            {step === 0 && (
              <div className="landing-extras">
                <SurfacePreference />
                <button type="button" className="privacy-link" onClick={() => setShowPrivacy(true)}>Privacy &amp; your data</button>
              </div>
            )}
          </>
        )}
      </ProfileGate>
    </AppLayout>
  );
}

export function ExtensionFlowApp({ surface }: { surface: ExtensionSurface }) {
  return (
    <FlowProvider>
      <FlowBody surface={surface} />
    </FlowProvider>
  );
}
