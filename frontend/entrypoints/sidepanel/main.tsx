import React from 'react';
import { createRoot } from 'react-dom/client';
import { ExtensionFlowApp } from '../../features/flow/ExtensionFlowApp';
import '../popup/style.css';
import './style.css';

// The side panel runs the whole flow (privacy notice, profile, resume, job, review,
// autofill) from the same shared state as the popup, so it opens on the same step.
const root = document.getElementById('root');

if (root) {
  createRoot(root).render(
    <React.StrictMode>
      <ExtensionFlowApp surface="sidepanel" />
    </React.StrictMode>,
  );
}
