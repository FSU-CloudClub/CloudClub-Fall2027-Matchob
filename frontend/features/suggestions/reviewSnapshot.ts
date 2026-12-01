import type { SuggestionsRequest } from '../../types/analysis';
import { fromStored, type SuggestionsResult } from '../../types/review';
import {
  PENDING,
  acceptedEntries,
  buildReviewItems,
  decisionsKeyFor,
  hashText,
  restoreDecisions,
  type Decision,
  type ReviewItem,
} from './reviewLogic';

// Where the review screen keeps its result and saved decisions, and how they're read back.
// SAFETY-CRITICAL: these keys decide which saved decisions are restored. The review
// screen (RecommendationReview.tsx) and anything that summarizes decisions (the web
// donut) must use these functions, so both always restore through restoreDecisions(),
// which re-applies every accept rule. Changing a key format orphans users' saved data.

/** Saved decisions live under this prefix in platform.sessionStore (cleared by Delete my data). */
export const DECISIONS_PREFIX = 'matchob.decisions.';
/** The last analysis (derived from resume text), also in sessionStore; one entry at a time. */
export const ANALYSIS_PREFIX = 'matchob.analysis.';

export type ReviewInputs = {
  /** suggestionsApi.mode === 'mock' */
  isMock: boolean;
  /** The picked sample (mock mode), already validated with isMockScenario; undefined = default. */
  scenario: string | undefined;
  /** buildSuggestionsRequest(flow): null while a required input is missing. */
  request: SuggestionsRequest | null;
};

/**
 * The stored analysis is keyed by a hash of everything it was computed from (resume
 * text, job text, context; the sample in mock mode), so a change to either discards it.
 */
export function analysisStoreKeyFor({ isMock, scenario, request }: ReviewInputs): string {
  return `${ANALYSIS_PREFIX}${hashText(JSON.stringify({ mock: isMock, scenario: isMock ? scenario ?? 'default' : null, request }))}`;
}

/** Session-store key for one result's saved decisions. */
export function decisionsStoreKeyFor(result: SuggestionsResult, request: SuggestionsRequest | null): string {
  return `${DECISIONS_PREFIX}${decisionsKeyFor(result, request)}`;
}

/** Accepted / rejected / pending, as the review screen's summary line counts them. */
export function reviewCounts(items: ReviewItem[], decisions: Record<string, Decision>) {
  const result = { accepted: 0, rejected: 0, pending: 0 };
  for (const item of items) result[(decisions[item.key] ?? PENDING).state] += 1;
  return result;
}

export type DecisionBreakdown = {
  /** Accepted as the AI wrote it. */
  accepted: number;
  /** Accepted with the user's own (confirmed) wording. */
  edited: number;
  rejected: number;
  /** Everything else, including any accept the rules block. */
  pending: number;
  total: number;
};

/**
 * The four slices of the web donut. Accepted and edited come from acceptedEntries(), the
 * same list the Accepted suggestions summary shows, so a blocked accept never counts.
 */
export function decisionBreakdown(items: ReviewItem[], decisions: Record<string, Decision>): DecisionBreakdown {
  const entries = acceptedEntries(items, decisions);
  const edited = entries.filter((e) => e.edited).length;
  const accepted = entries.length - edited;
  const rejected = items.filter((item) => decisions[item.key]?.state === 'rejected').length;
  return { accepted, edited, rejected, pending: items.length - entries.length - rejected, total: items.length };
}

type SnapshotStore = { get<T>(key: string): Promise<T | null> };

export type ReviewSnapshot = {
  result: SuggestionsResult;
  items: ReviewItem[];
  decisions: Record<string, Decision>;
};

/**
 * Reads what the review screen would show for these inputs, without fetching anything:
 * the stored result and its saved decisions, restored through restoreDecisions() exactly
 * like the review screen does. Null when nothing is stored (no review yet, or the inputs
 * changed since).
 */
export async function readReviewSnapshot(store: SnapshotStore, inputs: ReviewInputs): Promise<ReviewSnapshot | null> {
  const result = fromStored(await store.get<unknown>(analysisStoreKeyFor(inputs)));
  if (!result) return null;
  const items = buildReviewItems(result.data);
  const decisions = restoreDecisions(items, await store.get(decisionsStoreKeyFor(result, inputs.request)));
  return { result, items, decisions };
}
