import { platform } from '@platform';
import { expandedAutofill } from '../features/autofill/expandedConfig';

// Privacy notice acceptance, stored on this device. Bump the version when the
// notice changes materially so everyone sees and accepts the new one.
export const PRIVACY_VERSION = expandedAutofill ? '2026-12-expanded-1' : '2026-11-draft-1';
const KEY = 'matchob.privacyAccepted';

export function hasAcceptedPrivacy(): boolean {
  return platform.localStore.get<{ version?: string }>(KEY)?.version === PRIVACY_VERSION;
}

export function acceptPrivacy() {
  // If storage is unavailable the notice shows again next time, which is the safe side.
  platform.localStore.set(KEY, { version: PRIVACY_VERSION, acceptedAt: new Date().toISOString() });
}

export function clearPrivacyAcceptance() {
  platform.localStore.remove(KEY);
}

/** Calls `onChange` when another open surface accepts the notice or deletes the data. */
export function subscribePrivacy(onChange: (accepted: boolean) => void): () => void {
  return platform.localStore.subscribe(KEY, () => onChange(hasAcceptedPrivacy()));
}
