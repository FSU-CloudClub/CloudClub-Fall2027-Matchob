import { describe, expect, it } from 'vitest';
import {
  PENDING,
  acceptedEntries,
  buildReviewItems,
  decisionsKeyFor,
  hashText,
  restoreDecisions,
  type Decision,
} from '../features/suggestions/reviewLogic';
import {
  ANALYSIS_PREFIX,
  DECISIONS_PREFIX,
  analysisStoreKeyFor,
  decisionBreakdown,
  decisionsStoreKeyFor,
  readReviewSnapshot,
  reviewCounts,
  type ReviewInputs,
} from '../features/suggestions/reviewSnapshot';
import { ANALYSIS_PREFIX as SCREEN_ANALYSIS_PREFIX, DECISIONS_PREFIX as SCREEN_DECISIONS_PREFIX } from '../features/suggestions/RecommendationReview';
import { parseFixture, toStored, type SuggestionsResult } from '../types/review';
import liveShape from '../fixtures/suggestions/suggestions.json';
import labeledFull from '../../ai/fixtures/mock_responses/full_analysis.json';

// The storage-key logic moved out of RecommendationReview.tsx. These tests pin it to the
// exact formulas it had there, so saved data stays readable, and prove the web donut
// (readReviewSnapshot + decisionBreakdown) sees exactly what the review screen restores.

const request = { resumeText: 'Alex Rivera\nPython', jobDescription: { title: 'Intern', text: 'Python, Kubernetes' } };

/** The formulas as they were written inline in RecommendationReview.tsx before the move. */
const oldAnalysisKey = (isMock: boolean, scenario: string | undefined, req: typeof request | null) =>
  `${'matchob.analysis.'}${hashText(JSON.stringify({ mock: isMock, scenario: isMock ? scenario ?? 'default' : null, request: req }))}`;
const oldDecisionsKey = (result: SuggestionsResult, req: typeof request | null) => `${'matchob.decisions.'}${decisionsKeyFor(result, req)}`;

function memoryStore(entries: Record<string, unknown> = {}) {
  const map = new Map(Object.entries(entries));
  return { get: async <T,>(key: string) => (map.has(key) ? structuredClone(map.get(key)) as T : null) };
}

/** Exactly what RecommendationReview's show() does with a stored result. */
async function screenRestore(store: ReturnType<typeof memoryStore>, result: SuggestionsResult, req: typeof request | null) {
  const key = decisionsStoreKeyFor(result, req);
  const items = buildReviewItems(result.data);
  const decisions = restoreDecisions(items, await store.get(key));
  return { items, decisions, counts: reviewCounts(items, decisions), accepted: acceptedEntries(items, decisions) };
}

describe('storage keys are unchanged by the move', () => {
  it('prefixes are the same, and the screen re-exports them', () => {
    expect(ANALYSIS_PREFIX).toBe('matchob.analysis.');
    expect(DECISIONS_PREFIX).toBe('matchob.decisions.');
    expect(SCREEN_ANALYSIS_PREFIX).toBe(ANALYSIS_PREFIX);
    expect(SCREEN_DECISIONS_PREFIX).toBe(DECISIONS_PREFIX);
  });

  it.each([
    [true, undefined, null],
    [true, 'full_analysis', null],
    [true, 'suggestions', request],
    [false, 'full_analysis', request], // the scenario is ignored outside mock mode
    [false, undefined, null],
  ] as const)('analysis key matches the old formula (mock=%s, scenario=%s)', (isMock, scenario, req) => {
    expect(analysisStoreKeyFor({ isMock, scenario, request: req })).toBe(oldAnalysisKey(isMock, scenario, req));
  });

  it('pinned values, so a format change fails loudly', () => {
    expect(analysisStoreKeyFor({ isMock: true, scenario: undefined, request: null })).toBe(`matchob.analysis.${hashText('{"mock":true,"scenario":"default","request":null}')}`);
    expect(analysisStoreKeyFor({ isMock: false, scenario: undefined, request: null })).toBe(`matchob.analysis.${hashText('{"mock":false,"scenario":null,"request":null}')}`);
    expect(hashText('{"mock":true,"scenario":"default","request":null}')).toMatch(/^[0-9a-f]{8}-\d+$/);
  });

  it('decisions key matches the old formula for live, sample and labeled results', () => {
    const live = parseFixture(liveShape);
    for (const result of [
      { origin: 'live', data: live },
      { origin: 'sample', data: live },
      { origin: 'fallback', data: live },
      { origin: 'sample', data: parseFixture(labeledFull) },
    ] satisfies SuggestionsResult[]) {
      expect(decisionsStoreKeyFor(result, request)).toBe(oldDecisionsKey(result, request));
    }
  });
});

