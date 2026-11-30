import React from 'react';
import { createRoot } from 'react-dom/client';
import { platform } from '@platform';
import { WebApp } from './WebApp';
import '../entrypoints/popup/style.css';
import './web.css';

async function start() {
  // Completes a Cognito sign-in redirect (?code=…). No-op while sign-in is disabled.
  let authError = '';
  try {
    await platform.auth.handleRedirect();
  } catch (error) {
    authError = error instanceof Error ? error.message : 'Sign-in failed.';
  }
  createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <WebApp authError={authError} />
    </React.StrictMode>,
  );
}

void start();
