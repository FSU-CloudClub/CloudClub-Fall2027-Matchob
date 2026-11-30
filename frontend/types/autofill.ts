import type { DetectedField } from '../../data/autofillTypes';

/** What the injected scan script returns from the job page. */
export type PageScan = {
  url: string;
  title: string;
  /** In the shape data/autofillEngine.ts expects (adapted from data/formFieldDetector.ts). */
  fields: DetectedField[];
  /** Fields the Data team's detector left out: hidden, disabled or sensitive (EEO, salary, …). */
  skippedCount: number;
  /** The page has iframes; forms inside cross-origin frames (Greenhouse, Lever embeds) can't be read. */
  hasFrames: boolean;
};

export type FillAssignment = { fieldId: string; value: string };

export type FillOutcome = {
  fieldId: string;
  status: 'filled' | 'has-value' | 'not-found' | 'page-changed';
};
