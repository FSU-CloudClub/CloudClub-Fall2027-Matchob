import { useEffect, useMemo, useState } from 'react';
import { matchFields } from '../../../data/autofillEngine';
import type { ContactKey, FieldMatch, ResumeContact } from '../../../data/autofillTypes';
import { Button } from '../../components/Button';
import { fillActivePage, scanActivePage } from '../../services/autofill';
import { getProfile, type Profile } from '../../services/profileApi';
import type { FillOutcome, PageScan } from '../../types/autofill';
import { readSessionResume } from '../../utils/flowState';
import './AutofillPanel.css';

const DETAIL_FIELDS: Array<{ key: Exclude<ContactKey, 'fullName'>; label: string; type: string }> = [
  { key: 'firstname', label: 'First name', type: 'text' },
  { key: 'lastname', label: 'Last name', type: 'text' },
  { key: 'email', label: 'Email', type: 'email' },
  { key: 'phoneNumber', label: 'Phone', type: 'tel' },
  { key: 'linkedinUrl', label: 'LinkedIn', type: 'url' },
  { key: 'githubUrl', label: 'GitHub', type: 'url' },
];

const OUTCOME_TEXT: Record<FillOutcome['status'], string> = {
  filled: 'Filled',
  'has-value': 'Skipped: already had a value',
  'not-found': 'Skipped: field disappeared',
  'page-changed': 'Skipped: the page changed. Scan again',
};

function siteFrom(websites: string[] | undefined, host: string) {
  return websites?.find((url) => { try { return new URL(url).hostname.replace(/^www\./, '') === host; } catch { return false; } });
}

/** Profile first for name/phone/email (confirmed data); resume for profile links it lacks. */
function mergeDetails(profile: Profile | null, resume: ResumeContact): ResumeContact {
  return {
    firstname: profile?.firstname ?? '',
    lastname: profile?.lastname ?? '',
    email: profile?.email ?? resume.email ?? '',
    phoneNumber: profile?.phoneNumber ?? '',
    linkedinUrl: siteFrom(profile?.websites, 'linkedin.com') ?? resume.linkedinUrl ?? '',
    githubUrl: siteFrom(profile?.websites, 'github.com') ?? resume.githubUrl ?? '',
  };
}

type ScanState =
  | { status: 'idle' }
  | { status: 'scanning' }
  | { status: 'error'; message: string }
  | { status: 'ready'; scan: PageScan };

