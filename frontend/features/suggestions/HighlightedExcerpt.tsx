type HighlightedExcerptProps = {
  /** Full source text (resume_text or job_text). */
  source: string;
  start: number;
  end: number;
  /** Extra characters of context on each side, cut at line breaks. */
  context?: number;
};

// Shows the marked range with the rest of its line around it.
export function HighlightedExcerpt({ source, start, end, context = 70 }: HighlightedExcerptProps) {
  const lineStart = source.lastIndexOf('\n', start - 1) + 1;
  const nextBreak = source.indexOf('\n', end);
  const lineEnd = nextBreak === -1 ? source.length : nextBreak;
  const from = Math.max(lineStart, start - context);
  const to = Math.min(lineEnd, end + context);

  return (
    <p className="excerpt">
      {from > lineStart && '…'}
      {source.slice(from, start)}
      <mark>{source.slice(start, end)}</mark>
      {source.slice(end, to)}
      {to < lineEnd && '…'}
    </p>
  );
}
