// The POST /suggestions reply, per backend/SAMproject/docs/general/api-contracts.md:
//   { "suggestions": [{ "id": "1", "suggestion": "...", "reason": "..." }] }
// The backend returns the Bedrock prompt's JSON unchanged and doesn't check its shape,
// so parseSuggestions() is the only check. Real replies carry no labels or evidence.
// If the contract changes, update api-contracts.md, this file and the fixtures in
// frontend/fixtures/suggestions/ in the same PR.

export type Suggestion = {
  /** Unique within one reply. The model numbers them "1", "2", ... */
  id: string;
  /** The change to make. */
  suggestion: string;
  /** Why it fits this job. */
  reason: string;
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

/**
 * Checks an unknown value (an API reply or fixture) against the contract and returns a
 * typed copy. Other keys are dropped, including any label- or evidence-like fields a
 * model might add: the app never trusts a label it can't verify.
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
    return { id, suggestion: item.suggestion, reason: item.reason };
  });
  return { suggestions };
}
