import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/Button';
import { LABELED_SCENARIOS, UNLABELED_SCENARIOS, selectedMockScenario, suggestionsApi, type MockScenario } from '../../services/suggestionsApi';
import type { SuggestionsRequest } from '../../types/analysis';
import { fromStored, toStored, type SuggestionsResult } from '../../types/review';
import { useFlow } from '../../utils/flowState';
import { platform } from '@platform';
import { AcceptedSummary } from './AcceptedSummary';
import { RecommendationCard } from './RecommendationCard';
import { PENDING, acceptedEntries, buildReviewItems, decisionsKeyFor, hashText, restoreDecisions, type Decision, type ReviewItem } from './reviewLogic';
import { SampleDataNotice } from './SampleDataNotice';
import './RecommendationReview.css';

/** Saved decisions live under this prefix in platform.sessionStore (cleared by Delete my data). */
export const DECISIONS_PREFIX = 'matchob.decisions.';
/** The last analysis (derived from resume text), also in sessionStore; one entry at a time. */
export const ANALYSIS_PREFIX = 'matchob.analysis.';

type LoadState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; result: SuggestionsResult };

const SCENARIO_LABELS: Record<MockScenario, string> = {
  suggestions: 'Suggestions (like a live reply, guardrail labels)',
  suggestions_empty: 'No suggestions',
  full_analysis: 'Full analysis (all four labels)',
  supported: 'Supported only',
  needs_confirmation: 'Needs Confirmation only',
  unsupported: 'Unsupported only',
  missing: 'Missing only',
  empty: 'Empty (no requirements)',
  error: 'Error',
};

const SHOW_TEST_CONTROLS = import.meta.env.WXT_SHOW_TEST_CONTROLS === 'true';

type RecommendationReviewProps = {
  /** Built from the resume, job description and supporting context. Null until those screens exist. */
  request: SuggestionsRequest | null;
  /** Shown when there is no request yet (real API mode only). */
  idleMessage?: string;
};

