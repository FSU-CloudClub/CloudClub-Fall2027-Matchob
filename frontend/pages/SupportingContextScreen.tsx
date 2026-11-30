import { LIMITS, useFlow } from '../utils/flowState';
import './flowInputs.css';

// Minimal stub, wired to the suggestions request. Owner: Nalo (JD/context inputs).
export function SupportingContextScreen() {
  const { supportingContext, setSupportingContext } = useFlow();

  return (
    <section className="screen flow-input" aria-labelledby="context-title">
      <p className="eyebrow">Step 4 · optional</p>
      <h2 id="context-title">Supporting context</h2>
      <p>Anything true that your resume leaves out, such as a project, a link or what you led. Matchob only suggests what you can back up.</p>

      <label className="flow-field">
        <span>Your notes <em>optional</em></span>
        <textarea
          rows={6}
          value={supportingContext}
          maxLength={LIMITS.supportingContext}
          onChange={(event) => setSupportingContext(event.target.value)}
          placeholder="I led the Excel-to-SQL migration; my manager can confirm."
        />
        <small>{supportingContext.length.toLocaleString()} / {LIMITS.supportingContext.toLocaleString()}</small>
      </label>
    </section>
  );
}
