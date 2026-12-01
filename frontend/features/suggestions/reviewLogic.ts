import type { Analysis, Evidence, Recommendation, Requirement, SuggestionsRequest } from '../../types/analysis';
import type { ReviewData, SuggestionsResult } from '../../types/review';
import type { Suggestion } from '../../types/suggestions';

// Review rules, kept apart from the UI so they're easy to test.
// Principle: Matchob must never add experience the resume doesn't support.
//
// Live /suggestions replies carry the backend guardrail's label (api-contracts.md):
// supported, needs_confirmation or unsupported, from deterministic rules, not the model.
// A reply without a label (an older backend, or a malformed label) gives kind 'unlabeled',
// which follows the Needs Confirmation rule: Accept requires the "this is accurate" box.
// A missing label never lowers the bar. The 'missing' kind only comes from the AI team's samples.

export type CardKind = 'supported' | 'needs_confirmation' | 'unsupported' | 'missing' | 'unlabeled';

export const KIND_LABELS: Record<CardKind, string> = {
  supported: 'Supported',
  needs_confirmation: 'Needs Confirmation',
  unsupported: 'Unsupported',
  missing: 'Missing',
  unlabeled: 'Check before accepting',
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
  /** Card heading: the requirement (labeled samples) or "Suggestion N". */
  title: string;
  /** Labeled samples only. */
  requirement: Requirement | null;
  kind: CardKind;
  /** The AI's suggested text. Can be empty. */
  suggestion: string;
  reason: string;
  /** The resume line being rewritten (labeled samples only; '' otherwise). */
  originalBullet: string;
  /** Labeled samples only; [] otherwise. */
  evidence: Evidence[];
  /** False when a resume evidence range doesn't point at its quoted text. */
  evidenceVerified: boolean;
  /** True when the label came from the backend guardrail (live-shaped replies). */
  guardrailChecked: boolean;
  /** The guardrail's reasons for its label; [] for supported or labeled samples. */
  guardrailReasons: string[];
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
function buildLabeledItems(analysis: Analysis): ReviewItem[] {
  const byRequirement = new Map<string, Recommendation>();
  for (const rec of analysis.recommendations) {
    if (!byRequirement.has(rec.requirement_id)) byRequirement.set(rec.requirement_id, rec);
  }
  const make = (key: string, requirement: Requirement | null, recommendation: Recommendation | null): ReviewItem => {
    const evidence = recommendation?.evidence ?? [];
    const evidenceVerified = evidence.every((e) => evidenceMatches(analysis.resume_text, e));
    return {
      key,
      title: requirement?.text || 'Suggestion',
      requirement,
      kind: cardKind(recommendation, evidenceVerified),
      suggestion: recommendation?.suggestion ?? '',
      reason: recommendation?.reason ?? '',
      originalBullet: recommendation?.original_bullet ?? '',
      evidence,
      evidenceVerified,
      guardrailChecked: false,
      guardrailReasons: [],
    };
  };
  const known = new Set(analysis.requirements.map((r) => r.id));
  return [
    ...analysis.requirements.map((req) => make(req.id, req, byRequirement.get(req.id) ?? null)),
    ...analysis.recommendations
      .filter((rec) => !known.has(rec.requirement_id))
      .map((rec, i) => make(`orphan-${i}-${rec.requirement_id}`, null, rec)),
  ];
}

/** Card kind for a contract-shaped suggestion: the guardrail's label, or 'unlabeled'. */
export function liveKind(suggestion: Suggestion): CardKind {
  // An empty suggestion has nothing to accept, whatever the label says.
  if (!suggestion.guardrail || !suggestion.suggestion.trim()) return 'unlabeled';
  return suggestion.guardrail.status;
}

/** Review cards for either a contract-shaped reply (guardrail labels) or a labeled sample. */
export function buildReviewItems(data: ReviewData): ReviewItem[] {
  if (data.shape === 'labeled') return buildLabeledItems(data.analysis);
  return data.response.suggestions.map((s, i): ReviewItem => {
    const kind = liveKind(s);
    return {
      key: `s-${s.id}`,
      title: `Suggestion ${i + 1}`,
      requirement: null,
      kind,
      suggestion: s.suggestion,
      reason: s.reason,
      originalBullet: '',
      evidence: [],
      evidenceVerified: true, // No evidence ranges are claimed, so none can fail to match.
      guardrailChecked: kind !== 'unlabeled',
      guardrailReasons: kind !== 'unlabeled' ? s.guardrail?.reasons ?? [] : [],
    };
  });
}

/** The user's edit, if it is non-empty and different from the AI suggestion. */
export function effectiveEdit(item: ReviewItem, decision: Decision): string | null {
  const edited = decision.editedText?.trim();
  if (!edited || edited === item.suggestion.trim()) return null;
  return edited;
}

/** Why Accept is disabled, or null when the user may accept. */
export function acceptBlockedReason(item: ReviewItem, decision: Decision): string | null {
  if (item.kind === 'missing') return 'Nothing to accept: your resume has no evidence for this requirement.';
  // The user's own wording can't be checked by Matchob, so they must vouch for it.
  if (effectiveEdit(item, decision)) {
    return decision.confirmed ? null : 'Confirm your edited text is accurate before accepting.';
  }
  if (!item.suggestion.trim()) return 'Nothing to accept: this suggestion is empty. Edit it or reject it.';
  if (item.kind === 'unsupported') return 'Unsupported suggestions can’t be accepted. Edit it to match your real experience, or reject it.';
  if (item.kind === 'unlabeled' && !decision.confirmed) return 'Matchob can’t check this against your resume. Confirm it’s accurate before accepting.';
  if (item.kind === 'needs_confirmation' && !decision.confirmed) return 'Confirm this is accurate before accepting.';
  return null;
}

/** Whether the "this is accurate" checkbox should be shown. */
export function needsConfirmation(item: ReviewItem, decision: Decision): boolean {
  return item.kind === 'needs_confirmation' || item.kind === 'unlabeled' || effectiveEdit(item, decision) !== null;
}

/** The text that would go into the resume if accepted. */
export function acceptedText(item: ReviewItem, decision: Decision): string {
  return effectiveEdit(item, decision) ?? item.suggestion;
}

// ── Saved decisions ─────────────────────────────────────────────────────────

/** Short stable key for a string (FNV-1a + length). Not a security hash. */
export function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${hash.toString(16).padStart(8, '0')}-${text.length}`;
}

/** Stable key for one analysis (same job text + resume text → same key). */
export function analysisKey(analysis: Pick<Analysis, 'job_text' | 'resume_text'>): string {
  return hashText(`${analysis.job_text}\u0000${analysis.resume_text}`);
}

/**
 * Storage key (after the decisions prefix) for one result's decisions. Live and sample
 * decisions never share a key, so a choice made on sample data can't carry over to live
 * suggestions. An unlabeled reply has no resume or job text, so it's keyed by the request
 * plus the suggestions themselves: a changed suggestion starts fresh.
 */
export function decisionsKeyFor(result: SuggestionsResult, request: SuggestionsRequest | null): string {
  if (result.data.shape === 'labeled') return `labeled.${analysisKey(result.data.analysis)}`;
  const origin = result.origin === 'live' ? 'live' : 'sample';
  return `${origin}.${hashText(JSON.stringify({ request, suggestions: result.data.response.suggestions }))}`;
}

const STATES: readonly string[] = ['pending', 'accepted', 'rejected'];
const MAX_EDIT_LENGTH = 2000;

/**
 * Rebuilds decisions from storage. Anything malformed becomes PENDING, and every saved
 * "accepted" is re-checked with acceptBlockedReason(), so stored state can never accept
 * something the rules block (e.g. an unedited Unsupported or an unconfirmed edit).
 */
export function restoreDecisions(items: ReviewItem[], saved: unknown): Record<string, Decision> {
  const result: Record<string, Decision> = {};
  const source = saved && typeof saved === 'object' ? saved as Record<string, unknown> : {};
  for (const item of items) {
    const raw = source[item.key];
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    if (typeof r.state !== 'string' || !STATES.includes(r.state)) continue;
    const decision: Decision = {
      state: r.state as Decision['state'],
      editedText: typeof r.editedText === 'string' ? r.editedText.slice(0, MAX_EDIT_LENGTH) : null,
      confirmed: r.confirmed === true,
    };
    if (decision.state === 'accepted' && acceptBlockedReason(item, decision) !== null) {
      result[item.key] = { ...decision, state: 'pending', confirmed: false };
    } else {
      result[item.key] = decision;
    }
  }
  return result;
}

export type AcceptedEntry = { key: string; requirement: string; text: string; edited: boolean };

/** Accepted suggestions in posting order, for the summary and copy. */
export function acceptedEntries(items: ReviewItem[], decisions: Record<string, Decision>): AcceptedEntry[] {
  return items.flatMap((item) => {
    const decision = decisions[item.key];
    if (!decision || decision.state !== 'accepted' || acceptBlockedReason(item, decision) !== null) return [];
    return [{
      key: item.key,
      requirement: item.title,
      text: acceptedText(item, decision),
      edited: effectiveEdit(item, decision) !== null,
    }];
  });
}
