import { useState } from 'react';
import { jobDescriptionError, jobTitleError } from '../utils/flow';
import { LIMITS, useFlow } from '../utils/flowState';
import './flowInputs.css';

// Minimal stub, wired to the suggestions request. Owner: Nalo (JD/context inputs).
// Replace freely; keep the field limits, which match the backend's validation.
export function JobDescriptionScreen() {
  const { jobDescription, setJobDescription } = useFlow();
  // Show the title error once the user has left the field, not before they've typed.
  const [titleTouched, setTitleTouched] = useState(false);
  const [descriptionTouched, setDescriptionTouched] = useState(false);
  const titleError = titleTouched ? jobTitleError(jobDescription.title) : null;
  const descriptionError = descriptionTouched ? jobDescriptionError(jobDescription.text) : null;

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
          required
          aria-invalid={titleError ? true : undefined}
          aria-describedby={titleError ? 'jd-title-error' : undefined}
          onChange={(event) => setJobDescription({ title: event.target.value })}
          onBlur={() => setTitleTouched(true)}
          placeholder="Software Engineering Intern"
        />
        {titleError && <small id="jd-title-error" className="flow-field-error">{titleError}</small>}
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
          required
          aria-invalid={descriptionError ? true : undefined}
          aria-describedby={descriptionError ? 'jd-description-error' : undefined}
          onChange={(event) => setJobDescription({ text: event.target.value })}
          onBlur={() => setDescriptionTouched(true)}
        />
        {descriptionError && <small id="jd-description-error" className="flow-field-error">{descriptionError}</small>}
        <small>{jobDescription.text.length.toLocaleString()} / {LIMITS.jobText.toLocaleString()}</small>
      </label>
    </section>
  );
}
