import { browser } from 'wxt/browser';
import type { Surface } from './types';

// "Open Matchob in: Popup / Side panel". Extension only: used by platform/extension.ts
// and the background service worker. Stored in chrome.storage.local (not localStorage)
// because service workers can't read localStorage. Non-sensitive.

export const OPEN_IN_KEY = 'matchob.openIn';
/** Default stays Popup: the side panel is opt-in. */
export const DEFAULT_SURFACE: Surface = 'popup';

export async function readDefaultSurface(): Promise<Surface> {
  try {
    const value = (await browser.storage.local.get(OPEN_IN_KEY))[OPEN_IN_KEY];
    return value === 'sidePanel' ? 'sidePanel' : DEFAULT_SURFACE;
  } catch {
    return DEFAULT_SURFACE;
  }
}

/**
 * Makes a toolbar-icon click open the chosen surface. A default popup takes priority
 * over openPanelOnActionClick, so the side-panel choice clears the popup and the popup
 * choice restores it. Verified to apply and read back in Chrome 158; the actual icon
 * click is a manual check (see FRONTEND_GUIDE.md).
 */
export async function applyDefaultSurface(surface: Surface): Promise<void> {
  if (surface === 'sidePanel') {
    await browser.action.setPopup({ popup: '' });
    await browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } else {
    await browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
    await browser.action.setPopup({ popup: 'popup.html' });
  }
}
