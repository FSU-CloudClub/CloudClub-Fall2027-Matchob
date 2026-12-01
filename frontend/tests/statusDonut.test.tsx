import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { StatusDonut, donutSegments } from '../web/StatusDonut';

const C = 2 * Math.PI * 42;

describe('status donut', () => {
  it('slices are proportional to the breakdown and fill the circle', () => {
    const segments = donutSegments({ accepted: 2, edited: 1, rejected: 1, pending: 4, total: 8 });
    expect(segments.map((s) => s.key)).toEqual(['accepted', 'edited', 'rejected', 'pending']);
    expect(segments[0]!.length).toBeCloseTo(C * 2 / 8);
    expect(segments[3]!.offset).toBeCloseTo(C * 4 / 8);
    expect(segments.reduce((sum, s) => sum + s.length, 0)).toBeCloseTo(C);
  });

  it('skips empty slices and draws nothing for an empty review', () => {
    expect(donutSegments({ accepted: 0, edited: 0, rejected: 0, pending: 3, total: 3 }).map((s) => s.key)).toEqual(['pending']);
    expect(donutSegments({ accepted: 0, edited: 0, rejected: 0, pending: 0, total: 0 })).toEqual([]);
  });

  it('empty state: a dash and an explanation, no legend', () => {
    const html = renderToStaticMarkup(<StatusDonut breakdown={null} />);
    expect(html).toContain('—');
    expect(html).toContain('No suggestions reviewed yet');
    expect(html).not.toContain('donut__legend');
    expect(html).not.toContain('donut__slice ');
  });

  it('legend carries every number in text, and the chart has a text summary', () => {
    const html = renderToStaticMarkup(<StatusDonut breakdown={{ accepted: 2, edited: 1, rejected: 1, pending: 0, total: 4 }} />);
    expect(html).toContain('aria-label="3 of 4 suggestions accepted, 1 rejected, 0 still to review."');
    for (const label of ['Accepted as suggested', 'Accepted with your edit', 'Rejected', 'Still to review']) expect(html).toContain(label);
    expect(html).toContain('3/4');
  });
});
