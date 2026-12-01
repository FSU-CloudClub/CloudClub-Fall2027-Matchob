import { useEffect, useState } from 'react';
import { platform } from '@platform';
import { Button } from '../components/Button';
import { resumeApi } from '../services/resumeApi';
import { getResumeFile } from '../services/resumeFiles';
import { parseResumeFile } from '../services/resumeParsing';
import type { Resume } from '../types';
import { useFlow } from '../utils/flowState';
import './ResumeContextScreen.css';

type ListState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; resumes: Resume[] };

const CONTACT_LABELS = { email: 'Email', linkedinUrl: 'LinkedIn', githubUrl: 'GitHub', fullName: 'Name', phoneNumber: 'Phone' } as const;

export function ResumeContextScreen() {
  const { resume, resumeLoaded, setResume } = useFlow();
  const [list, setList] = useState<ListState>({ status: 'loading' });
  const [selectedId, setSelectedId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  // Upload and session restore can already have chosen a resume before this screen opens.
  useEffect(() => {
    setSelectedId(resume?.source.resumeId ?? '');
  }, [resume?.source.resumeId]);

  useEffect(() => {
    let active = true;
    resumeApi.getResumes()
      .then((resumes) => { if (active) setList({ status: 'ready', resumes }); })
      .catch((error: unknown) => { if (active) setList({ status: 'error', message: error instanceof Error ? error.message : 'Could not load resumes.' }); });
    return () => { active = false; };
  }, []);

  async function useResume(id: string) {
    const chosen = list.status === 'ready' ? list.resumes.find((r) => r.id === id) : undefined;
    if (!chosen) return;
    setBusy(true);
    setMessage('');
    try {
      const contentType = chosen.contentType ?? 'application/pdf';
      const file = await getResumeFile(chosen.id);
      const parsed = await parseResumeFile(file, { fileName: chosen.name, contentType, resumeId: chosen.id });
      if (parsed.ok) setResume(parsed.resume);
      else setMessage(parsed.message);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not load this resume.');
    } finally {
      setBusy(false);
    }
  }

  const contact = resume ? Object.entries(resume.personalInfo).filter(([, value]) => value) : [];

  return (
    <section className="screen resume-context" aria-labelledby="resume-context-title" aria-busy={busy}>
      <p className="eyebrow">Resume context</p>
      <h2 id="resume-context-title">What Matchob will use</h2>
      <p>Matchob reads this resume’s text for suggestions{platform.capabilities.autofill ? ' and autofill' : ''}. It’s kept {platform.sessionStoreLifetime}.</p>

      <div className="resume-context-picker">
        <label htmlFor="resume-context-select">Resume</label>
        {list.status === 'loading' && <span className="resume-context-muted">Loading your resumes…</span>}
        {list.status === 'error' && <span className="resume-context-error" role="alert">{list.message}</span>}
        {list.status === 'ready' && (list.resumes.length === 0 ? (
          <span className="resume-context-muted">No resumes yet. Upload one in the Vault.</span>
        ) : (
          <div className="resume-context-row">
            <select id="resume-context-select" value={selectedId} onChange={(event) => setSelectedId(event.target.value)} disabled={busy}>
              <option value="">Choose a resume…</option>
              {list.resumes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <Button variant="secondary" disabled={!selectedId || busy} onClick={() => void useResume(selectedId)}>
              {busy ? 'Reading…' : 'Use'}
            </Button>
          </div>
        ))}
      </div>
      {message && <p className="resume-context-error" role="alert">{message}</p>}

      {!resumeLoaded ? null : !resume ? (
        <div className="resume-context-empty"><p>No resume chosen yet. Upload a PDF in the Vault or choose one above.</p></div>
      ) : (
        <div className="resume-context-details">
          <div className="resume-context-current">
            <strong>{resume.source.fileName}</strong>
            <span>{resume.source.pageCount} {resume.source.pageCount === 1 ? 'page' : 'pages'} · read {new Date(resume.source.parsedAt).toLocaleString()}</span>
            <Button variant="secondary" onClick={() => setResume(null)}>Stop using</Button>
          </div>

          <h3>Contact details</h3>
          {contact.length ? (
            <dl className="resume-context-contact">
              {contact.map(([key, value]) => (
                <div key={key}><dt>{CONTACT_LABELS[key as keyof typeof CONTACT_LABELS] ?? key}</dt><dd>{value}</dd></div>
              ))}
            </dl>
          ) : <p className="resume-context-muted">No email or profile links found.</p>}
          <p className="resume-context-note">Name and phone aren’t read from the resume; you’ll confirm them before autofill.</p>

          <h3>Skills</h3>
          {resume.skills.length ? (
            <ul className="resume-context-skills">{resume.skills.map((skill) => <li key={skill}>{skill}</li>)}</ul>
          ) : <p className="resume-context-muted">No Skills section found.</p>}

          <h3>Sections</h3>
          <ul className="resume-context-sections">
            {resume.sections.map((section, index) => (
              <li key={`${section.heading}-${index}`}>
                <details>
                  <summary>{section.heading} <span>{section.lines.length} lines</span></summary>
                  <ul>{section.lines.map((line, i) => <li key={i}>{line}</li>)}</ul>
                </details>
              </li>
            ))}
          </ul>
          <p className="resume-context-note">Sections are detected from headings. Education, experience and project details will come from the Data team’s parser.</p>
        </div>
      )}
    </section>
  );
}
