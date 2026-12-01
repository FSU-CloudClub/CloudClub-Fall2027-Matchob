import { browser } from 'wxt/browser';
import { registerAuthHandler } from '../platform/auth/extensionCognito';
import { DEFAULT_SURFACE, OPEN_IN_KEY, applyDefaultSurface, readDefaultSurface } from '../platform/surfacePreference';

// Background service worker. Two jobs:
//  1. Keep the toolbar icon opening the surface the user chose ("Open Matchob in: Popup /
//     Side panel"), using `storage`, `sidePanel` and chrome.action.
//  2. Run Cognito sign-in and sign-out for the pages (platform/auth/extensionCognito.ts),
//     because the popup closes when the sign-in window opens. Off unless WXT_AUTH_ENABLED=true.
//
// The preference is applied on install/update, at browser startup (in case Chrome
// doesn't keep action.setPopup across restarts), and whenever it changes.

export default defineBackground(() => {
  registerAuthHandler();

  const apply = () => { void readDefaultSurface().then(applyDefaultSurface).catch(() => {}); };

  browser.runtime.onInstalled.addListener(apply);
  browser.runtime.onStartup.addListener(apply);
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !(OPEN_IN_KEY in changes)) return;
    const next = changes[OPEN_IN_KEY]?.newValue;
    void applyDefaultSurface(next === 'sidePanel' ? 'sidePanel' : DEFAULT_SURFACE).catch(() => {});
  });
});
