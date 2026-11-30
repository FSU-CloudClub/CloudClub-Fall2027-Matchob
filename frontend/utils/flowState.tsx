import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import type { SuggestionsRequest } from '../types/analysis';

// Shared state for the popup's Resume → Job description → Context → Review flow.
//
// The popup closes whenever it loses focus, so the job description and context
// drafts are kept in localStorage (extension-origin only; no extra permission).
// Resume text is personal data and stays in memory only.

export const LIMITS = { title: 200, company: 200, jobText: 20000, supportingContext: 2000, resumeText: 20000 } as const;

type JobDraft = { title: string; company: string; text: string };

export type FlowState = {
  jobDescription: JobDraft;
  supportingContext: string;
  /** Plain text of the resume to tailor; set by the resume parser. Null until one is chosen. */
  resumeText: string | null;
  resumeName: string | null;
};

type FlowContextValue = FlowState & {
  setJobDescription: (patch: Partial<JobDraft>) => void;
  setSupportingContext: (value: string) => void;
  setResume: (resume: { name: string; text: string } | null) => void;
};

const DRAFT_KEY = 'matchob.flowDraft.v1';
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

/** Removes the saved drafts (used by delete-my-data). */
export function clearFlowDrafts() {
  try { localStorage.removeItem(DRAFT_KEY); } catch { /* nothing saved */ }
}

/** The POST /suggestions body, or null while a required part is missing. */
export function buildSuggestionsRequest(state: FlowState): SuggestionsRequest | null {
  const title = state.jobDescription.title.trim();
  const text = state.jobDescription.text.trim();
  const resumeText = state.resumeText?.trim();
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
  const [resume, setResumeState] = useState<{ name: string; text: string } | null>(null);

  useEffect(() => {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch { /* not persisted */ }
  }, [draft]);

  const setJobDescription = useCallback((patch: Partial<JobDraft>) => {
    setDraft((current) => ({ ...current, jobDescription: { ...current.jobDescription, ...patch } }));
  }, []);
  const setSupportingContext = useCallback((value: string) => {
    setDraft((current) => ({ ...current, supportingContext: value }));
  }, []);

  const value = useMemo<FlowContextValue>(() => ({
    ...draft,
    resumeText: resume?.text ?? null,
    resumeName: resume?.name ?? null,
    setJobDescription,
    setSupportingContext,
    setResume: setResumeState,
  }), [draft, resume, setJobDescription, setSupportingContext]);

  return <FlowContext.Provider value={value}>{children}</FlowContext.Provider>;
}

export function useFlow(): FlowContextValue {
  const value = useContext(FlowContext);
  if (!value) throw new Error('useFlow must be used inside <FlowProvider>.');
  return value;
}
