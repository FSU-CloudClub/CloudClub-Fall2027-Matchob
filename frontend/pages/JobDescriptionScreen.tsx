import { LIMITS, useFlow } from '../utils/flowState';
import './flowInputs.css';

// Minimal stub, wired to the suggestions request. Owner: Nalo (JD/context inputs).
// Replace freely; keep the field limits, which match the backend's validation.
export function JobDescriptionScreen() {
  const { jobDescription, setJobDescription } = useFlow();

  return (
    <section className="screen flow-input" aria-labelledby="jd-title">
      <p className="eyebrow">The role</p>
      <h2 id="jd-title">Job description</h2>
      <p>Paste the posting you’re applying to. It’s saved on this device until you clear it.</p>

      <label className="flow-field">
        <span>Job title <em>required</em></span>
        <input
          value={jobDescription.title}
          maxLength={LIMITS.title}
          onChange={(event) => setJobDescription({ title: event.target.value })}
          placeholder="Software Engineering Intern"
        />
      </label>
      <label className="flow-field">
        <span>Company <em>optional</em></span>
        <input
          value={jobDescription.company}
          maxLength={LIMITS.company}
          onChange={(event) => setJobDescription({ company: event.target.value })}
        />
      </label>
      <label className="flow-field">
        <span>Full job description <em>required</em></span>
        <textarea
          rows={8}
          value={jobDescription.text}
          maxLength={LIMITS.jobText}
          onChange={(event) => setJobDescription({ text: event.target.value })}
        />
        <small>{jobDescription.text.length.toLocaleString()} / {LIMITS.jobText.toLocaleString()}</small>
      </label>
    </section>
  );
}
