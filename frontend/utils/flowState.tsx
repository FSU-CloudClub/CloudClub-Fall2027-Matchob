import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { platform } from '@platform';
import type { SuggestionsRequest } from '../types/analysis';
import type { ParsedResume } from '../types/resumeData';
import { flowSteps } from './flow';
import { expandedAutofill } from '../features/autofill/expandedConfig';
import { applicationAccount, APPLICATION_RESUME_OWNER } from './applicationIdentity';

// One flow state for every surface (extension popup, side panel, web app). Each surface
// mounts its own FlowProvider; they stay in sync through storage change events:
// - Step, sample-data choice, job description/context drafts: platform.localStore
//   (localStorage). Non-sensitive. Other pages hear changes via the `storage` event.
// - Parsed resume, analysis, suggestion decisions: platform.sessionStore (extension:
//   chrome.storage.session, memory only; web: sessionStorage, this tab only). Anything
//   derived from resume text lives here and is cleared by Delete my data.

/** Every sessionStore key this app writes starts with this. */
export const SESSION_PREFIX = 'matchob.';

export const LIMITS = { title: 200, company: 200, jobText: 20000, supportingContext: 2000, resumeText: 20000 } as const;

const LAST_STEP = flowSteps.length - 1;

type JobDraft = { title: string; company: string; text: string };

export type FlowState = {
  jobDescription: JobDraft;
  supportingContext: string;
  /** The resume to tailor and autofill from. Null until one is chosen. */
  resume: ParsedResume | null;
};

type FlowContextValue = FlowState & {
  resumeLoaded: boolean;
  /** Index into flowSteps; shared by every surface. */
  step: number;
  setStep: (step: number) => void;
  /** Sample-data choice on the review screen (mock mode), shared so both surfaces show the same sample. */
  mockScenario: string | undefined;
  setMockScenario: (scenario: string | undefined) => void;
  setJobDescription: (patch: Partial<JobDraft>) => void;
  setSupportingContext: (value: string) => void;
  setResume: (resume: ParsedResume | null) => void;
};

const DRAFT_KEY = 'matchob.flowDraft.v1';
const STEP_KEY = 'matchob.flowStep.v1';
const SCENARIO_KEY = 'matchob.mockScenario';
const PROFILE_SIGNAL_KEY = 'matchob.profileChanged';
const RESUME_KEY = 'matchob.currentResume';
const EMPTY_JOB: JobDraft = { title: '', company: '', text: '' };

type Draft = Pick<FlowState, 'jobDescription' | 'supportingContext'>;

function toDraft(raw: unknown): Draft {
  if (raw && typeof raw === 'object') {
    const r = raw as { jobDescription?: Partial<JobDraft>; supportingContext?: unknown };
    const job = r.jobDescription ?? {};
    return {
      jobDescription: {
        title: typeof job.title === 'string' ? job.title : '',
        company: typeof job.company === 'string' ? job.company : '',
        text: typeof job.text === 'string' ? job.text : '',
      },
      supportingContext: typeof r.supportingContext === 'string' ? r.supportingContext : '',
    };
  }
  return { jobDescription: EMPTY_JOB, supportingContext: '' };
}

function toStep(raw: unknown): number {
  return typeof raw === 'number' && Number.isInteger(raw) ? Math.min(Math.max(raw, 0), LAST_STEP) : 0;
}

function toResume(raw: unknown): ParsedResume | null {
  return raw && typeof raw === 'object' && (raw as ParsedResume).schema === 'provisional-1' ? raw as ParsedResume : null;
}

/** The parsed resume saved for this session, or null. */
export async function readSessionResume(): Promise<ParsedResume | null> {
  const resume = toResume(await platform.sessionStore.get<ParsedResume>(RESUME_KEY));
  if (expandedAutofill && platform.auth.enabled && resume) {
    const account = await applicationAccount();
    const owner = await platform.sessionStore.get<string>(APPLICATION_RESUME_OWNER);
    if (!account || owner !== account || resume.source.applicationAccount !== account) return null;
  }
  return resume;
}

async function writeSessionResume(resume: ParsedResume | null) {
  if (expandedAutofill && platform.auth.enabled && resume) {
    const account = await applicationAccount();
    if (!account || resume.source.applicationAccount !== account) return false;
    await platform.sessionStore.set(APPLICATION_RESUME_OWNER, account);
  }
  // Application corrections belong to one selected/rescanned resume only.
  await platform.sessionStore.remove('matchob.applicationDraft.v1');
  if (resume) await platform.sessionStore.set(RESUME_KEY, resume);
  else await platform.sessionStore.remove(RESUME_KEY);
  if (expandedAutofill && platform.auth.enabled && resume && await applicationAccount() !== resume.source.applicationAccount) {
    await platform.sessionStore.remove(RESUME_KEY);
    return false;
  }
  return true;
}

/**
 * Removes everything this flow saved on the device (Delete my data). Other open
 * surfaces hear the removals and reset too.
 */
export async function clearFlowData() {
  platform.localStore.remove(DRAFT_KEY);
  platform.localStore.remove(STEP_KEY);
  platform.localStore.remove(SCENARIO_KEY);
  // Parsed resume, stored analysis and saved suggestion decisions.
  await platform.sessionStore.removeByPrefix(SESSION_PREFIX);
  notifyProfileChanged();
}

