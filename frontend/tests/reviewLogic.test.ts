import { describe, expect, it } from 'vitest';
import {
  PENDING,
  acceptBlockedReason,
  acceptedEntries,
  buildReviewItems,
  decisionsKeyFor,
  needsConfirmation,
  restoreDecisions,
  type Decision,
  type ReviewItem,
} from '../features/suggestions/reviewLogic';
import { parseFixture, type ReviewData } from '../types/review';
import liveShape from '../fixtures/suggestions/suggestions.json';
import labeledFull from '../../ai/fixtures/mock_responses/full_analysis.json';
import labeledSupported from '../../ai/fixtures/mock_responses/supported.json';
import labeledNeeds from '../../ai/fixtures/mock_responses/needs_confirmation.json';
import labeledUnsupported from '../../ai/fixtures/mock_responses/unsupported.json';
import labeledMissing from '../../ai/fixtures/mock_responses/missing.json';
import labeledEmpty from '../../ai/fixtures/mock_responses/empty.json';

const unlabeled = (suggestions: { id: string; suggestion: string; reason: string }[]): ReviewData =>
  ({ shape: 'unlabeled', response: { suggestions } });

const decision = (patch: Partial<Decision>): Decision => ({ ...PENDING, ...patch });

// The same reply from a backend deployed before the guardrail: no `guardrail` on any item.
const liveShapeNoLabels = { suggestions: liveShape.suggestions.map(({ guardrail: _label, ...rest }) => rest) };

describe('guardrail-labeled live reply', () => {
  const items = buildReviewItems(parseFixture(liveShape));

  it('uses the backend label for each card, with its reasons', () => {
    expect(items.map((i) => i.kind)).toEqual(['supported', 'needs_confirmation', 'unsupported', 'unsupported']);
    expect(items.every((i) => i.guardrailChecked)).toBe(true);
    expect(items[0]!.guardrailReasons).toEqual([]);
    expect(items[2]!.guardrailReasons).toContain('kubernetes is not in your resume');
  });

  it('applies the label rules: Supported accepts, Needs Confirmation needs the box, Unsupported needs an edit', () => {
    const [supported, needs, unsupported] = items;
    expect(acceptBlockedReason(supported!, PENDING)).toBeNull();
    expect(needsConfirmation(supported!, PENDING)).toBe(false);
    expect(acceptBlockedReason(needs!, PENDING)).toMatch(/Confirm this is accurate/);
    expect(acceptBlockedReason(needs!, decision({ confirmed: true }))).toBeNull();
    expect(acceptBlockedReason(unsupported!, decision({ confirmed: true }))).toMatch(/can’t be accepted/);
    expect(acceptBlockedReason(unsupported!, decision({ editedText: 'Set up deployments with GitHub Actions.', confirmed: true }))).toBeNull();
  });

  it('never shows an empty suggestion as Supported', () => {
    const [item] = buildReviewItems({ shape: 'unlabeled', response: { suggestions: [
      { id: '1', suggestion: ' ', reason: '', guardrail: { status: 'supported', reasons: [], method: 'deterministic-span-check' } },
    ] } });
    expect(item!.kind).toBe('unlabeled');
    expect(item!.guardrailChecked).toBe(false);
  });
});

describe('no-label review path (backend without the guardrail)', () => {
  const items = buildReviewItems(parseFixture(liveShapeNoLabels));

  it('makes one "Check before accepting" card per suggestion, in order, with no evidence', () => {
    expect(items.map((i) => i.key)).toEqual(['s-1', 's-2', 's-3', 's-4']);
    expect(items.map((i) => i.title)).toEqual(['Suggestion 1', 'Suggestion 2', 'Suggestion 3', 'Suggestion 4']);
    for (const item of items) {
      expect(item.kind).toBe('unlabeled');
      expect(item.requirement).toBeNull();
      expect(item.evidence).toEqual([]);
      expect(item.suggestion).not.toBe('');
      expect(item.reason).not.toBe('');
    }
  });

  it('treats every unlabeled suggestion as needing confirmation', () => {
    const item = items[0]!;
    expect(needsConfirmation(item, PENDING)).toBe(true);
    expect(acceptBlockedReason(item, PENDING)).toMatch(/can’t check this against your resume/);
    expect(acceptBlockedReason(item, decision({ confirmed: true }))).toBeNull();
  });

  it('still requires the box for an edit, and a changed edit clears nothing by itself', () => {
    const item = items[1]!;
    expect(acceptBlockedReason(item, decision({ editedText: 'Helped migrate weekly reports from Excel to SQL.' }))).toMatch(/edited text/);
    expect(acceptBlockedReason(item, decision({ editedText: 'Helped migrate weekly reports from Excel to SQL.', confirmed: true }))).toBeNull();
  });

  it('blocks an empty suggestion unless the user writes their own text', () => {
    const [item] = buildReviewItems(unlabeled([{ id: '1', suggestion: '  ', reason: '' }]));
    expect(acceptBlockedReason(item!, decision({ confirmed: true }))).toMatch(/empty/);
    expect(acceptBlockedReason(item!, decision({ editedText: 'My own line', confirmed: true }))).toBeNull();
  });

  it('saved state cannot accept an unconfirmed unlabeled suggestion', () => {
    const saved = {
      's-1': { state: 'accepted', editedText: null, confirmed: false }, // Tampered: no box.
      's-2': { state: 'accepted', editedText: null, confirmed: true },
      's-3': { state: 'accepted', editedText: 'Edited', confirmed: false }, // Unconfirmed edit.
      's-4': { state: 'rejected', editedText: null, confirmed: false },
      's-99': { state: 'accepted', editedText: null, confirmed: true }, // Unknown key: ignored.
    };
    const restored = restoreDecisions(items, saved);
    expect(restored['s-1']!.state).toBe('pending');
    expect(restored['s-2']!.state).toBe('accepted');
    expect(restored['s-3']!.state).toBe('pending');
    expect(restored['s-4']!.state).toBe('rejected');
    expect(restored['s-99']).toBeUndefined();
    expect(acceptedEntries(items, restored).map((e) => e.key)).toEqual(['s-2']);
  });

  it('acceptedEntries ignores a stray accepted decision that skipped restoreDecisions', () => {
    const entries = acceptedEntries(items, { 's-1': decision({ state: 'accepted' }) });
    expect(entries).toEqual([]);
  });
});

