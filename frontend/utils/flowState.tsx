import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { browser } from 'wxt/browser';
import type { SuggestionsRequest } from '../types/analysis';
import type { ParsedResume } from '../types/resumeData';

// Shared state for the popup's Resume → Resume context → Job description →
// Context → Review flow. The popup closes whenever it loses focus, so state is
// saved between openings:
// - Job description and context drafts: localStorage (not personal resume data).
// - Parsed resume: chrome.storage.session, which stays in memory, is never written
//   to disk, and is cleared when the browser closes. Memory only if unavailable.

export const LIMITS = { title: 200, company: 200, jobText: 20000, supportingContext: 2000, resumeText: 20000 } as const;

type JobDraft = { title: string; company: string; text: string };

export type FlowState = {
  jobDescription: JobDraft;
  supportingContext: string;
  /** The resume to tailor and autofill from. Null until one is chosen. */
  resume: ParsedResume | null;
};

type FlowContextValue = FlowState & {
  resumeLoaded: boolean;
  setJobDescription: (patch: Partial<JobDraft>) => void;
  setSupportingContext: (value: string) => void;
  setResume: (resume: ParsedResume | null) => void;
};

const DRAFT_KEY = 'matchob.flowDraft.v1';
const RESUME_KEY = 'matchob.currentResume';
const EMPTY_JOB: JobDraft = { title: '', company: '', text: '' };

function readDraft(): Pick<FlowState, 'jobDescription' | 'supportingContext'> {
  try {
    const raw = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null');
    if (raw && typeof raw === 'object') {
      const job = raw.jobDescription ?? {};
      return {
        jobDescription: {
          title: typeof job.title === 'string' ? job.title : '',
          company: typeof job.company === 'string' ? job.company : '',
          text: typeof job.text === 'string' ? job.text : '',
        },
        supportingContext: typeof raw.supportingContext === 'string' ? raw.supportingContext : '',
      };
    }
  } catch {
    // Storage may be unavailable or hold bad JSON; start empty.
  }
  return { jobDescription: EMPTY_JOB, supportingContext: '' };
}

function sessionStore() {
  try { return browser?.storage?.session ?? null; } catch { return null; }
}

/** The parsed resume saved for this browser session, or null. */
export async function readSessionResume(): Promise<ParsedResume | null> {
  const store = sessionStore();
  if (!store) return null;
  try {
    const value = (await store.get(RESUME_KEY))[RESUME_KEY] as ParsedResume | undefined;
    return value?.schema === 'provisional-1' ? value : null;
  } catch {
    return null;
  }
}

async function writeSessionResume(resume: ParsedResume | null) {
  const store = sessionStore();
  if (!store) return;
  try {
    if (resume) await store.set({ [RESUME_KEY]: resume });
    else await store.remove(RESUME_KEY);
  } catch { /* memory only */ }
}

/** Removes everything this flow saved on the device (used by delete-my-data). */
export async function clearFlowData() {
  try { localStorage.removeItem(DRAFT_KEY); } catch { /* nothing saved */ }
  await writeSessionResume(null);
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

const FlowContext = createContext<FlowContextValue | null>(null);

export function FlowProvider({ children }: PropsWithChildren) {
  const [draft, setDraft] = useState(readDraft);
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

  useEffect(() => {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch { /* not persisted */ }
  }, [draft]);

  const setJobDescription = useCallback((patch: Partial<JobDraft>) => {
    setDraft((current) => ({ ...current, jobDescription: { ...current.jobDescription, ...patch } }));
  }, []);
  const setSupportingContext = useCallback((value: string) => {
    setDraft((current) => ({ ...current, supportingContext: value }));
  }, []);
  const setResume = useCallback((next: ParsedResume | null) => {
    setResumeState(next);
    void writeSessionResume(next);
  }, []);

  const value = useMemo<FlowContextValue>(() => ({
    ...draft,
    resume,
    resumeLoaded,
    setJobDescription,
    setSupportingContext,
    setResume,
  }), [draft, resume, resumeLoaded, setJobDescription, setSupportingContext, setResume]);

  return <FlowContext.Provider value={value}>{children}</FlowContext.Provider>;
}

export function useFlow(): FlowContextValue {
  const value = useContext(FlowContext);
  if (!value) throw new Error('useFlow must be used inside <FlowProvider>.');
  return value;
}

/** Like useFlow, but returns null outside the popup (e.g. on other extension pages). */
export function useOptionalFlow(): FlowContextValue | null {
  return useContext(FlowContext);
}
