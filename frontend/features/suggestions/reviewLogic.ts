import type { Analysis, Evidence, Recommendation, Requirement } from '../../types/analysis';

// Review rules, kept apart from the UI so they're easy to test.
// Principle: Matchob must never add experience the resume doesn't support.

export type CardKind = 'supported' | 'needs_confirmation' | 'unsupported' | 'missing';

export const KIND_LABELS: Record<CardKind, string> = {
  supported: 'Supported',
  needs_confirmation: 'Needs Confirmation',
  unsupported: 'Unsupported',
  missing: 'Missing',
};

export type Decision = {
  state: 'pending' | 'accepted' | 'rejected';
  /** The user's own wording, or null when they haven't edited the suggestion. */
  editedText: string | null;
  /** The "this is accurate" checkbox. */
  confirmed: boolean;
};

export const PENDING: Decision = { state: 'pending', editedText: null, confirmed: false };

export type ReviewItem = {
  key: string;
  requirement: Requirement | null;
  recommendation: Recommendation | null;
  kind: CardKind;
  /** False when a resume evidence range doesn't point at its quoted text. */
  evidenceVerified: boolean;
};

/** True when resume_text.slice(start, end) equals the quoted text. */
export function evidenceMatches(resumeText: string, evidence: Evidence): boolean {
  if (evidence.source !== 'resume') return true; // Supporting-context ranges can't be checked here.
  return evidence.start >= 0 && evidence.end <= resumeText.length && evidence.start < evidence.end
    && resumeText.slice(evidence.start, evidence.end) === evidence.text;
}

export function cardKind(recommendation: Recommendation | null, evidenceVerified: boolean): CardKind {
  // The fixtures mark missing requirements with status "unsupported" only because the
  // contract requires a status; `match` decides that this is a Missing card.
  if (!recommendation || recommendation.match === 'missing' || !recommendation.suggestion.trim()) return 'missing';
  // Supported needs proof. If the proof can't be found, ask the user instead.
  if (recommendation.status === 'supported' && !evidenceVerified) return 'needs_confirmation';
  return recommendation.status;
}

/** One item per requirement, in posting order, plus any recommendation whose requirement is unknown. */
export function buildReviewItems(analysis: Analysis): ReviewItem[] {
  const byRequirement = new Map<string, Recommendation>();
  for (const rec of analysis.recommendations) {
    if (!byRequirement.has(rec.requirement_id)) byRequirement.set(rec.requirement_id, rec);
  }
  const make = (key: string, requirement: Requirement | null, recommendation: Recommendation | null): ReviewItem => {
    const evidenceVerified = (recommendation?.evidence ?? []).every((e) => evidenceMatches(analysis.resume_text, e));
    return { key, requirement, recommendation, evidenceVerified, kind: cardKind(recommendation, evidenceVerified) };
  };
  const known = new Set(analysis.requirements.map((r) => r.id));
  return [
    ...analysis.requirements.map((req) => make(req.id, req, byRequirement.get(req.id) ?? null)),
    ...analysis.recommendations
      .filter((rec) => !known.has(rec.requirement_id))
      .map((rec, i) => make(`orphan-${i}-${rec.requirement_id}`, null, rec)),
  ];
}

/** The user's edit, if it is non-empty and different from the AI suggestion. */
export function effectiveEdit(item: ReviewItem, decision: Decision): string | null {
  const edited = decision.editedText?.trim();
  if (!edited || edited === item.recommendation?.suggestion.trim()) return null;
  return edited;
}

/** Why Accept is disabled, or null when the user may accept. */
export function acceptBlockedReason(item: ReviewItem, decision: Decision): string | null {
  if (item.kind === 'missing') return 'Nothing to accept: your resume has no evidence for this requirement.';
  // The user's own wording can't be checked by Matchob, so they must vouch for it.
  if (effectiveEdit(item, decision)) {
    return decision.confirmed ? null : 'Confirm your edited text is accurate before accepting.';
  }
  if (item.kind === 'unsupported') return 'Unsupported suggestions can’t be accepted. Edit it to match your real experience, or reject it.';
  if (item.kind === 'needs_confirmation' && !decision.confirmed) return 'Confirm this is accurate before accepting.';
  return null;
}

/** Whether the "this is accurate" checkbox should be shown. */
export function needsConfirmation(item: ReviewItem, decision: Decision): boolean {
  return item.kind === 'needs_confirmation' || effectiveEdit(item, decision) !== null;
}

/** The text that would go into the resume if accepted. */
export function acceptedText(item: ReviewItem, decision: Decision): string {
  return effectiveEdit(item, decision) ?? item.recommendation?.suggestion ?? '';
}