describe('the donut sees exactly what the review screen restores', () => {
  const cases: Array<{ name: string; inputs: ReviewInputs; result: SuggestionsResult }> = [
    { name: 'mock, live-shaped sample', inputs: { isMock: true, scenario: undefined, request }, result: { origin: 'sample', data: parseFixture(liveShape) } },
    { name: 'live reply', inputs: { isMock: false, scenario: undefined, request }, result: { origin: 'live', data: parseFixture(liveShape) } },
    { name: 'labeled sample', inputs: { isMock: true, scenario: 'full_analysis', request: null }, result: { origin: 'sample', data: parseFixture(labeledFull) } },
  ];

  for (const { name, inputs, result } of cases) {
    it(name, async () => {
      const items = buildReviewItems(result.data);
      // A mix of saved decisions, including ones the rules must reject.
      const saved: Record<string, Decision> = {};
      items.forEach((item, i) => {
        saved[item.key] = [
          { state: 'accepted', editedText: null, confirmed: true },
          { state: 'accepted', editedText: null, confirmed: false },   // unconfirmed accept
          { state: 'accepted', editedText: 'My own wording', confirmed: true },
          { state: 'rejected', editedText: null, confirmed: false },
        ][i % 4] as Decision;
      });
      const store = memoryStore({
        [analysisStoreKeyFor(inputs)]: toStored(result),
        [decisionsStoreKeyFor(result, inputs.request)]: saved,
      });

      const snapshot = await readReviewSnapshot(store, inputs);
      const screen = await screenRestore(store, result, inputs.request);
      expect(snapshot).not.toBeNull();
      expect(snapshot!.items).toEqual(screen.items);
      expect(snapshot!.decisions).toEqual(screen.decisions);

      const breakdown = decisionBreakdown(snapshot!.items, snapshot!.decisions);
      expect(breakdown.accepted + breakdown.edited).toBe(screen.accepted.length);
      expect(breakdown.edited).toBe(screen.accepted.filter((e) => e.edited).length);
      expect(breakdown.rejected).toBe(screen.counts.rejected);
      expect(breakdown.pending).toBe(screen.counts.pending);
      expect(breakdown.total).toBe(items.length);
      expect(breakdown.accepted + breakdown.edited + breakdown.rejected + breakdown.pending).toBe(breakdown.total);
    });
  }

  it('restoreDecisions still resets an unconfirmed accept to pending, for both', async () => {
    const result: SuggestionsResult = { origin: 'live', data: parseFixture(liveShape) };
    const inputs: ReviewInputs = { isMock: false, scenario: undefined, request };
    const items = buildReviewItems(result.data);
    const needs = items.find((i) => i.kind === 'needs_confirmation')!;
    const unsupported = items.find((i) => i.kind === 'unsupported')!;
    const saved = {
      [needs.key]: { state: 'accepted', editedText: null, confirmed: false },        // no box
      [unsupported.key]: { state: 'accepted', editedText: null, confirmed: true },    // unsupported as written
    };
    const store = memoryStore({ [analysisStoreKeyFor(inputs)]: toStored(result), [decisionsStoreKeyFor(result, request)]: saved });

    const snapshot = await readReviewSnapshot(store, inputs);
    const screen = await screenRestore(store, result, request);
    for (const decisions of [snapshot!.decisions, screen.decisions]) {
      expect(decisions[needs.key]!.state).toBe('pending');
      expect(decisions[unsupported.key]!.state).toBe('pending');
    }
    expect(decisionBreakdown(snapshot!.items, snapshot!.decisions)).toMatchObject({ accepted: 0, edited: 0, pending: items.length });
  });

  it('an unlabeled reply: an unconfirmed accept is pending in both', async () => {
    const unlabeled = { suggestions: liveShape.suggestions.map(({ id, suggestion, reason }) => ({ id, suggestion, reason })) };
    const result: SuggestionsResult = { origin: 'live', data: parseFixture(unlabeled) };
    const inputs: ReviewInputs = { isMock: false, scenario: undefined, request };
    const items = buildReviewItems(result.data);
    expect(items.every((i) => i.kind === 'unlabeled')).toBe(true);
    const saved = { [items[0]!.key]: { state: 'accepted', editedText: null, confirmed: false } };
    const store = memoryStore({ [analysisStoreKeyFor(inputs)]: toStored(result), [decisionsStoreKeyFor(result, request)]: saved });
    const snapshot = await readReviewSnapshot(store, inputs);
    const screen = await screenRestore(store, result, request);
    expect(snapshot!.decisions).toEqual(screen.decisions);
    expect(snapshot!.decisions[items[0]!.key]!.state).toBe('pending');
  });
});

describe('snapshot empty states', () => {
  it('null when nothing is stored', async () => {
    expect(await readReviewSnapshot(memoryStore(), { isMock: true, scenario: undefined, request: null })).toBeNull();
  });

  it('null when the inputs changed since the review (different key)', async () => {
    const result: SuggestionsResult = { origin: 'sample', data: parseFixture(liveShape) };
    const store = memoryStore({ [analysisStoreKeyFor({ isMock: true, scenario: undefined, request })]: toStored(result) });
    expect(await readReviewSnapshot(store, { isMock: true, scenario: undefined, request: { ...request, resumeText: 'Other' } })).toBeNull();
  });

  it('null for a stored entry in an old or tampered format', async () => {
    const inputs: ReviewInputs = { isMock: true, scenario: undefined, request };
    expect(await readReviewSnapshot(memoryStore({ [analysisStoreKeyFor(inputs)]: labeledFull }), inputs)).toBeNull();
  });

  it('a stored review with no decisions is all pending', async () => {
    const inputs: ReviewInputs = { isMock: true, scenario: undefined, request };
    const result: SuggestionsResult = { origin: 'sample', data: parseFixture(liveShape) };
    const snapshot = await readReviewSnapshot(memoryStore({ [analysisStoreKeyFor(inputs)]: toStored(result) }), inputs);
    expect(decisionBreakdown(snapshot!.items, snapshot!.decisions)).toEqual({ accepted: 0, edited: 0, rejected: 0, pending: 4, total: 4 });
    expect(reviewCounts(snapshot!.items, {})).toEqual({ accepted: 0, rejected: 0, pending: 4 });
    expect(snapshot!.items.every((i) => (snapshot!.decisions[i.key] ?? PENDING).state === 'pending')).toBe(true);
  });
});
