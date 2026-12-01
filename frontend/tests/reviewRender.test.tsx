import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AcceptedSummary } from '../features/suggestions/AcceptedSummary';
import { RecommendationCard } from '../features/suggestions/RecommendationCard';
import { SAMPLE_HEADING, SampleDataNotice } from '../features/suggestions/SampleDataNotice';
import { PENDING, buildReviewItems, type ReviewItem } from '../features/suggestions/reviewLogic';
import { parseFixture } from '../types/review';
import liveShape from '../fixtures/suggestions/suggestions.json';
import labeledFull from '../../ai/fixtures/mock_responses/full_analysis.json';

const noop = () => {};
const card = (item: ReviewItem, texts?: { resume: string; job: string }, decision = PENDING) =>
  renderToStaticMarkup(<RecommendationCard item={item} texts={texts} decision={decision} onChange={noop} />);
// The Accept button is the first <button> in the actions row.
const acceptButton = (html: string) => /<button[^>]*>Accept<\/button>/.exec(html)?.[0] ?? '';

describe('review card with a guardrail label', () => {
  const [supported, needs, unsupported] = buildReviewItems(parseFixture(liveShape));

  it('Supported: badge, the check note, and Accept enabled with no box', () => {
    const html = card(supported!);
    expect(html).toContain('rec-badge--supported');
    expect(html).toContain('Matchob checked this against your resume');
    expect(html).not.toContain('type="checkbox"');
    expect(acceptButton(html)).not.toContain('disabled');
  });

  it('Needs Confirmation: lists the reasons and needs the box', () => {
    const html = card(needs!);
    expect(html).toContain('What the guardrail found');
    expect(html).toContain('Your resume says you helped; this drops that');
    expect(html).toContain('type="checkbox"');
    expect(acceptButton(html)).toContain('disabled');
  });

  it('Unsupported: lists the reasons and blocks Accept', () => {
    const html = card(unsupported!);
    expect(html).toContain('rec-badge--unsupported');
    expect(html).toContain('kubernetes is not in your resume');
    expect(acceptButton(html)).toContain('disabled');
  });
});

describe('review card with no label', () => {
  const noLabels = { suggestions: liveShape.suggestions.map(({ guardrail: _label, ...rest }) => rest) };
  const [first] = buildReviewItems(parseFixture(noLabels));

  it('shows the suggestion, reason, badge and accurate box, with Accept disabled', () => {
    const html = card(first!);
    expect(html).toContain('Check before accepting');
    expect(html).toContain('Suggestion 1');
    expect(html).toContain('Wrote Python scripts to clean survey data');
    expect(html).toContain('The posting asks for experience writing Python scripts');
    expect(html).toContain('type="checkbox"');
    expect(acceptButton(html)).toContain('disabled');
    expect(html).not.toContain('<mark>');
  });

  it('enables Accept once the box is ticked', () => {
    expect(acceptButton(card(first!, undefined, { ...PENDING, confirmed: true }))).not.toContain('disabled');
  });

  it('renders a placeholder instead of blank text when suggestion and reason are empty', () => {
    const [empty] = buildReviewItems({ shape: 'unlabeled', response: { suggestions: [{ id: 'x', suggestion: '', reason: '' }] } });
    const html = card(empty!);
    expect(html).toContain('No suggested text was returned.');
    expect(html).toContain('No reason was given.');
    expect(acceptButton(html)).toContain('disabled');
  });
});

describe('review card with labels', () => {
  const data = parseFixture(labeledFull);
  if (data.shape !== 'labeled') throw new Error('expected labeled');
  const texts = { resume: data.analysis.resume_text, job: data.analysis.job_text };
  const [supported, needs, unsupported, missing] = buildReviewItems(data) as [ReviewItem, ReviewItem, ReviewItem, ReviewItem];

  it('highlights evidence on a Supported card', () => {
    const html = card(supported, texts);
    expect(html).toContain('Supported');
    expect(html).toContain('<mark>');
    expect(acceptButton(html)).not.toContain('disabled');
  });

  it('asks for confirmation on Needs Confirmation and blocks Unsupported', () => {
    expect(card(needs, texts)).toContain('type="checkbox"');
    expect(acceptButton(card(unsupported, texts, { ...PENDING, confirmed: true }))).toContain('disabled');
    expect(card(missing, texts)).toContain('Dismiss');
  });

  it('does not crash or highlight when the source texts are missing', () => {
    for (const item of [supported, needs, unsupported, missing]) {
      const html = card(item);
      expect(html).not.toContain('<mark>');
      expect(html.length).toBeGreaterThan(0);
    }
  });
});

describe('sample-data notice', () => {
  it('is shown in mock mode', () => {
    const html = renderToStaticMarkup(<SampleDataNotice origin="sample" shape="unlabeled" />);
    expect(html).toContain(SAMPLE_HEADING);
    expect(html).toContain('mock build');
  });

  it('marks labeled samples as sample data', () => {
    const html = renderToStaticMarkup(<SampleDataNotice origin="sample" shape="labeled" />);
    expect(html).toContain(SAMPLE_HEADING);
    expect(html).toContain('Labeled sample');
  });

  it('is shown on fallback with the reason and a retry button', () => {
    const html = renderToStaticMarkup(<SampleDataNotice origin="fallback" shape="unlabeled" reason="The AI service is busy." onRetry={noop} />);
    expect(html).toContain(SAMPLE_HEADING);
    expect(html).toContain('The live request failed: The AI service is busy.');
    expect(html).toContain('Try live again');
  });

  it('is not shown for live results', () => {
    expect(renderToStaticMarkup(<SampleDataNotice origin="live" shape="unlabeled" />)).toBe('');
  });

  it('the accepted summary warns when entries come from sample data', () => {
    const entries = [{ key: 's-1', requirement: 'Suggestion 1', text: 'T', edited: false }];
    expect(renderToStaticMarkup(<AcceptedSummary entries={entries} sample />)).toContain('Sample data:');
    expect(renderToStaticMarkup(<AcceptedSummary entries={entries} />)).not.toContain('Sample data:');
  });
});
