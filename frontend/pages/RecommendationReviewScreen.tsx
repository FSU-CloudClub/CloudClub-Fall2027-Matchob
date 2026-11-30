import { useMemo } from 'react';
import { RecommendationReview } from '../features/suggestions/RecommendationReview';
import { buildSuggestionsRequest, useFlow } from '../utils/flowState';

export function RecommendationReviewScreen() {
  const flow = useFlow();
  const { jobDescription, supportingContext, resumeText, resumeName } = flow;
  // Memoized on the inputs so the review only reloads when they change.
  const request = useMemo(
    () => buildSuggestionsRequest({ jobDescription, supportingContext, resumeText, resumeName }),
    [jobDescription, supportingContext, resumeText, resumeName],
  );

  const missing = [
    !resumeText && 'choose a resume',
    !jobDescription.title.trim() && 'add a job title',
    !jobDescription.text.trim() && 'paste the job description',
  ].filter(Boolean);
  const idleMessage = missing.length ? `To get suggestions, ${missing.join(', ')}.` : 'Ready for suggestions.';

  return <RecommendationReview request={request} idleMessage={idleMessage} />;
}
