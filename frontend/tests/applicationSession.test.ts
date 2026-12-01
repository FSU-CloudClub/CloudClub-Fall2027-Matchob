import { beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ token: null as string | null, authListeners: [] as (() => void)[], stored: new Map<string, unknown>() }));
vi.mock('../features/autofill/expandedConfig', () => ({ expandedAutofill: true }));
vi.mock('@platform', () => ({ platform: {
  auth: { enabled: true, getIdToken: async () => state.token, subscribe: (f: () => void) => { state.authListeners.push(f); return () => {}; } },
  localStore: { get: () => null, set: () => {}, remove: () => {} },
  sessionStore: {
    get: async (key: string) => state.stored.get(key) ?? null,
    set: async (key: string, value: unknown) => { state.stored.set(key, value); },
    remove: async (key: string) => { state.stored.delete(key); },
    removeByPrefix: async (prefix: string) => { for (const key of state.stored.keys()) if (key.startsWith(prefix)) state.stored.delete(key); },
  },
} }));
import { applicationAccount, APPLICATION_DRAFT_KEY, saveApplicationDraft } from '../features/autofill/applicationSession';
import { newApplicationDraft } from '../features/autofill/applicationDraft';
import { clearFlowData, readSessionResume } from '../utils/flowState';
import { APPLICATION_RESUME_OWNER } from '../utils/applicationIdentity';
import type { ParsedResume } from '../types/resumeData';
const token = (sub: string) => `x.${btoa(JSON.stringify({ sub, iss: 'fictional-issuer' }))}.sig`;
beforeEach(() => { state.stored.clear(); state.token = token('A'); });
describe('application session privacy boundary', () => {
  it('stores only the matching account and resume and rejects a switched account', async () => {
    const account = (await applicationAccount())!;
    const draft = newApplicationDraft(account, null, null);
    expect(await saveApplicationDraft(draft)).toBe(true);
    expect(state.stored.has(APPLICATION_DRAFT_KEY)).toBe(true);
    state.token = token('B');
    state.authListeners.forEach(f => f());
    await vi.waitFor(() => expect(state.stored.has(APPLICATION_DRAFT_KEY)).toBe(false));
    expect(await saveApplicationDraft(draft)).toBe(false);
  });
  it('rejects missing identity and a replaced resume without saving an old draft', async () => {
    const account = (await applicationAccount())!;
    const resume = { schema: 'provisional-1', source: { resumeId: 'old', parsedAt: 'old', applicationAccount: account }, sections: [], skills: [], personalInfo: {} } as unknown as ParsedResume;
    const draft = newApplicationDraft(account, null, resume);
    state.token = null;
    expect(await saveApplicationDraft(draft)).toBe(false);
    state.token = token('A');
    state.stored.set('matchob.currentResume', { schema: 'provisional-1', source: { resumeId: 'new', parsedAt: 'new' } });
    expect(await saveApplicationDraft(draft)).toBe(false);
  });
  it('will not hydrate a previous account resume or an unowned legacy resume', async () => {
    const account = (await applicationAccount())!;
    const resume = { schema: 'provisional-1', source: { resumeId: 'old', parsedAt: 'old', applicationAccount: account } };
    state.stored.set('matchob.currentResume', resume);
    expect(await readSessionResume()).toBeNull();
    state.stored.set(APPLICATION_RESUME_OWNER, account);
    expect(await readSessionResume()).toEqual(resume);
    state.token = token('B');
    expect(await readSessionResume()).toBeNull();
    state.authListeners.forEach(f => f());
    await vi.waitFor(() => expect(state.stored.has('matchob.currentResume')).toBe(false));
  });
  it('Delete my data clears the application draft along with the rest of the session', async () => {
    const draft = newApplicationDraft((await applicationAccount())!, null, null);
    await saveApplicationDraft(draft); await clearFlowData();
    expect(state.stored.has(APPLICATION_DRAFT_KEY)).toBe(false);
  });
  it('keeps the last edit when several saves happen quickly', async () => {
    const original = newApplicationDraft((await applicationAccount())!, null, null);
    const edits = ['First', 'Second', 'Final'].map(firstname => ({ ...original, values: { firstname } }));
    expect(await Promise.all(edits.map(saveApplicationDraft))).toEqual([true, true, true]);
    expect((state.stored.get(APPLICATION_DRAFT_KEY) as typeof original).values.firstname).toBe('Final');
  });
});
