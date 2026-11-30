// Privacy notice acceptance, stored on this device. Bump the version when the
// notice changes materially so everyone sees and accepts the new one.
export const PRIVACY_VERSION = '2026-11-draft-1';
const KEY = 'matchob.privacyAccepted';

export function hasAcceptedPrivacy(): boolean {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null')?.version === PRIVACY_VERSION;
  } catch {
    return false;
  }
}

export function acceptPrivacy() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ version: PRIVACY_VERSION, acceptedAt: new Date().toISOString() }));
  } catch {
    // Not persisted: the notice shows again next time, which is the safe side.
  }
}

export function clearPrivacyAcceptance() {
  try { localStorage.removeItem(KEY); } catch { /* nothing saved */ }
}
