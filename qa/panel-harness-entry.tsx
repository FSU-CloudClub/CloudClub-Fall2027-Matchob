import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { FlowProvider } from '../frontend/utils/flowState';
import { ExpandedAutofillPanel } from '../frontend/features/autofill/ExpandedAutofillPanel';
import { AppLayout } from '../frontend/components/AppLayout';
import { AuthControls } from '../frontend/components/AuthControls';
import '../frontend/entrypoints/popup/style.css';
import '../frontend/entrypoints/sidepanel/style.css';
import '../frontend/features/flow/flow.css';
// This preview exists only in the localhost QA harness. The shipping panel uses
// the real scripting adapter, never an iframe or this testing hook.
let failFill = false;
function watchPageChanges(_scan: unknown, changed: () => void) {
  const frame = document.querySelector('iframe')!;
  frame.addEventListener('load', changed);
  return () => frame.removeEventListener('load', changed);
}
function TestFrame() {
  const [surface, setSurface] = useState<'popup' | 'sidepanel'>('sidepanel');
  Object.assign(window, { setPanelTestSurface: setSurface, setPanelFillFailure: (next: boolean) => { failFill = next; } });
  const target = () => (document.querySelector('iframe')!.contentWindow as unknown as { __matchobTest: any }).__matchobTest;
  return <AppLayout defaultTheme="light" surface={surface} progress={{ current: 6, total: 7, label: 'Auto-fill review' }} actions={<>
    {surface === 'popup' && <button className="open-panel">Open in side panel</button>}
    <AuthControls session={{ status: 'signedIn', email: 'demo@example.com' }} compact />
  </>}><ExpandedAutofillPanel adapter={{
    scan: async () => target().scanDocument(),
    fill: async (assignments, scan) => { if (failFill) throw new Error('Test page could not be read.'); return target().fillDocument(assignments, scan.scanId); },
    watchPageChanges,
  }} /></AppLayout>;
}
Object.assign(window, { mountPanelTest: () => createRoot(document.getElementById('root')!).render(<FlowProvider><TestFrame /></FlowProvider>) });
