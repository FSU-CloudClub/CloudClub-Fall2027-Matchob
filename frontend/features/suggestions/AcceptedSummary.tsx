import { useState } from 'react';
import { platform } from '@platform';
import { Button } from '../../components/Button';
import type { AcceptedEntry } from './reviewLogic';

// Accepted suggestions, ready to copy into the user's own resume. Matchob doesn't
// edit or export resumes; this is the hand-off.
// `sample`: the entries come from sample data, so say so next to the copy buttons.
export function AcceptedSummary({ entries, sample = false }: { entries: AcceptedEntry[]; sample?: boolean }) {
  const [status, setStatus] = useState('');

  async function copy(text: string, what: string) {
    try {
      await platform.copyText(text);
      setStatus(`Copied ${what}.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Copy failed.');
    }
  }

  return (
    <section className="rec-accepted" aria-labelledby="rec-accepted-title">
      <div className="rec-accepted__header">
        <h3 id="rec-accepted-title">Accepted suggestions <span>{entries.length}</span></h3>
        {entries.length > 1 && (
          <Button variant="secondary" onClick={() => void copy(entries.map((e) => `• ${e.text}`).join('\n'), 'all accepted suggestions')}>Copy all</Button>
        )}
      </div>
      {entries.length === 0 ? (
        <p className="rec-accepted__empty">Accept a suggestion and it will appear here, ready to copy into your resume.</p>
      ) : (
        <ul>
          {entries.map((entry) => (
            <li key={entry.key}>
              <span className="rec-accepted__req">{entry.requirement}{entry.edited ? ' · your edit' : ''}</span>
              <p>{entry.text}</p>
              <Button variant="secondary" onClick={() => void copy(entry.text, 'the suggestion')}>Copy</Button>
            </li>
          ))}
        </ul>
      )}
      {sample && entries.length > 0 && (
        <p className="rec-accepted__note"><strong>Sample data:</strong> these weren’t written for your resume. Don’t paste them into it.</p>
      )}
      <p className="rec-accepted__status" role="status">{status}</p>
      <p className="rec-accepted__note">Saved {platform.sessionStoreLifetime}. Matchob doesn’t change your resume file; paste these into it yourself.</p>
    </section>
  );
}
