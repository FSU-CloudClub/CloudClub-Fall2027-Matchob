import { useState, type FormEvent } from 'react';
import { Button } from '../../components/Button';
import { profileApi, validateProfileInput, YEARS, type ProfileInput, type Year } from '../../services/profileApi';

type Draft = { firstname: string; lastname: string; email: string; phoneNumber: string; age: string; year: string; major: string; websites: string };

const EMPTY: Draft = { firstname: '', lastname: '', email: '', phoneNumber: '', age: '', year: '', major: '', websites: '' };

function toInput(draft: Draft): ProfileInput {
  const websites = draft.websites.split('\n').map((u) => u.trim()).filter(Boolean);
  return {
    firstname: draft.firstname.trim(),
    lastname: draft.lastname.trim(),
    email: draft.email.trim(),
    phoneNumber: draft.phoneNumber.trim(),
    // Never a made-up default: an empty or invalid age fails validation instead.
    age: draft.age.trim() === '' ? Number.NaN : Number(draft.age),
    year: draft.year as Year,
    major: draft.major.trim(),
    ...(websites.length ? { websites } : {}),
  };
}

// Fields match POST /profile (backend/SAMproject/src/dynamodb-pipeline/profile_helpers.py).
export function CreateProfileScreen({ onCreated }: { onCreated: () => void }) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof ProfileInput, string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');

  const field = (key: keyof Draft) => ({
    value: draft[key],
    onChange: (event: { target: { value: string } }) => setDraft({ ...draft, [key]: event.target.value }),
    'aria-invalid': errors[key as keyof ProfileInput] ? true : undefined,
    'aria-describedby': errors[key as keyof ProfileInput] ? `profile-${key}-error` : undefined,
  });
  const error = (key: keyof ProfileInput) =>
    errors[key] ? <small id={`profile-${key}-error`} className="profile-field-error">{errors[key]}</small> : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const input = toInput(draft);
    const found = validateProfileInput(input);
    setErrors(found);
    setServerError('');
    if (Object.keys(found).length) return;
    setSubmitting(true);
    try {
      await profileApi.createProfile(input);
      onCreated();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not create your profile.';
      // 409: a profile already exists (e.g. created in another tab), so carry on.
      if (/already exists/i.test(message)) { onCreated(); return; }
      setServerError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="screen profile-create" aria-labelledby="profile-create-title">
      <p className="eyebrow">Welcome</p>
      <h2 id="profile-create-title">Create your profile</h2>
      <p>Matchob needs a profile before it can store resumes. Autofill uses your name, email and phone from here.</p>

      <form className="profile-form" onSubmit={(event) => void submit(event)} noValidate>
        <div className="profile-row">
          <label>First name<input autoComplete="given-name" {...field('firstname')} />{error('firstname')}</label>
          <label>Last name<input autoComplete="family-name" {...field('lastname')} />{error('lastname')}</label>
        </div>
        <label>Email<input type="email" autoComplete="email" {...field('email')} />{error('email')}</label>
        <label>Phone<input type="tel" autoComplete="tel" {...field('phoneNumber')} />{error('phoneNumber')}</label>
        <div className="profile-row">
          <label>Year
            <select {...field('year')}>
              <option value="">Choose…</option>
              {YEARS.map((y) => <option key={y} value={y}>{y[0]!.toUpperCase() + y.slice(1)}</option>)}
            </select>
            {error('year')}
          </label>
          <label>Age<input type="number" inputMode="numeric" min={13} max={120} {...field('age')} />{error('age')}</label>
        </div>
        <p className="profile-note">Age is required for your Matchob profile. Matchob doesn’t use it for suggestions or autofill.</p>
        <label>Major<input {...field('major')} />{error('major')}</label>
        <label>Websites <em>optional, one per line</em>
          <textarea rows={2} placeholder="https://github.com/you" {...field('websites')} />
          {error('websites')}
        </label>

        {serverError && <p className="profile-error" role="alert">{serverError}</p>}
        <Button type="submit" disabled={submitting}>{submitting ? 'Creating…' : 'Create profile'}</Button>
      </form>
    </section>
  );
}
