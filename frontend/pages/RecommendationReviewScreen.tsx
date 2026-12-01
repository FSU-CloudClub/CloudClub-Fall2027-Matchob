import { useMemo } from 'react';
import { RecommendationReview } from '../features/suggestions/RecommendationReview';
import { SignInNotice } from '../features/suggestions/SignInNotice';
import { useAuthSession } from '../utils/authSession';
import { buildSuggestionsRequest, useFlow } from '../utils/flowState';

export function RecommendationReviewScreen() {
  const { jobDescription, supportingContext, resume } = useFlow();
  const session = useAuthSession();
  // Memoized on the inputs so the review only reloads when they change.
  const request = useMemo(
    () => buildSuggestionsRequest({ jobDescription, supportingContext, resume }),
    [jobDescription, supportingContext, resume],
  );

  const missing = [
    !resume && 'choose a resume on the Resume context step',
    !jobDescription.title.trim() && 'add a job title',
    !jobDescription.text.trim() && 'paste the job description',
  ].filter(Boolean);
  const idleMessage = missing.length ? `To get suggestions, ${missing.join(', ')}.` : 'Ready for suggestions.';

  return (
    <>
      <SignInNotice session={session} />
      <RecommendationReview request={request} idleMessage={idleMessage} />
    </>
  );
}
