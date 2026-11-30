import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/Button';
import { MOCK_SCENARIOS, suggestionsApi, type MockScenario } from '../../services/suggestionsApi';
import type { Analysis, SuggestionsRequest } from '../../types/analysis';
import { RecommendationCard } from './RecommendationCard';
import { PENDING, buildReviewItems, type Decision } from './reviewLogic';
import './RecommendationReview.css';

type LoadState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; analysis: Analysis };

const SCENARIO_LABELS: Record<MockScenario, string> = {
  full_analysis: 'Full analysis (all four cases)',
  supported: 'Supported only',
  needs_confirmation: 'Needs Confirmation only',
  unsupported: 'Unsupported only',
  missing: 'Missing only',
  empty: 'Empty (no requirements)',
  error: 'Error',
};

type RecommendationReviewProps = {
  /** Built from the resume, job description and supporting context. Null until those screens exist. */
  request: SuggestionsRequest | null;
  /** Shown when there is no request yet (real API mode only). */
  idleMessage?: string;
};

export function RecommendationReview({ request, idleMessage = 'Add a job description to get suggestions.' }: RecommendationReviewProps) {
  const isMock = suggestionsApi.mode === 'mock';
  const [scenario, setScenario] = useState<MockScenario | undefined>(undefined);
  const [load, setLoad] = useState<LoadState>({ status: 'idle' });
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const controller = useRef<AbortController | null>(null);

  const run = useCallback(async () => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setLoad({ status: 'loading' });
    setDecisions({});
    try {
      const analysis = await suggestionsApi.getSuggestions(request, { signal: current.signal, scenario });
      if (!current.signal.aborted) setLoad({ status: 'ready', analysis });
    } catch (error) {
      if (current.signal.aborted) return;
      setLoad({ status: 'error', message: error instanceof Error ? error.message : 'Could not load suggestions.' });
    }
  }, [request, scenario]);

  useEffect(() => {
    if (isMock || request) void run();
    return () => controller.current?.abort();
  }, [isMock, request, run]);

  const items = useMemo(() => (load.status === 'ready' ? buildReviewItems(load.analysis) : []), [load]);
  const counts = useMemo(() => {
    const result = { accepted: 0, rejected: 0, pending: 0 };
    for (const item of items) result[(decisions[item.key] ?? PENDING).state] += 1;
    return result;
  }, [items, decisions]);

  return (
    <section className="screen rec-review" aria-labelledby="rec-review-title" aria-busy={load.status === 'loading'}>
      <p className="eyebrow">{isMock ? 'Sample data' : 'Suggestions'}</p>
      <h2 id="rec-review-title">Recommendation review</h2>

      {isMock && (
        <p className="rec-mode-note">Sample mode: these results come from Matchob’s test data. Your resume and job description aren’t sent anywhere.</p>
      )}
      {isMock && (
        <div className="rec-scenario">
          <label htmlFor="rec-scenario">Sample</label>
          <select id="rec-scenario" value={scenario ?? ''} onChange={(event) => setScenario((event.target.value || undefined) as MockScenario | undefined)}>
            <option value="">Default</option>
            {MOCK_SCENARIOS.map((name) => <option key={name} value={name}>{SCENARIO_LABELS[name]}</option>)}
          </select>
        </div>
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
          <Button variant="secondary" onClick={() => void run()}>Try again</Button>
        </div>
      )}

      {load.status === 'ready' && items.length === 0 && (
        <div className="rec-state">
          <p>We couldn’t find any requirements in this posting. Try pasting the full job description.</p>
        </div>
      )}

      {load.status === 'ready' && items.length > 0 && (
        <>
          <p className="rec-summary" role="status">
            {counts.accepted} accepted · {counts.rejected} rejected · {counts.pending} to review
          </p>
          <ul className="rec-list">
            {items.map((item) => (
              <RecommendationCard
                key={item.key}
                item={item}
                analysis={load.analysis}
                decision={decisions[item.key] ?? PENDING}
                onChange={(decision) => setDecisions((current) => ({ ...current, [item.key]: decision }))}
              />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
