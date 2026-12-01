import { describe, expect, it } from 'vitest';
import { SuggestionsShapeError, parseSuggestions } from '../types/suggestions';
import { fromStored, parseFixture, toStored, type SuggestionsResult } from '../types/review';
import liveShape from '../fixtures/suggestions/suggestions.json';
import liveShapeEmpty from '../fixtures/suggestions/suggestions_empty.json';
import labeledFull from '../../ai/fixtures/mock_responses/full_analysis.json';

// The example reply in backend/SAMproject/docs/general/api-contracts.md (POST /suggestions).
const CONTRACT_EXAMPLE = {
  suggestions: [
    {
      id: '1',
      suggestion: 'Built a Python ETL pipeline that processed 2 million rows a day.',
      reason: 'The posting asks for data pipeline experience.',
      guardrail: { status: 'supported', reasons: [], method: 'deterministic-span-check' },
    },
    {
      id: '2',
      suggestion: 'Led a team of 8 engineers building Kubernetes tooling.',
      reason: 'The posting asks for leadership.',
      guardrail: {
        status: 'unsupported',
        reasons: ['8 is not in your resume', 'kubernetes is not in your resume'],
        method: 'deterministic-span-check',
      },
    },
  ],
};

describe('parseSuggestions (api-contracts.md shape)', () => {
  it('accepts the contract example unchanged', () => {
    expect(parseSuggestions(CONTRACT_EXAMPLE)).toEqual(CONTRACT_EXAMPLE);
  });

  it('accepts an empty list', () => {
    expect(parseSuggestions({ suggestions: [] })).toEqual({ suggestions: [] });
  });

  it('keeps a well-formed backend guardrail label', () => {
    const guardrail = { status: 'unsupported', reasons: ['kubernetes is not in your resume'], method: 'deterministic-span-check' };
    expect(parseSuggestions({ suggestions: [{ id: '1', suggestion: 'S', reason: 'R', guardrail }] }))
      .toEqual({ suggestions: [{ id: '1', suggestion: 'S', reason: 'R', guardrail }] });
  });

  it.each([
    ['a status the guardrail never gives', { status: 'verified', reasons: [], method: 'deterministic-span-check' }],
    ['another method', { status: 'supported', reasons: [], method: 'llm-judge' }],
    ['no method', { status: 'supported', reasons: [] }],
    ['non-string reasons', { status: 'supported', reasons: [1], method: 'deterministic-span-check' }],
    ['a string', 'supported'],
  ])('drops a malformed guardrail label (%s), so the card stays "Check before accepting"', (_name, guardrail) => {
    expect(parseSuggestions({ suggestions: [{ id: '1', suggestion: 'S', reason: 'R', guardrail }] }))
      .toEqual({ suggestions: [{ id: '1', suggestion: 'S', reason: 'R' }] });
  });

  it('drops label and evidence fields a model might add, so they are never trusted', () => {
    const parsed = parseSuggestions({
      suggestions: [{ id: '1', suggestion: 'S', reason: 'R', status: 'supported', match: 'matched', evidence: [{ start: 0, end: 1 }] }],
      requirements: [],
    });
    expect(parsed).toEqual({ suggestions: [{ id: '1', suggestion: 'S', reason: 'R' }] });
  });

  it('turns a numeric id into a string', () => {
    expect(parseSuggestions({ suggestions: [{ id: 2, suggestion: 'S', reason: 'R' }] }).suggestions[0]!.id).toBe('2');
  });

  it.each([
    ['null', null],
    ['an array', []],
    ['a labeled analysis', { requirements: [], recommendations: [] }],
    ['suggestions not an array', { suggestions: {} }],
    ['an item that is not an object', { suggestions: ['text'] }],
    ['a missing id', { suggestions: [{ suggestion: 'S', reason: 'R' }] }],
    ['a blank id', { suggestions: [{ id: ' ', suggestion: 'S', reason: 'R' }] }],
    ['a missing suggestion', { suggestions: [{ id: '1', reason: 'R' }] }],
    ['a missing reason', { suggestions: [{ id: '1', suggestion: 'S' }] }],
    ['a non-string reason', { suggestions: [{ id: '1', suggestion: 'S', reason: 3 }] }],
    ['duplicate ids', { suggestions: [{ id: '1', suggestion: 'A', reason: 'R' }, { id: '1', suggestion: 'B', reason: 'R' }] }],
  ])('rejects %s', (_name, value) => {
    expect(() => parseSuggestions(value)).toThrow(SuggestionsShapeError);
  });
});

describe('fixtures', () => {
  it('the new-shape fixtures are exactly the contract shape, with no extra keys', () => {
    for (const fixture of [liveShape, liveShapeEmpty]) {
      expect(parseSuggestions(fixture)).toEqual(fixture);
      expect(Object.keys(fixture)).toEqual(['suggestions']);
    }
    expect(liveShape.suggestions.length).toBeGreaterThan(0);
  });

  it('parseFixture tells the two formats apart', () => {
    expect(parseFixture(liveShape).shape).toBe('unlabeled');
    expect(parseFixture(labeledFull).shape).toBe('labeled');
  });
});

describe('stored results', () => {
  const unlabeled = parseFixture(liveShape);
  const labeled = parseFixture(labeledFull);

  it('round-trips live and sample results', () => {
    for (const result of [
      { origin: 'live', data: unlabeled },
      { origin: 'sample', data: unlabeled },
      { origin: 'sample', data: labeled },
    ] satisfies SuggestionsResult[]) {
      expect(fromStored(JSON.parse(JSON.stringify(toStored(result))))).toEqual(result);
    }
  });

  it('never stores a fallback result', () => {
    expect(toStored({ origin: 'fallback', data: unlabeled, fallbackReason: 'busy' })).toBeNull();
    expect(fromStored({ v: 3, origin: 'fallback', data: unlabeled })).toBeNull();
  });

  it('rejects older formats and malformed entries, so they are fetched again', () => {
    expect(fromStored(labeledFull)).toBeNull(); // The format saved before this change.
    expect(fromStored({ v: 1, origin: 'live', data: unlabeled })).toBeNull();
    expect(fromStored({ v: 2, origin: 'live', data: unlabeled })).toBeNull(); // Old Supported labels must be fetched again.
    expect(fromStored({ v: 3, origin: 'live', data: { shape: 'unlabeled', response: { suggestions: 'x' } } })).toBeNull();
    expect(fromStored(null)).toBeNull();
  });

  it('never trusts labels from a stored "live" entry', () => {
    expect(fromStored({ v: 3, origin: 'live', data: labeled })).toBeNull();
  });
});
