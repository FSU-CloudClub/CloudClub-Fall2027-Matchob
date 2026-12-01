// Matchob's mark: an "M" drawn as two peaks with a gold point where a resume line
// meets a job requirement. Original, inline SVG; colors come from the theme
// (.brand-mark sets garnet background and gold foreground).
export function BrandMark({ className = 'brand-mark' }: { className?: string }) {
  return (
    <span className={className} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" focusable="false">
        <path d="M5 18V7.5l7 7.5 7-7.5V18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="12" cy="6" r="2.2" fill="currentColor" />
      </svg>
    </span>
  );
}
