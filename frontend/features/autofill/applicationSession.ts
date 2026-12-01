import { platform } from '@platform';
import type { ApplicationDraft } from './applicationDraft';
import { readSessionResume } from '../../utils/flowState';
import { draftScope } from './applicationDraft';
import { applicationAccount, APPLICATION_RESUME_OWNER } from '../../utils/applicationIdentity';
import { expandedAutofill } from './expandedConfig';
export { applicationAccount } from '../../utils/applicationIdentity';
export const APPLICATION_DRAFT_KEY = 'matchob.applicationDraft.v1';
// Registered once when the experiment is loaded, including while its screen is closed.
if (expandedAutofill) platform.auth.subscribe(() => {
  void (async () => {
    const account = await applicationAccount();
    const saved = await platform.sessionStore.get<ApplicationDraft>(APPLICATION_DRAFT_KEY);
    const owner = await platform.sessionStore.get<string>(APPLICATION_RESUME_OWNER);
    if (!account || (saved && saved.scope !== draftScope(account, await readSessionResume()))) await platform.sessionStore.remove(APPLICATION_DRAFT_KEY);
    if (!account || (owner && owner !== account)) {
      await platform.sessionStore.remove(APPLICATION_RESUME_OWNER);
      await platform.sessionStore.remove('matchob.currentResume');
    }
  })().catch(() => {});
});
async function writeDraft(draft: ApplicationDraft): Promise<boolean> {
  const [account, resume] = await Promise.all([applicationAccount(), readSessionResume()]);
  if (!account || draft.scope !== draftScope(account, resume)) return false;
  await platform.sessionStore.set(APPLICATION_DRAFT_KEY, draft);
  // A sign-out racing an async save must not restore the previous account's data.
  if (await applicationAccount() !== account) { await platform.sessionStore.remove(APPLICATION_DRAFT_KEY); return false; }
  return true;
}
let writes: Promise<unknown> = Promise.resolve();
export function saveApplicationDraft(draft: ApplicationDraft): Promise<boolean> {
  const next = writes.then(() => writeDraft(draft)).catch(() => false);
  writes = next;
  return next;
}
