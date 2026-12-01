import { useId, useState } from 'react';
import { Button } from '../../components/Button';
import { HighlightedExcerpt } from './HighlightedExcerpt';
import { KindIcon } from './KindIcon';
import {
  KIND_LABELS,
  PENDING,
  acceptBlockedReason,
  acceptedText,
  effectiveEdit,
  evidenceMatches,
  needsConfirmation,
  type Decision,
  type ReviewItem,
} from './reviewLogic';

type RecommendationCardProps = {
  item: ReviewItem;
  /** Source texts for highlighting. Only labeled samples have them. */
  texts?: { resume: string; job: string };
  decision: Decision;
  onChange: (decision: Decision) => void;
};

export function RecommendationCard({ item, texts, decision, onChange }: RecommendationCardProps) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const { requirement, kind } = item;
  const blocked = acceptBlockedReason(item, decision);
  const showConfirm = needsConfirmation(item, decision);
  const span = requirement?.source_span;
  const spanValid = Boolean(texts && span && texts.job.slice(span.start, span.end) === span.text);
  const canHighlight = (e: ReviewItem['evidence'][number]) => Boolean(texts) && e.source === 'resume' && evidenceMatches(texts!.resume, e);

  function update(patch: Partial<Decision>) {
    onChange({ ...decision, ...patch });
  }

  function startEditing() {
    setEditing(true);
    // Any edit must be re-confirmed, so clear an earlier confirmation.
    update({ editedText: decision.editedText ?? item.suggestion, confirmed: false });
  }

  return (
    <li className={`rec-card rec-card--${kind}`} aria-labelledby={`${id}-title`}>
      <div className="rec-card__header">
        <span className={`rec-badge rec-badge--${kind}`}><KindIcon kind={kind} />{KIND_LABELS[kind]}</span>
        {requirement && <span className="rec-priority">{requirement.priority === 'must' ? 'Must have' : 'Nice to have'}</span>}
      </div>
      <h3 id={`${id}-title`} className="rec-card__title">{item.title}</h3>

      {spanValid && texts && span && (
        <details className="rec-source">
          <summary>Where the posting asks for this</summary>
          <HighlightedExcerpt source={texts.job} start={span.start} end={span.end} />
        </details>
      )}

      {decision.state !== 'pending' ? (
        <div className="rec-decided" role="status">
          {decision.state === 'accepted' ? (
            <p><strong>Accepted{effectiveEdit(item, decision) ? ' (your edit)' : ''}:</strong> {acceptedText(item, decision)}</p>
          ) : (
            <p><strong>{kind === 'missing' ? 'Dismissed.' : 'Rejected.'}</strong> {item.originalBullet ? 'Your original bullet stays as it is.' : ''}</p>
          )}
          <Button variant="secondary" onClick={() => onChange({ ...decision, state: 'pending' })}>Undo</Button>
        </div>
      ) : (
        <>
          {kind === 'missing' ? (
            <>
              <p className="rec-reason">{item.reason || 'Your resume doesn’t mention this requirement.'}</p>
              <p className="rec-hint">Have this experience? Add a note or link on the Supporting context step and run the analysis again.</p>
            </>
          ) : (
            <>
              {item.originalBullet && (
                <div className="rec-field">
                  <span className="rec-field__label">Your resume</span>
                  <p>{item.originalBullet}</p>
                </div>
              )}
              <div className="rec-field">
                <label className="rec-field__label" htmlFor={`${id}-edit`}>{editing ? 'Your edit' : 'Suggested'}</label>
                {editing ? (
                  <textarea
                    id={`${id}-edit`}
                    className="rec-edit"
                    rows={4}
                    value={decision.editedText ?? ''}
                    onChange={(event) => update({ editedText: event.target.value, confirmed: false })}
                  />
                ) : (
                  <p className="rec-suggestion">{decision.editedText ?? (item.suggestion || 'No suggested text was returned.')}</p>
                )}
              </div>
              <p className="rec-reason"><span className="rec-field__label">Why</span>{item.reason || 'No reason was given.'}</p>

              {kind === 'unlabeled' && (
                <p className="rec-hint">Matchob can’t check this against your resume. Accept it only if it’s true.</p>
              )}

              {item.guardrailChecked && kind === 'supported' && (
                <p className="rec-hint">Matchob checked this against your resume: every number, tool and title in it is there.</p>
              )}
              {item.guardrailChecked && kind !== 'supported' && (
                <div className="rec-field rec-checks">
                  <span className="rec-field__label">What the guardrail found</span>
                  {item.guardrailReasons.length > 0 ? (
                    <ul>{item.guardrailReasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>
                  ) : (
                    <p>Matchob couldn’t match all of this to your resume.</p>
                  )}
                </div>
              )}

              {kind === 'supported' && item.evidence.filter((e) => e.source === 'resume').map((e, index) => (
                <div className="rec-field" key={index}>
                  <span className="rec-field__label">Evidence in your resume</span>
                  {canHighlight(e)
                    ? <HighlightedExcerpt source={texts!.resume} start={e.start} end={e.end} />
                    : <p className="excerpt">{e.text}</p>}
                </div>
              ))}
              {kind !== 'supported' && item.evidence.map((e, index) => (
                <div className="rec-field" key={index}>
                  <span className="rec-field__label">{e.source === 'resume' ? 'Closest line in your resume' : 'From your note'}</span>
                  {canHighlight(e)
                    ? <HighlightedExcerpt source={texts!.resume} start={e.start} end={e.end} />
                    : <p className="excerpt">{e.text}</p>}
                </div>
              ))}
              {!item.evidenceVerified && (
                <p className="rec-warning">We couldn’t find this evidence in your resume, so please check it yourself.</p>
              )}

              {showConfirm && (
                <label className="rec-confirm">
                  <input type="checkbox" checked={decision.confirmed} onChange={(event) => update({ confirmed: event.target.checked })} />
                  <span>{effectiveEdit(item, decision) ? 'My edited text is accurate.' : 'This is accurate. I really did this.'}</span>
                </label>
              )}
            </>
          )}

          {blocked && <p id={`${id}-blocked`} className="rec-blocked">{blocked}</p>}

          <div className="rec-actions">
            {kind === 'missing' ? (
              <Button variant="secondary" onClick={() => onChange({ ...PENDING, state: 'rejected' })}>Dismiss</Button>
            ) : (
              <>
                <Button
                  disabled={blocked !== null}
                  aria-describedby={blocked ? `${id}-blocked` : undefined}
                  onClick={() => { setEditing(false); update({ state: 'accepted' }); }}
                >Accept</Button>
                {editing ? (
                  <Button variant="secondary" onClick={() => setEditing(false)}>Done editing</Button>
                ) : (
                  <Button variant="secondary" onClick={startEditing}>Edit</Button>
                )}
                <Button variant="secondary" onClick={() => { setEditing(false); onChange({ ...PENDING, state: 'rejected' }); }}>Reject</Button>
              </>
            )}
          </div>
        </>
      )}
    </li>
  );
}
