// Segmented progress for the flow: "Step 4 of 7 · Job description" plus one bar per step.
// Used by the popup, side panel and web app. `onDark` switches to the gold-on-garnet look
// for the header band.
type StepProgressProps = {
  /** Zero-based index of the current step. */
  current: number;
  total: number;
  label: string;
  onDark?: boolean;
};

export function StepProgress({ current, total, label, onDark = false }: StepProgressProps) {
  return (
    <div className={`step-progress${onDark ? ' step-progress--on-dark' : ''}`}>
      <p className="step-progress__label">
        <span>Step {current + 1} of {total}</span>
        <strong>{label}</strong>
      </p>
      <ol className="step-progress__bar" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <li key={i} data-state={i < current ? 'done' : i === current ? 'current' : 'todo'} />
        ))}
      </ol>
    </div>
  );
}