describe('labeled samples keep their behavior', () => {
  const byKind = (data: unknown) => buildReviewItems(parseFixture(data)).map((i) => i.kind);

  it('full_analysis shows all four labels in posting order', () => {
    expect(byKind(labeledFull)).toEqual(['supported', 'needs_confirmation', 'unsupported', 'missing']);
  });

  it.each([
    ['supported', labeledSupported],
    ['needs_confirmation', labeledNeeds],
    ['unsupported', labeledUnsupported],
    ['missing', labeledMissing],
  ])('%s.json gives a %s card', (kind, data) => {
    expect(byKind(data)).toEqual([kind]);
  });

  it('empty.json has no cards', () => {
    expect(byKind(labeledEmpty)).toEqual([]);
  });

  it('keeps the accept rules for each label', () => {
    const [supported, needs, unsupported, missing] = buildReviewItems(parseFixture(labeledFull)) as [ReviewItem, ReviewItem, ReviewItem, ReviewItem];
    expect(acceptBlockedReason(supported, PENDING)).toBeNull();
    expect(needsConfirmation(supported, PENDING)).toBe(false);
    expect(acceptBlockedReason(needs, PENDING)).toMatch(/Confirm/);
    expect(acceptBlockedReason(needs, decision({ confirmed: true }))).toBeNull();
    // The Unsupported rule: can't be accepted as written, even if "confirmed".
    expect(acceptBlockedReason(unsupported, decision({ confirmed: true }))).toMatch(/Unsupported/);
    expect(acceptBlockedReason(unsupported, decision({ editedText: unsupported.suggestion, confirmed: true }))).toMatch(/Unsupported/);
    expect(acceptBlockedReason(unsupported, decision({ editedText: 'Set up automated deployments with GitHub Actions.', confirmed: true }))).toBeNull();
    expect(acceptBlockedReason(missing, decision({ confirmed: true }))).toMatch(/Nothing to accept/);
  });

  it('supported evidence points at the resume text, so it can be highlighted', () => {
    const [supported] = buildReviewItems(parseFixture(labeledFull));
    expect(supported!.evidenceVerified).toBe(true);
    expect(supported!.evidence.length).toBeGreaterThan(0);
  });

  it('a supported card whose evidence does not match becomes Needs Confirmation', () => {
    const data = parseFixture(labeledSupported);
    if (data.shape !== 'labeled') throw new Error('expected labeled');
    const broken = { ...data.analysis, resume_text: data.analysis.resume_text.replace(/[A-Za-z]/g, 'x') };
    expect(buildReviewItems({ shape: 'labeled', analysis: broken })[0]!.kind).toBe('needs_confirmation');
  });

  it('saved state cannot accept an unedited Unsupported card', () => {
    const items = buildReviewItems(parseFixture(labeledFull));
    const unsupportedKey = items[2]!.key;
    const restored = restoreDecisions(items, { [unsupportedKey]: { state: 'accepted', editedText: null, confirmed: true } });
    expect(restored[unsupportedKey]!.state).toBe('pending');
  });
});

describe('decision storage keys', () => {
  const request = { resumeText: 'R', jobDescription: { title: 'T', text: 'J' } };
  const data = parseFixture(liveShape);

  it('keeps live and sample decisions apart', () => {
    const live = decisionsKeyFor({ origin: 'live', data }, request);
    const sample = decisionsKeyFor({ origin: 'sample', data }, request);
    const fallback = decisionsKeyFor({ origin: 'fallback', data }, request);
    expect(live).not.toBe(sample);
    expect(live.startsWith('live.')).toBe(true);
    expect(sample).toBe(fallback); // Both are sample data.
  });

  it('changes when a suggestion changes or the request changes', () => {
    const base = decisionsKeyFor({ origin: 'live', data }, request);
    const changed = unlabeled([{ id: '1', suggestion: 'Different', reason: 'R' }]);
    expect(decisionsKeyFor({ origin: 'live', data: changed }, request)).not.toBe(base);
    expect(decisionsKeyFor({ origin: 'live', data }, { ...request, resumeText: 'Other' })).not.toBe(base);
  });
});
