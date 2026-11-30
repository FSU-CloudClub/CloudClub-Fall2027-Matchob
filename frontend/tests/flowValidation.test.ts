import { describe, expect, it } from 'vitest';
import { JOB_DESCRIPTION_STEP, flowSteps, jobTitleError, stepBlockedReason } from '../utils/flow';

const withTitle = (title: string) => ({ jobDescription: { title } });

describe('job title validation', () => {
  it('blocks an empty or whitespace-only title', () => {
    for (const title of ['', ' ', '\t\n  ']) expect(jobTitleError(title)).toBe('Add a job title to continue.');
  });

  it('accepts any title with visible text', () => {
    for (const title of ['Intern', '  Software Engineering Intern  ', 'QA']) expect(jobTitleError(title)).toBeNull();
  });

  it('blocks Next on the Job description step only', () => {
    expect(flowSteps[JOB_DESCRIPTION_STEP]).toBe('Job description');
    expect(stepBlockedReason(JOB_DESCRIPTION_STEP, withTitle('   '))).toMatch(/job title/);
    expect(stepBlockedReason(JOB_DESCRIPTION_STEP, withTitle('Intern'))).toBeNull();
    for (let step = 0; step < flowSteps.length; step++) {
      if (step !== JOB_DESCRIPTION_STEP) expect(stepBlockedReason(step, withTitle(''))).toBeNull();
    }
  });
});
