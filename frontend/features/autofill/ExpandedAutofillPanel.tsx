import { useEffect, useMemo, useRef, useState } from 'react';
import { platform } from '@platform';
import { APPLICATION_FIELDS, matchApplicationFields, type ApplicationKey } from '../../../data/applicationDetails';
import { Button } from '../../components/Button';
import { getProfile } from '../../services/profileApi';
import { downloadResume } from '../../services/resumeFiles';
import type { FillAssignment, FillOutcome, PageScan } from '../../types/autofill';
import { useFlow } from '../../utils/flowState';
import { flowSteps } from '../../utils/flow';
import { APPLICATION_DRAFT_KEY, applicationAccount, saveApplicationDraft } from './applicationSession';
import { chooseEducation, chooseExperience, newApplicationDraft, restoreApplicationDraft, type ApplicationDraft } from './applicationDraft';
import './AutofillPanel.css';

type Adapter = {
  scan: () => Promise<PageScan>;
  fill: (assignments: FillAssignment[], scan: PageScan) => Promise<FillOutcome[]>;
  watchPageChanges?: (scan: PageScan, changed: () => void) => () => void;
};
type ScanState = { status: 'idle' | 'scanning' } | { status: 'ready'; scan: PageScan };
const OUTCOMES: Record<FillOutcome['status'], string> = {
  filled: 'Filled', 'has-value': 'Skipped: already had a value', 'not-found': 'Skipped: field disappeared',
  'page-changed': 'Skipped: page changed. Scan again', 'not-editable': 'Skipped: control cannot be filled', failed: 'Not filled: complete it yourself',
};
const GROUPS: { title: string; keys: ApplicationKey[] }[] = [
  { title: 'Personal and address', keys: ['firstname', 'lastname', 'preferredName', 'email', 'phoneNumber', 'street', 'city', 'state', 'postalCode'] },
  { title: 'Education', keys: ['school', 'degree', 'major', 'graduation'] },
  { title: 'Experience', keys: ['jobTitle', 'employer', 'startDate', 'endDate', 'duties'] },
  { title: 'Skills and links', keys: ['skills', 'linkedinUrl', 'githubUrl', 'portfolioUrl'] },
  { title: 'Documents and application answers', keys: ['coverLetter', 'workAuthorization', 'sponsorship'] },
];
const sourceNames = { profile: 'From profile', resume: 'From resume', user: 'Entered by you' };
const longFields = new Set<ApplicationKey>(['duties', 'skills', 'coverLetter']);
const dateFields = new Set<ApplicationKey>(['graduation', 'startDate', 'endDate']);

