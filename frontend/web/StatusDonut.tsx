import type { DecisionBreakdown } from '../features/suggestions/reviewSnapshot';

// Suggestion status for the current review, as a small inline-SVG donut with a text
// legend (the legend carries every number, so the chart never relies on color alone).
// Values come from saved decisions via reviewSnapshot.ts; there is no sample fill.

const SLICES = [
  { key: 'accepted', label: 'Accepted as suggested', className: 'donut-slice--accepted' },
  { key: 'edited', label: 'Accepted with your edit', className: 'donut-slice--edited' },
  { key: 'rejected', label: 'Rejected', className: 'donut-slice--rejected' },
  { key: 'pending', label: 'Still to review', className: 'donut-slice--pending' },
] as const;

const R = 42;
const C = 2 * Math.PI * R;

/** Dash segments for each non-zero slice, in order, as fractions of the circle. */
export function donutSegments(b: DecisionBreakdown) {
  if (!b.total) return [];
  let offset = 0;
  return SLICES.flatMap((slice) => {
    const value = b[slice.key];
    if (!value) return [];
    const length = (value / b.total) * C;
    const segment = { ...slice, value, length, offset };
    offset += length;
    return [segment];
  });
}

export function StatusDonut({ breakdown }: { breakdown: DecisionBreakdown | null }) {
  const total = breakdown?.total ?? 0;
  const done = breakdown ? breakdown.accepted + breakdown.edited : 0;
  const segments = breakdown ? donutSegments(breakdown) : [];
  const summary = breakdown && total
    ? `${done} of ${total} suggestions accepted, ${breakdown.rejected} rejected, ${breakdown.pending} still to review.`
    : 'No suggestions reviewed yet.';

  return (
    <div className="donut">
      <svg className="donut__chart" viewBox="0 0 100 100" role="img" aria-label={summary}>
        <circle className="donut__track" cx="50" cy="50" r={R} />
        {segments.map((s) => (
          <circle
            key={s.key}
            className={`donut__slice ${s.className}`}
            cx="50"
            cy="50"
            r={R}
            strokeDasharray={`${s.length} ${C - s.length}`}
            strokeDashoffset={-s.offset}
          />
        ))}
        <text className="donut__value" x="50" y="49" textAnchor="middle">{total ? `${done}/${total}` : '—'}</text>
        <text className="donut__caption" x="50" y="63" textAnchor="middle">accepted</text>
      </svg>
      {total ? (
        <ul className="donut__legend">
          {SLICES.map((s) => (
            <li key={s.key}>
              <span className={`donut__swatch ${s.className}`} aria-hidden="true" />
              <span>{s.label}</span>
              <strong>{breakdown![s.key]}</strong>
            </li>
          ))}
        </ul>
      ) : (
        <p className="donut__empty">No suggestions reviewed yet. Your accepted, edited and rejected suggestions show up here.</p>
      )}
    </div>
  );
}
