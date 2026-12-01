import type { CardKind } from './reviewLogic';

// One distinct shape per review label, so a label never depends on color alone:
// Supported = check, Needs Confirmation = exclamation, Unsupported = slashed circle,
// Missing = dash, unlabeled ("Check before accepting") = question mark.
// Decorative: the badge text next to it names the label.
export function KindIcon({ kind }: { kind: CardKind }) {
  return (
    <svg className="rec-badge__icon" viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true" focusable="false">
      {kind === 'supported' && <path d="M3.5 8.5l3 3 6-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
      {kind === 'needs_confirmation' && (
        <>
          <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.6" />
          <path d="M8 4.6v4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="8" cy="11.2" r="1" fill="currentColor" />
        </>
      )}
      {kind === 'unsupported' && (
        <>
          <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.6" />
          <path d="M3.8 12.2l8.4-8.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
      {kind === 'missing' && (
        <>
          <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.6" strokeDasharray="2.2 2" />
          <path d="M5.2 8h5.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}
      {kind === 'unlabeled' && (
        <>
          <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.6" />
          <path d="M6.2 6.3a1.9 1.9 0 1 1 2.6 1.8c-.5.2-.8.6-.8 1.1v.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="8" cy="11.6" r=".95" fill="currentColor" />
        </>
      )}
    </svg>
  );
}