export function ApplicationReviewEditor({ draft, change, disabled = false }: { draft: ApplicationDraft; change: (next: ApplicationDraft) => void; disabled?: boolean }) {
  function update(key: ApplicationKey, value: string) {
    change({ ...draft, values: { ...draft.values, [key]: value }, sources: { ...draft.sources, [key]: 'user' } });
  }
  function choose(kind: 'education' | 'experience', id: string) {
    const next = { ...draft, values: { ...draft.values }, sources: { ...draft.sources } };
    if (kind === 'education') chooseEducation(next, id); else chooseExperience(next, id);
    change(next);
  }
  return <>{GROUPS.map(({ title, keys }, i) => <details className="af-card af-review-group" key={title} open={i === 0}>
    <summary>{title}</summary>
    {i === 1 && <>
      <label className="af-choice">Choose education
        <select className="field-control" disabled={disabled} value={draft.educationId} onChange={e => choose('education', e.target.value)}>
          <option value="">Enter details yourself</option>
          {draft.education.map(r => <option value={r.id} key={r.id}>{r.school} · {r.degree}</option>)}
        </select>
      </label>
      <p className="af-note">Keep expected graduation and degree status as stated. A missing month stays blank.</p>
      {draft.education.find(r => r.id === draft.educationId) && <details className="af-source"><summary>Original education text</summary><pre>{draft.education.find(r => r.id === draft.educationId)!.source}</pre></details>}
    </>}
    {i === 2 && <>
      <label className="af-choice">Choose experience
        <select className="field-control" disabled={disabled} value={draft.experienceId} onChange={e => choose('experience', e.target.value)}>
          <option value="">Enter details yourself</option>
          {draft.experience.map(r => <option value={r.id} key={r.id}>{r.jobTitle} · {r.employer}</option>)}
        </select>
      </label>
      <p className="af-note">Choose one job. Duties stay in the original wording; accepted AI suggestions are not inserted here.</p>
      {draft.experience.find(r => r.id === draft.experienceId) && <details className="af-source"><summary>Original experience text</summary><pre>{draft.experience.find(r => r.id === draft.experienceId)!.source}</pre></details>}
      {draft.experience.find(r => r.id === draft.experienceId)?.current && <p className="af-note">The source says this job is current. Its end date is blank.</p>}
    </>}
    {i === 4 && <p className="af-note">Attach the resume PDF on the application yourself. Only supply a cover letter you want to use. Eligibility answers start unanswered; salary, EEO and final consent stay manual.</p>}
    <div className="af-expanded-fields">{keys.map(key => {
      const value = draft.values[key] || '';
      const label = APPLICATION_FIELDS[key];
      const eligibility = key === 'workAuthorization' || key === 'sponsorship';
      const props = { className: 'field-control', value, onChange: (e: { target: { value: string } }) => update(key, e.target.value), disabled };
      return <label key={key}><span>{label}</span>
        {eligibility ? <select {...props}><option value="">Not answered</option><option>Yes</option><option>No</option></select>
          : longFields.has(key) ? <textarea {...props} rows={key === 'duties' || key === 'coverLetter' ? 5 : 3} maxLength={12000} />
          : <input {...props} maxLength={500} type={dateFields.has(key) ? 'month' : key === 'email' ? 'email' : key.endsWith('Url') ? 'url' : key === 'phoneNumber' ? 'tel' : 'text'} />}
        <small>{value ? sourceNames[draft.sources[key] || 'user'] : 'Missing or not supplied — leave blank or enter it yourself'}</small>
      </label>;
    })}</div>
  </details>)}</>;
}