export function AutofillPanel() {
  const [details, setDetails] = useState<ResumeContact>({});
  const [sourceNote, setSourceNote] = useState('Loading your details…');
  const [confirmed, setConfirmed] = useState(false);
  const [scanState, setScanState] = useState<ScanState>({ status: 'idle' });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filling, setFilling] = useState(false);
  const [outcomes, setOutcomes] = useState<FillOutcome[] | null>(null);
  const [fillError, setFillError] = useState('');

  useEffect(() => {
    let active = true;
    void (async () => {
      const [profile, resume] = await Promise.all([
        getProfile().catch(() => undefined),
        readSessionResume(),
      ]);
      if (!active) return;
      setDetails(mergeDetails(profile ?? null, resume?.personalInfo ?? {}));
      const notes = [
        profile ? 'Name, email and phone come from your profile.' : profile === null ? 'You don’t have a profile yet.' : 'Couldn’t load your profile.',
        resume ? `Links come from ${resume.source.fileName}.` : 'No resume chosen in Matchob yet.',
      ];
      setSourceNote(`${notes.join(' ')} Check them before filling.`);
    })();
    return () => { active = false; };
  }, []);

  const matches: FieldMatch[] = useMemo(() => {
    if (scanState.status !== 'ready') return [];
    try { return matchFields(details, scanState.scan.fields); } catch { return []; }
  }, [scanState, details]);

  const ready = matches.filter((m) => m.status === 'matched' && m.value);
  const needsInput = matches.filter((m) => m.status === 'missing' || m.status === 'review');
  const other = matches.filter((m) => m.status === 'unmatched' || m.status === 'skipped');
  const toFill = ready.filter((m) => selected.has(m.fieldId));

  async function scan() {
    setScanState({ status: 'scanning' });
    setOutcomes(null);
    setFillError('');
    try {
      const result = await scanActivePage();
      setScanState({ status: 'ready', scan: result });
      // Pre-select every field Matchob can fill; the user can untick any.
      setSelected(new Set(matchFields(details, result.fields).filter((m) => m.status === 'matched').map((m) => m.fieldId)));
    } catch (error) {
      setScanState({ status: 'error', message: error instanceof Error ? error.message : 'Scan failed.' });
    }
  }

  async function fill() {
    setFilling(true);
    setFillError('');
    try {
      setOutcomes(await fillActivePage(toFill.map((m) => ({ fieldId: m.fieldId, value: m.value as string }))));
    } catch (error) {
      setFillError(error instanceof Error ? error.message : 'Autofill failed.');
    } finally {
      setFilling(false);
    }
  }

  function toggle(fieldId: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(fieldId)) next.delete(fieldId); else next.add(fieldId);
      return next;
    });
  }

  const filledCount = outcomes?.filter((o) => o.status === 'filled').length ?? 0;
  const labelFor = (fieldId: string) => matches.find((m) => m.fieldId === fieldId)?.label ?? fieldId;

  return (
    <section className="screen autofill-screen" aria-labelledby="autofill-title">
      <div className="autofill-heading">
        <p className="autofill-eyebrow">Application assistant</p>
        <h2 id="autofill-title">Fill this application</h2>
        <p>Matchob fills contact fields on the page you’re viewing. You review everything and submit it yourself.</p>
      </div>

      <details className="af-card" open={!confirmed}>
        <summary>Your details {confirmed && <span className="af-ok">Confirmed</span>}</summary>
        <p className="af-note">{sourceNote}</p>
        <div className="af-details">
          {DETAIL_FIELDS.map(({ key, label, type }) => (
            <label key={key}>
              <span>{label}</span>
              <input
                type={type}
                value={details[key] ?? ''}
                onChange={(event) => { setDetails({ ...details, [key]: event.target.value }); setConfirmed(false); }}
              />
            </label>
          ))}
        </div>
        <label className="af-confirm">
          <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
          <span>These details are correct.</span>
        </label>
      </details>

      <div className="af-card">
        <Button onClick={() => void scan()} disabled={scanState.status === 'scanning'}>
          {scanState.status === 'scanning' ? 'Scanning…' : scanState.status === 'ready' ? 'Scan again' : 'Scan this page'}
        </Button>
        {scanState.status === 'error' && <p className="af-error" role="alert">{scanState.message}</p>}
        {scanState.status === 'ready' && (
          <p className="af-note" role="status">
            {scanState.scan.fields.length === 0
              ? 'No form fields found on this page.'
              : `Found ${scanState.scan.fields.length} fields on “${scanState.scan.title || scanState.scan.url}”.`}
            {scanState.scan.skippedCount > 0 && ` ${scanState.scan.skippedCount} hidden, disabled or sensitive fields (like EEO or salary) were left alone.`}
            {scanState.scan.hasFrames && ' This page has embedded frames; Matchob can’t see forms inside them.'}
          </p>
        )}
      </div>

      {scanState.status === 'ready' && scanState.scan.fields.length > 0 && (
        <>
          <div className="af-card">
            <h3>Ready to fill <span>{ready.length}</span></h3>
            {ready.length ? (
              <ul className="af-list">
                {ready.map((m) => (
                  <li key={m.fieldId}>
                    <label className="af-row">
                      <input type="checkbox" checked={selected.has(m.fieldId)} onChange={() => toggle(m.fieldId)} />
                      <span>{m.label}</span>
                      <strong>{m.value}</strong>
                    </label>
                  </li>
                ))}
              </ul>
            ) : <p className="af-note">Nothing Matchob can fill here yet. Check your details above.</p>}
            {!confirmed && ready.length > 0 && <p className="af-warn">Confirm your details above before filling.</p>}
            <Button onClick={() => void fill()} disabled={!confirmed || toFill.length === 0 || filling}>
              {filling ? 'Filling…' : `Fill ${toFill.length} ${toFill.length === 1 ? 'field' : 'fields'}`}
            </Button>
            {fillError && <p className="af-error" role="alert">{fillError}</p>}
            {outcomes && (
              <div className="af-outcome" role="status">
                <p><strong>{filledCount} filled.</strong> Review the page, fill in the rest, then submit it yourself.</p>
                <ul className="af-list">
                  {outcomes.map((o) => <li key={o.fieldId}><span>{labelFor(o.fieldId)}</span><strong>{OUTCOME_TEXT[o.status]}</strong></li>)}
                </ul>
              </div>
            )}
          </div>

          {needsInput.length > 0 && (
            <div className="af-card">
              <h3>Needs you <span>{needsInput.length}</span></h3>
              <ul className="af-list">
                {needsInput.map((m) => (
                  <li key={m.fieldId}>
                    <span>{m.label}</span>
                    <em>{m.status === 'missing' ? 'Add this to your details above' : 'Not sure what this asks; fill it yourself'}</em>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {other.length > 0 && (
            <details className="af-card">
              <summary>Not filled by Matchob <span>{other.length}</span></summary>
              <p className="af-note">Matchob only fills contact fields for now. Fill these yourself.</p>
              <ul className="af-list">
                {other.map((m) => <li key={m.fieldId}><span>{m.label}</span><em>{m.reason}</em></li>)}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
