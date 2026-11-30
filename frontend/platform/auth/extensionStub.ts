import { disabledAuth } from './types';

// Placeholder until the extension's sign-in is decided (chrome.identity.launchWebAuthFlow
// with the Hosted UI, per INTEGRATION_NEXT_STEPS.md §3, or Amplify). Always disabled.
export const extensionAuth = disabledAuth('Sign-in for the extension isn’t implemented yet.');
