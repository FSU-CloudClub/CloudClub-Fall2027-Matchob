// Types for the LABELED sample format (ai/fixtures/mock_responses/*.json, owned by the
// AI team). This is NOT what POST /suggestions returns. Real replies carry only a guardrail
// label per suggestion, with no requirements or evidence; see ./suggestions.ts.
// ai/contracts/analysis.schema.json is not connected to the API.
// The app uses this format only to show labeled sample data in mock mode.

export type RequirementCategory = 'skill' | 'tool' | 'experience' | 'responsibility';
export type RequirementPriority = 'must' | 'nice';

export type TextSpan = {
  start: number;
  end: number;
  text: string;
};

export type Requirement = {
  id: string;
  text: string;
  category: RequirementCategory;
  priority: RequirementPriority;
  /** Character range in Analysis.job_text. */
  source_span: TextSpan;
};

export type MatchKind = 'matched' | 'partial' | 'missing';
export type SuggestionStatus = 'supported' | 'needs_confirmation' | 'unsupported';
export type EvidenceTier = 'high' | 'medium_self_attested' | 'low';

export type Evidence = TextSpan & {
  /** 'resume' ranges index Analysis.resume_text. 'evidence' ranges index the user's supporting context. */
  source: 'resume' | 'evidence';
  tier: EvidenceTier;
};

export type Recommendation = {
  requirement_id: string;
  match: MatchKind;
  original_bullet: string;
  suggestion: string;
  reason: string;
  status: SuggestionStatus;
  prompt_version: string;
  evidence?: Evidence[];
};

export type Analysis = {
  requirements: Requirement[];
  recommendations: Recommendation[];
  resume_text: string;
  job_text: string;
};

/** Request body for POST /suggestions (backend/SAMproject/docs/general/api-contracts.md). */
export type SuggestionsRequest = {
  resumeText: string;
  jobDescription: { title: string; company?: string; text: string };
  supportingContext?: string;
};

const CATEGORIES: readonly string[] = ['skill', 'tool', 'experience', 'responsibility'];
const PRIORITIES: readonly string[] = ['must', 'nice'];
const MATCHES: readonly string[] = ['matched', 'partial', 'missing'];
const STATUSES: readonly string[] = ['supported', 'needs_confirmation', 'unsupported'];
const SOURCES: readonly string[] = ['resume', 'evidence'];
const TIERS: readonly string[] = ['high', 'medium_self_attested', 'low'];

export class AnalysisShapeError extends Error {
  constructor(path: string, expected: string) {
    super(`The AI response doesn't match the analysis contract: ${path} should be ${expected}.`);
    this.name = 'AnalysisShapeError';
  }
}

type Obj = Record<string, unknown>;

function obj(value: unknown, path: string): Obj {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new AnalysisShapeError(path, 'an object');
  return value as Obj;
}
function str(o: Obj, key: string, path: string): string {
  if (typeof o[key] !== 'string') throw new AnalysisShapeError(`${path}.${key}`, 'a string');
  return o[key] as string;
}
function int(o: Obj, key: string, path: string): number {
  if (!Number.isInteger(o[key])) throw new AnalysisShapeError(`${path}.${key}`, 'an integer');
  return o[key] as number;
}
function oneOf<T extends string>(o: Obj, key: string, allowed: readonly string[], path: string): T {
  const value = o[key];
  if (typeof value !== 'string' || !allowed.includes(value)) throw new AnalysisShapeError(`${path}.${key}`, `one of ${allowed.join(', ')}`);
  return value as T;
}
function arr(o: Obj, key: string, path: string): unknown[] {
  if (!Array.isArray(o[key])) throw new AnalysisShapeError(`${path}.${key}`, 'an array');
  return o[key] as unknown[];
}

function span(value: unknown, path: string): TextSpan {
  const o = obj(value, path);
  return { start: int(o, 'start', path), end: int(o, 'end', path), text: str(o, 'text', path) };
}

/**
 * Checks an unknown value (an API reply or fixture) against the analysis contract
 * and returns a typed copy. Unknown extra keys (for example fixtures' `_comment`) are dropped.
 */
export function parseAnalysis(value: unknown): Analysis {
  const root = obj(value, 'response');
  const requirements = arr(root, 'requirements', 'response').map((item, i): Requirement => {
    const path = `requirements[${i}]`;
    const o = obj(item, path);
    return {
      id: str(o, 'id', path),
      text: str(o, 'text', path),
      category: oneOf(o, 'category', CATEGORIES, path),
      priority: oneOf(o, 'priority', PRIORITIES, path),
      source_span: span(o.source_span, `${path}.source_span`),
    };
  });
  const recommendations = arr(root, 'recommendations', 'response').map((item, i): Recommendation => {
    const path = `recommendations[${i}]`;
    const o = obj(item, path);
    const evidence = o.evidence === undefined ? undefined : arr(o, 'evidence', path).map((e, j): Evidence => {
      const ePath = `${path}.evidence[${j}]`;
      const eo = obj(e, ePath);
      return { ...span(eo, ePath), source: oneOf(eo, 'source', SOURCES, ePath), tier: oneOf(eo, 'tier', TIERS, ePath) };
    });
    return {
      requirement_id: str(o, 'requirement_id', path),
      match: oneOf(o, 'match', MATCHES, path),
      original_bullet: str(o, 'original_bullet', path),
      suggestion: str(o, 'suggestion', path),
      reason: str(o, 'reason', path),
      status: oneOf(o, 'status', STATUSES, path),
      prompt_version: str(o, 'prompt_version', path),
      ...(evidence ? { evidence } : {}),
    };
  });
  return {
    requirements,
    recommendations,
    resume_text: str(root, 'resume_text', 'response'),
    job_text: str(root, 'job_text', 'response'),
  };
}