export function RecommendationReview({ request, idleMessage = 'Add a job description to get suggestions.' }: RecommendationReviewProps) {
  const isMock = suggestionsApi.mode === 'mock';
  const flow = useFlow();
  // Shared with the other surface so both show the same sample.
  const scenario = selectedMockScenario(flow.mockScenario, SHOW_TEST_CONTROLS);
  const [load, setLoad] = useState<LoadState>({ status: 'idle' });
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  // Session-store key for this analysis's decisions; null until they've been restored.
  const [decisionsKey, setDecisionsKey] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  // Last decisions written to / read from storage, so changes aren't echoed back and forth.
  const synced = useRef('');
  const live = useRef<{ decisionsKey: string | null; items: ReviewItem[] }>({ decisionsKey: null, items: [] });

  // The stored analysis is keyed by a hash of everything it was computed from (resume
  // text, job text, context; the sample in mock mode), so a change to either discards it.
  const analysisStoreKey = useMemo(
    () => `${ANALYSIS_PREFIX}${hashText(JSON.stringify({ mock: isMock, scenario: isMock ? scenario ?? 'default' : null, request }))}`,
    [isMock, scenario, request],
  );

  const show = useCallback(async (result: SuggestionsResult, signal: AbortSignal) => {
    const key = `${DECISIONS_PREFIX}${decisionsKeyFor(result, request)}`;
    // Restore before showing cards; restoreDecisions re-applies every accept rule.
    const restored = restoreDecisions(buildReviewItems(result.data), await platform.sessionStore.get(key));
    if (signal.aborted) return;
    synced.current = JSON.stringify(restored);
    setDecisions(restored);
    setDecisionsKey(key);
    setLoad({ status: 'ready', result });
  }, [request]);

  const run = useCallback(async ({ refresh = false } = {}) => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setLoad({ status: 'loading' });
    setDecisionsKey(null);
    setDecisions({});
    try {
      // Reuse the result another surface (or an earlier visit) already fetched.
      // fromStored re-checks it; older formats and anything malformed are fetched again.
      let result = refresh ? null : fromStored(await platform.sessionStore.get<unknown>(analysisStoreKey));
      if (!result) {
        result = await suggestionsApi.getSuggestions(request, { signal: current.signal, scenario });
        if (current.signal.aborted) return;
        // Store it, then drop results for older inputs. Never delete the current key:
        // the other surface may be storing the same result at the same moment.
        // Fallback results aren't stored (toStored returns null), so the next visit retries live.
        const stored = toStored(result);
        if (stored) {
          await platform.sessionStore.set(analysisStoreKey, stored);
          await platform.sessionStore.removeByPrefix(ANALYSIS_PREFIX, analysisStoreKey);
        }
      }
      await show(result, current.signal);
    } catch (error) {
      if (current.signal.aborted) return;
      setLoad({ status: 'error', message: error instanceof Error ? error.message : 'Could not load suggestions.' });
    }
  }, [request, scenario, analysisStoreKey, show]);

  useEffect(() => {
    if (isMock || request) void run();
    // No inputs any more (e.g. resume removed): drop the stored analysis.
    else void platform.sessionStore.removeByPrefix(ANALYSIS_PREFIX);
    return () => controller.current?.abort();
  }, [isMock, request, run]);

  // Save every change: the extension popup can close at any moment.
  useEffect(() => {
    if (!decisionsKey) return;
    const json = JSON.stringify(decisions);
    if (json === synced.current) return;
    synced.current = json;
    void platform.sessionStore.set(decisionsKey, decisions);
  }, [decisionsKey, decisions]);

  const items = useMemo(() => (load.status === 'ready' ? buildReviewItems(load.result.data) : []), [load]);
  const ready = load.status === 'ready' ? load.result : null;
  const texts = ready?.data.shape === 'labeled' ? { resume: ready.data.analysis.resume_text, job: ready.data.analysis.job_text } : undefined;
  const isSample = ready ? ready.origin !== 'live' : isMock;
  live.current = { decisionsKey, items };

  // Follow decisions made in the other surface (re-checked against the accept rules).
  useEffect(() => platform.sessionStore.subscribe(DECISIONS_PREFIX, (key, value) => {
    if (key !== live.current.decisionsKey) return;
    const restored = restoreDecisions(live.current.items, value);
    const json = JSON.stringify(restored);
    if (json === synced.current) return;
    synced.current = json;
    setDecisions(restored);
  }), []);
  const accepted = useMemo(() => acceptedEntries(items, decisions), [items, decisions]);
  const counts = useMemo(() => {
    const result = { accepted: 0, rejected: 0, pending: 0 };
    for (const item of items) result[(decisions[item.key] ?? PENDING).state] += 1;
    return result;
  }, [items, decisions]);

  return (
    <section className="screen rec-review" aria-labelledby="rec-review-title" aria-busy={load.status === 'loading'}>
      <p className="eyebrow">{isSample ? 'Sample data' : 'Suggestions'}</p>
      <h2 id="rec-review-title">Recommendation review</h2>

      {isMock && SHOW_TEST_CONTROLS && (
        <div className="rec-scenario">
          <label htmlFor="rec-scenario">Sample</label>
          <select id="rec-scenario" value={scenario ?? ''} onChange={(event) => flow.setMockScenario(event.target.value || undefined)}>
            <option value="">Default ({SCENARIO_LABELS[suggestionsApi.defaultScenario]})</option>
            <optgroup label="Like a live reply">
              {UNLABELED_SCENARIOS.map((name) => <option key={name} value={name}>{SCENARIO_LABELS[name]}</option>)}
            </optgroup>
            <optgroup label="Labeled samples (sample data)">
              {LABELED_SCENARIOS.map((name) => <option key={name} value={name}>{SCENARIO_LABELS[name]}</option>)}
            </optgroup>
            <optgroup label="States">
              <option value="error">{SCENARIO_LABELS.error}</option>
            </optgroup>
          </select>
        </div>
      )}

      {ready && (
        <SampleDataNotice
          origin={ready.origin}
          shape={ready.data.shape}
          reason={ready.fallbackReason}
          onRetry={() => void run({ refresh: true })}
        />
      )}

      {load.status === 'idle' && (
        <div className="rec-state"><p>{idleMessage}</p></div>
      )}

      {load.status === 'loading' && (
        <div className="rec-state" role="status">
          <span className="rec-spinner" aria-hidden="true" />
          <p>Comparing your resume with the job description…</p>
        </div>
      )}

      {load.status === 'error' && (
        <div className="rec-state rec-state--error" role="alert">
          <p>{load.message}</p>
          <Button variant="secondary" onClick={() => void run({ refresh: true })}>Try again</Button>
        </div>
      )}

      {ready && items.length === 0 && (
        <div className="rec-state">
          <p>{ready.data.shape === 'labeled'
            ? 'We couldn’t find any requirements in this posting. Try pasting the full job description.'
            : 'No suggestions came back for this job. Try pasting the full job description, or add supporting context.'}</p>
        </div>
      )}

      {ready && items.length > 0 && (
        <>
          <p className="rec-summary" role="status">
            {counts.accepted} accepted · {counts.rejected} rejected · {counts.pending} to review
          </p>
          <ul className="rec-list">
            {items.map((item) => (
              <RecommendationCard
                key={item.key}
                item={item}
                texts={texts}
                decision={decisions[item.key] ?? PENDING}
                onChange={(decision) => setDecisions((current) => ({ ...current, [item.key]: decision }))}
              />
            ))}
          </ul>
          <AcceptedSummary entries={accepted} sample={isSample} />
        </>
      )}
    </section>
  );
}
