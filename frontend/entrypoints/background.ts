import { browser } from 'wxt/browser';
import { DEFAULT_SURFACE, OPEN_IN_KEY, applyDefaultSurface, readDefaultSurface } from '../platform/surfacePreference';

// Background service worker. Its only job: keep the toolbar icon opening the surface
// the user chose ("Open Matchob in: Popup / Side panel"). Uses the existing `storage`
// and `sidePanel` permissions plus chrome.action (no permission needed); adds none.
//
// The preference is applied on install/update, at browser startup (in case Chrome
// doesn't keep action.setPopup across restarts), and whenever it changes.

export default defineBackground(() => {
  const apply = () => { void readDefaultSurface().then(applyDefaultSurface).catch(() => {}); };

  browser.runtime.onInstalled.addListener(apply);
  browser.runtime.onStartup.addListener(apply);
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !(OPEN_IN_KEY in changes)) return;
    const next = changes[OPEN_IN_KEY]?.newValue;
    void applyDefaultSurface(next === 'sidePanel' ? 'sidePanel' : DEFAULT_SURFACE).catch(() => {});
  });
});