export function ExpandedAutofillPanel({ adapter }: { adapter?: Adapter }) {
  const { resume, resumeLoaded, setStep } = useFlow();
  const [draft, setDraft] = useState<ApplicationDraft | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [eligibility, setEligibility] = useState(false);
  const [revision, setRevision] = useState(0);
  const [scanState, setScan] = useState<ScanState>({ status: 'idle' });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [outcomes, setOutcomes] = useState<FillOutcome[] | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const pageRevision = useRef(0);
  const watchPageChanges = adapter?.watchPageChanges;
  useEffect(() => {
    if (scanState.status !== 'ready' || !watchPageChanges) return;
    return watchPageChanges(scanState.scan, () => {
      pageRevision.current++;
      setScan({ status: 'idle' }); setOutcomes(null); setEligibility(false); setSelected(new Set());
      setError('The application page changed. Scan this page again before filling.');
    });
  }, [scanState, watchPageChanges]);
  useEffect(() => {
    const auth = platform.auth.subscribe(() => { setDraft(null); setRevision(n => n + 1); });
    const storage = platform.sessionStore.subscribe(APPLICATION_DRAFT_KEY, (_key, value) => {
      if (value === null) { setDraft(null); setRevision(n => n + 1); }
    });
    return () => { auth(); storage(); };
  }, []);
  useEffect(() => {
    let active = true;
    setDraft(null); setReviewed(false); setEligibility(false); setScan({ status: 'idle' }); setOutcomes(null); setError('');
    if (!resumeLoaded) return;
    void (async () => {
      const account = await applicationAccount();
      if (!account) { if (active) setError('Sign in again to review your application details.'); return; }
      let loaded = true;
      const profile = await getProfile().catch(() => { loaded = false; return null; });
      const fresh = newApplicationDraft(account, profile, resume);
      const saved = await platform.sessionStore.get(APPLICATION_DRAFT_KEY);
      if (!active) return;
      setDraft(restoreApplicationDraft(saved, fresh));
      setNote(loaded ? '' : 'Your profile could not be loaded. Enter and review the missing details yourself.');
    })().catch(() => { if (active) setError('Could not load your details. Reopen this step and try again.'); });
    return () => { active = false; };
  }, [resume, resumeLoaded, revision]);

  const matches = useMemo(() => scanState.status === 'ready' && draft ? matchApplicationFields(draft.values, scanState.scan.fields, eligibility) : [], [draft, scanState, eligibility]);
  const ready = matches.filter(m => m.status === 'matched' && m.value);
  const manual = matches.filter(m => m.status !== 'matched');
  const chosen = ready.filter(m => selected.has(m.fieldId));
  const scanHasEligibility = scanState.status === 'ready' && scanState.scan.fields.some(f => /authorization|sponsorship|authorized to work/i.test([f.label, f.name, f.question].join(' ')));
  function change(next: ApplicationDraft) {
    setDraft(next); setReviewed(false); setEligibility(false); setOutcomes(null); setError('');
    void saveApplicationDraft(next).then(ok => { if (!ok) { setReviewed(false); setError('Your account or resume changed. Reopen this step before filling.'); } });
  }
  async function scan() {
    if (!adapter) return;
    setScan({ status: 'scanning' }); setEligibility(false); setOutcomes(null); setError('');
    try { const next = await adapter.scan(); setScan({ status: 'ready', scan: next }); setSelected(new Set(next.fields.map(f => f.id))); }
    catch (e) { setScan({ status: 'idle' }); setError(e instanceof Error ? e.message : 'Scan failed.'); }
  }
  async function fill() {
    if (!adapter || !draft || !reviewed || scanState.status !== 'ready') return;
    const revisionAtStart = pageRevision.current;
    setBusy(true); setError(''); setOutcomes(null);
    try {
      if (!await saveApplicationDraft(draft)) throw new Error('Your account or resume changed. Reopen this step and review again.');
      const next = await adapter.fill(chosen.map(m => ({ fieldId: m.fieldId, value: m.value! })), scanState.scan);
      if (revisionAtStart === pageRevision.current) {
        if (next.some(o => o.status === 'page-changed')) {
          setScan({ status: 'idle' }); setEligibility(false);
          setError('The application page changed. Scan this page again before filling.');
        } else setOutcomes(next);
      }
    } catch (e) { if (revisionAtStart === pageRevision.current) setError(e instanceof Error ? e.message : 'Fill failed.'); }
    finally { setBusy(false); }
  }
  return <section className="screen autofill-screen" aria-labelledby="expanded-title">
    <div className="autofill-heading"><p className="autofill-eyebrow">Application assistant</p><h2 id="expanded-title">Review your application details</h2>
      <p>Check the facts once, choose what to fill, and review the application before submitting it yourself.</p></div>
    <p className="af-card" role="note"><strong>Sample application demo</strong><br />Autofill works with the included sample job application. Support for other application websites is planned; their fields and controls need separate compatibility testing.</p>
    <p className="af-note">These corrections stay on this device {platform.sessionStoreLifetime}. They do not change your saved profile or resume. Missing facts are left blank.</p>
    {resumeLoaded && <div className="af-card">
      <strong>{resume ? `Selected resume: ${resume.source.fileName}` : 'No resume selected'}</strong>
      {!resume && <p className="af-note">Your saved profile is available. Choose a resume to load its education, experience and skills.</p>}
      <Button variant="secondary" disabled={busy || scanState.status === 'scanning'} onClick={() => setStep(flowSteps.indexOf('Resume context'))}>{resume ? 'Change resume' : 'Choose a resume'}</Button>
    </div>}
    {note && <p className="af-warn">{note}</p>}
    {error && <p role="alert" className="af-error">{error}</p>}
    {!draft && !error && <p role="status">Loading details…</p>}
    {draft && <>
      <ApplicationReviewEditor draft={draft} change={change} disabled={busy || scanState.status === 'scanning'} />
      {resume?.source.resumeId && <div className="af-card"><strong>Resume to attach: {resume.source.fileName}</strong><p className="af-note">Download this PDF, then use the application’s file chooser. Matchob does not attach files automatically.</p>
        <Button variant="secondary" onClick={() => { void downloadResume(resume.source.resumeId!, resume.source.fileName).catch(() => setError('Download failed. Download the PDF from Resume Vault instead.')); }}>Download selected resume</Button></div>}
      <label className="af-confirm af-card"><input type="checkbox" disabled={busy || scanState.status === 'scanning'} checked={reviewed} onChange={e => setReviewed(e.target.checked)} />
        <span>I reviewed these details and chose the correct education and experience.</span></label>
      {!adapter ? <p className="af-note">Page filling works in the Chrome extension. Review these details there too; the website and extension keep separate local drafts.</p>
        : <div className="af-card"><Button disabled={!reviewed || scanState.status === 'scanning' || busy} onClick={() => void scan()}>{scanState.status === 'scanning' ? 'Scanning…' : scanState.status === 'ready' ? 'Scan again' : 'Scan this page'}</Button>
          {!reviewed && <p className="af-warn">Review and confirm your details before scanning.</p>}
          {scanState.status === 'ready' && <p className="af-note">Scanned “{scanState.scan.title || 'this application'}”. {scanState.scan.skippedCount} hidden, disabled or sensitive fields were excluded.{scanState.scan.hasFrames && ' Forms inside embedded frames must be completed manually.'}</p>}</div>}
      {scanState.status === 'ready' && <>
        {scanHasEligibility && <div className="af-card"><p className="af-note">Check the exact eligibility questions on this page. Your answers are never inferred from your resume.</p>
          <label className="af-confirm"><input type="checkbox" disabled={busy} checked={eligibility} onChange={e => setEligibility(e.target.checked)} /><span>I confirm the eligibility answers above for this application.</span></label></div>}
        <div className="af-card"><h3>Ready to fill <span>{ready.length}</span></h3>
          <ul className="af-list">{ready.map(m => <li key={m.fieldId}><label className="af-row"><input type="checkbox" disabled={busy} checked={selected.has(m.fieldId)} onChange={() => setSelected(current => { const next = new Set(current); if (next.has(m.fieldId)) next.delete(m.fieldId); else next.add(m.fieldId); return next; })} /><span>{m.label}</span><strong>{m.value}</strong></label></li>)}</ul>
          <Button disabled={!reviewed || !chosen.length || busy} onClick={() => void fill()}>{busy ? 'Filling…' : `Fill ${chosen.length} ${chosen.length === 1 ? 'field' : 'fields'}`}</Button>
          {outcomes && <div role="status"><p><strong>{outcomes.filter(o => o.status === 'filled').length} filled.</strong> Review the page and complete the remaining fields yourself. Nothing was submitted.</p><ul className="af-list">{outcomes.map(o => <li key={o.fieldId}><span>{matches.find(m => m.fieldId === o.fieldId)?.label}</span><strong>{OUTCOMES[o.status]}</strong></li>)}</ul></div>}
        </div>
        <details className="af-card" open><summary>Needs you or left unchanged <span>{manual.length}</span></summary><p className="af-note">Required attachments, missing facts, existing answers, salary, EEO and final consent still need your review.</p><ul className="af-list">{manual.map(m => <li key={m.fieldId}><span>{m.label}</span><em>{m.reason}</em></li>)}</ul></details>
      </>}
    </>}
  </section>;
}