/** Tells other open surfaces that the profile was created or deleted, so they re-check it. */
export function notifyProfileChanged() {
  platform.localStore.set(PROFILE_SIGNAL_KEY, Date.now());
}

export function subscribeProfileChanged(onChange: () => void): () => void {
  return platform.localStore.subscribe(PROFILE_SIGNAL_KEY, onChange);
}

/** The POST /suggestions body, or null while a required part is missing. */
export function buildSuggestionsRequest(state: FlowState): SuggestionsRequest | null {
  const title = state.jobDescription.title.trim();
  const text = state.jobDescription.text.trim();
  const resumeText = state.resume?.text.trim();
  if (!title || !text || !resumeText) return null;
  const company = state.jobDescription.company.trim();
  const context = state.supportingContext.trim();
  return {
    resumeText: resumeText.slice(0, LIMITS.resumeText),
    jobDescription: { title, text, ...(company ? { company } : {}) },
    ...(context ? { supportingContext: context } : {}),
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const FlowContext = createContext<FlowContextValue | null>(null);

export function FlowProvider({ children }: PropsWithChildren) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(platform.localStore.get(DRAFT_KEY)));
  const [step, setStepState] = useState<number>(() => toStep(platform.localStore.get(STEP_KEY)));
  const [mockScenario, setScenarioState] = useState<string | undefined>(() => platform.localStore.get<string>(SCENARIO_KEY) ?? undefined);
  const [resume, setResumeState] = useState<ParsedResume | null>(null);
  const [resumeLoaded, setResumeLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    void readSessionResume().then((saved) => {
      if (!active) return;
      setResumeState((current) => current ?? saved);
      setResumeLoaded(true);
    });
    return () => { active = false; };
  }, []);

  // Follow changes made in the other surface.
  useEffect(() => {
    const unsubscribers = [
      platform.localStore.subscribe(DRAFT_KEY, (value) => {
        const next = toDraft(value);
        setDraft((current) => (same(current, next) ? current : next));
      }),
      platform.localStore.subscribe<number>(STEP_KEY, (value) => setStepState(toStep(value))),
      platform.localStore.subscribe<string>(SCENARIO_KEY, (value) => setScenarioState(value ?? undefined)),
      platform.sessionStore.subscribe(RESUME_KEY, (key, value) => {
        if (key !== RESUME_KEY) return;
        if (expandedAutofill) {
          void readSessionResume().then(next => setResumeState(current => same(current, next) ? current : next));
          return;
        }
        const next = toResume(value);
        setResumeState((current) => (same(current, next) ? current : next));
      }),
    ];
    return () => { for (const unsubscribe of unsubscribers) unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!expandedAutofill) return;
    return platform.auth.subscribe(() => {
      void readSessionResume().then(next => setResumeState(current => same(current, next) ? current : next));
    });
  }, []);

  // Only local edits write to storage; values adopted from the other surface are never
  // written back (otherwise two surfaces with different drafts flip-flop forever). Each
  // edit merges into the LATEST stored draft, so it can't clobber a field the other
  // surface just changed.
  const editDraft = useCallback((apply: (current: Draft) => Draft) => {
    const next = apply(toDraft(platform.localStore.get(DRAFT_KEY) ?? draft));
    platform.localStore.set(DRAFT_KEY, next);
    setDraft(next);
  }, [draft]);

  const setStep = useCallback((next: number) => {
    const clamped = toStep(next);
    setStepState(clamped);
    platform.localStore.set(STEP_KEY, clamped);
  }, []);
  const setMockScenario = useCallback((next: string | undefined) => {
    setScenarioState(next);
    if (next) platform.localStore.set(SCENARIO_KEY, next);
    else platform.localStore.remove(SCENARIO_KEY);
  }, []);
  const setJobDescription = useCallback((patch: Partial<JobDraft>) => {
    editDraft((current) => ({ ...current, jobDescription: { ...current.jobDescription, ...patch } }));
  }, [editDraft]);
  const setSupportingContext = useCallback((value: string) => {
    editDraft((current) => ({ ...current, supportingContext: value }));
  }, [editDraft]);
  const setResume = useCallback((next: ParsedResume | null) => {
    if (expandedAutofill) {
      void writeSessionResume(next).then(saved => { if (saved) setResumeState(next); });
    } else {
      setResumeState(next);
      void writeSessionResume(next);
    }
  }, []);

  const value = useMemo<FlowContextValue>(() => ({
    ...draft,
    resume,
    resumeLoaded,
    step,
    setStep,
    mockScenario,
    setMockScenario,
    setJobDescription,
    setSupportingContext,
    setResume,
  }), [draft, resume, resumeLoaded, step, setStep, mockScenario, setMockScenario, setJobDescription, setSupportingContext, setResume]);

  return <FlowContext.Provider value={value}>{children}</FlowContext.Provider>;
}

export function useFlow(): FlowContextValue {
  const value = useContext(FlowContext);
  if (!value) throw new Error('useFlow must be used inside <FlowProvider>.');
  return value;
}

/** Like useFlow, but returns null outside a FlowProvider (e.g. the resume preview page). */
export function useOptionalFlow(): FlowContextValue | null {
  return useContext(FlowContext);
}
