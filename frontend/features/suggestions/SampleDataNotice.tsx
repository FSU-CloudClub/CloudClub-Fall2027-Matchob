import { Button } from '../../components/Button';
import type { ReviewData, ReviewOrigin } from '../../types/review';

type SampleDataNoticeProps = {
  origin: ReviewOrigin;
  shape: ReviewData['shape'];
  /** Why the live call failed (fallback only). */
  reason?: string;
  /** Retries the live call (fallback only). */
  onRetry?: () => void;
};

export const SAMPLE_HEADING = 'Sample data, live suggestions unavailable';

/**
 * Shown above every result that isn't live: mock mode, and fallback after a failed live
 * call. Sample data must never be mistaken for suggestions about the user's own resume.
 */
export function SampleDataNotice({ origin, shape, reason, onRetry }: SampleDataNoticeProps) {
  if (origin === 'live') return null;
  return (
    <div className="rec-sample" role="status">
      <p className="rec-sample__title">{SAMPLE_HEADING}</p>
      {origin === 'fallback' ? (
        <p>The live request failed{reason ? `: ${reason}` : '.'} These suggestions are Matchob’s test data, not suggestions for your resume.</p>
      ) : (
        <p>This is the mock build. These suggestions are Matchob’s test data, and your resume and job description aren’t sent anywhere.</p>
      )}
      {shape === 'labeled' && (
        <p>Labeled sample: it shows how requirements and evidence highlighting would look. Live replies carry the guardrail label but no evidence ranges.</p>
      )}
      {origin === 'fallback' && onRetry && (
        <Button variant="secondary" onClick={onRetry}>Try live again</Button>
      )}
    </div>
  );
}
