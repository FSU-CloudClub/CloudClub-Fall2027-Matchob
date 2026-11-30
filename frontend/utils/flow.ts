// One list keeps the popup's preview order and progress label in sync.
export const flowSteps = [
  'Landing',
  'Resume vault',
  'Resume context',
  'Job description',
  'Supporting context',
  'Recommendation review',
  'Auto-fill review',
] as const;

/** Index of the Job description step in flowSteps. */
export const JOB_DESCRIPTION_STEP = flowSteps.indexOf('Job description');

/** Why the job title can't be used, or null when it's fine. Whitespace doesn't count. */
export function jobTitleError(title: string): string | null {
  return title.trim() ? null : 'Add a job title to continue.';
}

/**
 * Why the user can't move past `step`, or null. Used for Next in the popup, side panel
 * and web app, and for the web step list, so every way forward follows the same rule.
 */
export function stepBlockedReason(step: number, state: { jobDescription: { title: string } }): string | null {
  return step === JOB_DESCRIPTION_STEP ? jobTitleError(state.jobDescription.title) : null;
}
