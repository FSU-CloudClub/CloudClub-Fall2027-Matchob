// The POST /suggestions reply, per backend/SAMproject/docs/general/api-contracts.md:
//   { "suggestions": [{ "id": "1", "suggestion": "...", "reason": "...",
//                       "guardrail": { "status": "supported", "reasons": [], "method": "deterministic-span-check" } }] }
// The model writes id, suggestion and reason. The backend's deterministic guardrail
// (ai/guardrails/classify.py) adds `guardrail` and deletes any label the model wrote.
// The backend doesn't check the model's shape, so parseSuggestions() is the only check.
// A reply without `guardrail` (a backend deployed before the guardrail) still parses; its
// cards stay "Check before accepting". If the contract changes, update api-contracts.md,
// this file and the fixtures in frontend/fixtures/suggestions/ in the same PR.

export type GuardrailStatus = 'supported' | 'needs_confirmation' | 'unsupported';

/** The only method the backend uses. A label with any other method is ignored. */
export const GUARDRAIL_METHOD = 'deterministic-span-check';

/** Set by the backend's rule-based check, never by the model. */
export type GuardrailLabel = {
  status: GuardrailStatus;
  /** Why the status isn't supported, e.g. "kubernetes is not in your resume". Empty when supported. */
  reasons: string[];
  method: typeof GUARDRAIL_METHOD;
};

export type Suggestion = {
  /** Unique within one reply. The model numbers them "1", "2", ... */
  id: string;
  /** The change to make. */
  suggestion: string;
  /** Why it fits this job. */
  reason: string;
  /** The backend guardrail's label. Absent on replies from a backend without it. */
  guardrail?: GuardrailLabel;
};

export type SuggestionsResponse = {
  suggestions: Suggestion[];
};

export class SuggestionsShapeError extends Error {
  constructor(path: string, expected: string) {
    super(`The suggestions reply doesn't match the API contract: ${path} should be ${expected}.`);
    this.name = 'SuggestionsShapeError';
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const GUARDRAIL_STATUSES: readonly string[] = ['supported', 'needs_confirmation', 'unsupported'];
const MAX_REASONS = 20;

/**
 * The backend's label, or undefined if it isn't exactly the guardrail's shape. A malformed
 * label is dropped, not rejected, so the card falls back to "Check before accepting":
 * a broken label never lowers the bar.
 */
function parseGuardrail(value: unknown): GuardrailLabel | undefined {
  if (!isObject(value)) return undefined;
  if (typeof value.status !== 'string' || !GUARDRAIL_STATUSES.includes(value.status)) return undefined;
  if (value.method !== GUARDRAIL_METHOD) return undefined;
  if (!Array.isArray(value.reasons) || !value.reasons.every((r) => typeof r === 'string')) return undefined;
  return { status: value.status as GuardrailStatus, reasons: (value.reasons as string[]).slice(0, MAX_REASONS), method: GUARDRAIL_METHOD };
}

/**
 * Checks an unknown value (an API reply or fixture) against the contract and returns a
 * typed copy. Other keys are dropped, including any `status`, `match` or evidence fields a
 * model might add. The only label kept is the backend's `guardrail` object, and only when
 * it has the guardrail's exact shape (see api-contracts.md: the backend deletes any
 * `guardrail` key the model wrote before adding its own).
 * A numeric id (the model wrote 1 instead of "1") is accepted and turned into a string.
 */
export function parseSuggestions(value: unknown): SuggestionsResponse {
  if (!isObject(value)) throw new SuggestionsShapeError('the reply', 'an object');
  if (!Array.isArray(value.suggestions)) throw new SuggestionsShapeError('suggestions', 'an array');
  const seen = new Set<string>();
  const suggestions = value.suggestions.map((item, i): Suggestion => {
    const path = `suggestions[${i}]`;
    if (!isObject(item)) throw new SuggestionsShapeError(path, 'an object');
    const rawId = item.id;
    const id = typeof rawId === 'number' && Number.isFinite(rawId) ? String(rawId) : rawId;
    if (typeof id !== 'string' || !id.trim()) throw new SuggestionsShapeError(`${path}.id`, 'a non-empty string');
    if (seen.has(id)) throw new SuggestionsShapeError(`${path}.id`, `unique (“${id}” appears twice)`);
    seen.add(id);
    if (typeof item.suggestion !== 'string') throw new SuggestionsShapeError(`${path}.suggestion`, 'a string');
    if (typeof item.reason !== 'string') throw new SuggestionsShapeError(`${path}.reason`, 'a string');
    const guardrail = parseGuardrail(item.guardrail);
    return guardrail ? { id, suggestion: item.suggestion, reason: item.reason, guardrail } : { id, suggestion: item.suggestion, reason: item.reason };
  });
  return { suggestions };
}
