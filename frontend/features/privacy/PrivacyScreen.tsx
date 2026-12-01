import { useEffect, useRef, useState } from 'react';
import { platform } from '@platform';
import { Button } from '../../components/Button';
import { backendMode } from '../../services/config';
import { deleteProfile } from '../../services/profileApi';
import { clearFlowData } from '../../utils/flowState';
import { acceptPrivacy, clearPrivacyAcceptance } from '../../utils/privacy';
import '../resumes/ResumeVault.css'; // Reuses the resume delete dialog styles.
import './PrivacyScreen.css';
import { expandedAutofill } from '../autofill/expandedConfig';

// DRAFT notice text: written to match what the code does today. The team should
// review it before any real users (see FRONTEND_GUIDE.md §13).
function PrivacyNotice() {
  return (
    <div className="privacy-notice">
      {backendMode === 'mock' && (
        <p className="privacy-demo">Demo mode: no server is used. Your profile and resumes are stored only in this browser.</p>
      )}
      <h3>What Matchob stores</h3>
      <ul>
        <li><strong>On Matchob’s servers:</strong> your profile (name, email, phone, year, major, websites) and the resume files you upload, with their names and tags.</li>
        <li><strong>On this device:</strong> your job description and notes drafts. The text of the resume you chose and your accepted or rejected suggestions are kept {platform.sessionStoreLifetime}.</li>
      </ul>
      <h3>When you ask for suggestions</h3>
      <ul>
        <li>Your resume text, the job description and your notes are sent to Matchob’s server and processed by an AI model (Amazon Bedrock). The suggestions service doesn’t save them.</li>
        <li>In sample mode nothing is sent; you see test data.</li>
        <li>Every suggestion is labeled. Matchob won’t let you accept experience your resume doesn’t support.</li>
      </ul>
      <h3>Autofill</h3>
      <ul>
        <li>Autofill (browser extension only) runs only when you click it, only on the page you’re on, and you review every field before submitting.</li>
        {expandedAutofill && <li>Your reviewed application details, including any address and eligibility answers you enter, stay on this device {platform.sessionStoreLifetime}. They are not sent to the AI suggestions service or saved in your cloud profile. Attachments and final submission stay under your control.</li>}
      </ul>
      <h3>Your choices</h3>
      <ul>
        <li>You can delete your data at any time from Privacy &amp; your data.</li>
        <li>Matchob is a student project by FSU Cloud Club. Suggestions can be wrong; you’re responsible for what you submit to employers.</li>
      </ul>
    </div>
  );
}

type DeleteState = { status: 'idle' | 'confirm' | 'deleting' } | { status: 'error'; message: string };

type PrivacyScreenProps =
  | { mode: 'consent'; onAccept: () => void; justDeleted?: boolean }
  | { mode: 'manage'; onClose: () => void };

export function PrivacyScreen(props: PrivacyScreenProps) {
  const [del, setDel] = useState<DeleteState>({ status: 'idle' });
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const dialogOpen = del.status !== 'idle';
  const busy = del.status === 'deleting';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (dialogOpen && !dialog.open) { dialog.showModal(); cancelRef.current?.focus(); }
    else if (!dialogOpen && dialog.open) dialog.close();
  }, [dialogOpen]);

  async function confirmDelete() {
    setDel({ status: 'deleting' });
    try {
      await deleteProfile();
      await clearFlowData();
      clearPrivacyAcceptance();
      // Reload so no in-memory state survives; the notice shows a confirmation.
      const url = new URL(window.location.href);
      url.searchParams.set('deleted', '1');
      window.location.replace(url.href);
    } catch (error) {
      setDel({ status: 'error', message: error instanceof Error ? error.message : 'Could not delete your data.' });
    }
  }

  return (
    <section className="screen privacy-screen" aria-labelledby="privacy-title">
      <p className="eyebrow">Privacy</p>
      <h2 id="privacy-title">{props.mode === 'consent' ? 'Before you start' : 'Privacy & your data'}</h2>
      {props.mode === 'consent' && props.justDeleted && (
        <p className="privacy-deleted" role="status">Your data was deleted from Matchob’s servers and this device.</p>
      )}
      <PrivacyNotice />

      {props.mode === 'consent' ? (
        <Button onClick={() => { acceptPrivacy(); props.onAccept(); }}>I understand and agree</Button>
      ) : (
        <div className="privacy-actions">
          <Button variant="secondary" onClick={props.onClose}>Back</Button>
          <Button variant="secondary" onClick={() => setDel({ status: 'confirm' })}>Delete my data</Button>
        </div>
      )}

      <dialog
        ref={dialogRef}
        className="resume-delete-dialog"
        aria-labelledby="privacy-delete-title"
        aria-describedby="privacy-delete-desc"
        onCancel={(event) => { event.preventDefault(); if (!busy) setDel({ status: 'idle' }); }}
      >
        <h2 id="privacy-delete-title">Delete all your data?</h2>
        <p id="privacy-delete-desc">
          This deletes your Matchob profile and <strong>every resume in your Vault</strong> from Matchob’s servers,
          and clears your drafts on this device. This can’t be undone.
        </p>
        {del.status === 'error' && <p role="alert" className="resume-delete-error">{del.message} Nothing on this device was cleared.</p>}
        <div className="resume-delete-actions">
          <button ref={cancelRef} type="button" onClick={() => setDel({ status: 'idle' })} disabled={busy}>Cancel</button>
          <button type="button" className="resume-delete-confirm" onClick={() => void confirmDelete()} disabled={busy} aria-busy={busy}>
            {busy ? 'Deleting…' : del.status === 'error' ? 'Try again' : 'Delete everything'}
          </button>
        </div>
      </dialog>
    </section>
  );
}
