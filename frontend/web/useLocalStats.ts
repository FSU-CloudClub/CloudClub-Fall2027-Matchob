import { useEffect, useMemo, useState } from 'react';
import { platform } from '@platform';
import { decisionBreakdown, readReviewSnapshot, type DecisionBreakdown } from '../features/suggestions/reviewSnapshot';
import { resumeApi } from '../services/resumeApi';
import { selectedMockScenario, suggestionsApi } from '../services/suggestionsApi';
import type { ReviewOrigin } from '../types/review';
import { buildSuggestionsRequest, useFlow } from '../utils/flowState';

// Numbers for the web landing, read from local state only. Nothing is invented: anything
// that can't be read is reported as unavailable, and the UI shows "—" with a note.

export type ResumeStat = { status: 'loading' } | { status: 'ready'; count: number } | { status: 'unavailable' };
export type ReviewStat =
  | { status: 'loading' }
  | { status: 'none' }
  | { status: 'ready'; breakdown: DecisionBreakdown; origin: ReviewOrigin };

export function useLocalStats() {
  const flow = useFlow();
  const [resumes, setResumes] = useState<ResumeStat>({ status: 'loading' });
  const [review, setReview] = useState<ReviewStat>({ status: 'loading' });

  // The same inputs the review screen keys its stored result by.
  const request = useMemo(
    () => buildSuggestionsRequest({ jobDescription: flow.jobDescription, supportingContext: flow.supportingContext, resume: flow.resume }),
    [flow.jobDescription, flow.supportingContext, flow.resume],
  );
  const scenario = selectedMockScenario(flow.mockScenario, import.meta.env.WXT_SHOW_TEST_CONTROLS === 'true');

  useEffect(() => {
    let active = true;
    resumeApi.getResumes()
      .then((list) => { if (active) setResumes({ status: 'ready', count: list.length }); })
      .catch(() => { if (active) setResumes({ status: 'unavailable' }); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!flow.resumeLoaded) return; // The key depends on the resume; wait until it's read.
    let active = true;
    void readReviewSnapshot(platform.sessionStore, { isMock: suggestionsApi.mode === 'mock', scenario, request })
      .then((snapshot) => {
        if (!active) return;
        setReview(snapshot
          ? { status: 'ready', breakdown: decisionBreakdown(snapshot.items, snapshot.decisions), origin: snapshot.result.origin }
          : { status: 'none' });
      })
      .catch(() => { if (active) setReview({ status: 'none' }); });
    return () => { active = false; };
  }, [flow.resumeLoaded, scenario, request]);

  return { resumes, review, jobTitle: flow.jobDescription.title.trim() };
}
