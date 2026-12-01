import { parseAnalysis, type Analysis } from './analysis';
import { parseSuggestions, type SuggestionsResponse } from './suggestions';

/** What the review screen shows: a contract-shaped reply, or a labeled sample. */
export type ReviewData =
  | { shape: 'unlabeled'; response: SuggestionsResponse }
  | { shape: 'labeled'; analysis: Analysis };

/**
 * Where the data came from. Only `live` is a real result for the user's resume.
 * - live: POST /suggestions answered.
 * - sample: mock mode (fixtures on purpose).
 * - fallback: the live call failed and a fixture is shown instead.
 */
export type ReviewOrigin = 'live' | 'sample' | 'fallback';

export type SuggestionsResult = {
  origin: ReviewOrigin;
  data: ReviewData;
  /** Why the live call failed (fallback only). */
  fallbackReason?: string;
};

/** Reads a fixture file in either format. Labeled samples have `recommendations`. */
export function parseFixture(value: unknown): ReviewData {
  if (typeof value === 'object' && value !== null && Array.isArray((value as { suggestions?: unknown }).suggestions)) {
    return { shape: 'unlabeled', response: parseSuggestions(value) };
  }
  return { shape: 'labeled', analysis: parseAnalysis(value) };
}

// Discard labels cached before the conservative live-verification rule was introduced.
const STORED_VERSION = 3;
type StoredResult = { v: typeof STORED_VERSION; origin: 'live' | 'sample'; data: ReviewData };

/** The form saved in sessionStore. Fallback results are never stored, so a later visit retries live. */
export function toStored(result: SuggestionsResult): StoredResult | null {
  if (result.origin === 'fallback') return null;
  return { v: STORED_VERSION, origin: result.origin, data: result.data };
}

/**
 * Rebuilds a stored result, re-checking the data. Anything else (an older format, a
 * stored fallback, a tampered entry) returns null and the screen fetches again.
 */
export function fromStored(value: unknown): SuggestionsResult | null {
  if (typeof value !== 'object' || value === null) return null;
  const stored = value as Partial<Record<keyof StoredResult, unknown>>;
  if (stored.v !== STORED_VERSION || (stored.origin !== 'live' && stored.origin !== 'sample')) return null;
  const data = stored.data as { shape?: unknown; response?: unknown; analysis?: unknown } | null;
  try {
    if (data?.shape === 'unlabeled') return { origin: stored.origin, data: { shape: 'unlabeled', response: parseSuggestions(data.response) } };
    // Labels are only ever trusted from bundled samples, never from a "live" entry.
    if (data?.shape === 'labeled' && stored.origin === 'sample') return { origin: 'sample', data: { shape: 'labeled', analysis: parseAnalysis(data.analysis) } };
  } catch {
    return null;
  }
  return null;
}
