import { useId, useState } from 'react';
import { Button } from '../../components/Button';
import type { Analysis } from '../../types/analysis';
import { HighlightedExcerpt } from './HighlightedExcerpt';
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
  analysis: Analysis;
  decision: Decision;
  onChange: (decision: Decision) => void;
};

export function RecommendationCard({ item, analysis, decision, onChange }: RecommendationCardProps) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const { requirement, recommendation: rec, kind } = item;
  const blocked = acceptBlockedReason(item, decision);
  const showConfirm = needsConfirmation(item, decision);
  const span = requirement?.source_span;
  const spanValid = span && analysis.job_text.slice(span.start, span.end) === span.text;

  function update(patch: Partial<Decision>) {
    onChange({ ...decision, ...patch });
  }

  function startEditing() {
    setEditing(true);
    // Any edit must be re-confirmed, so clear an earlier confirmation.
    update({ editedText: decision.editedText ?? rec?.suggestion ?? '', confirmed: false });
  }

  return (
    <li className={`rec-card rec-card--${kind}`} aria-labelledby={`${id}-title`}>
      <div className="rec-card__header">
        <span className={`rec-badge rec-badge--${kind}`}>{KIND_LABELS[kind]}</span>
        {requirement && <span className="rec-priority">{requirement.priority === 'must' ? 'Must have' : 'Nice to have'}</span>}
      </div>
      <h3 id={`${id}-title`} className="rec-card__title">{requirement?.text ?? 'Suggestion'}</h3>

      {spanValid && (
        <details className="rec-source">
          <summary>Where the posting asks for this</summary>
          <HighlightedExcerpt source={analysis.job_text} start={span.start} end={span.end} />
        </details>
      )}

      {decision.state !== 'pending' ? (
        <div className="rec-decided" role="status">
          {decision.state === 'accepted' ? (
            <p><strong>Accepted{effectiveEdit(item, decision) ? ' (your edit)' : ''}:</strong> {acceptedText(item, decision)}</p>
          ) : (
            <p><strong>{kind === 'missing' ? 'Dismissed.' : 'Rejected.'}</strong> {rec?.original_bullet ? 'Your original bullet stays as it is.' : ''}</p>
          )}
          <Button variant="secondary" onClick={() => onChange({ ...decision, state: 'pending' })}>Undo</Button>
        </div>
      ) : (
        <>
          {kind === 'missing' ? (
            <>
              <p className="rec-reason">{rec?.reason || 'Your resume doesn’t mention this requirement.'}</p>
              <p className="rec-hint">Have this experience? Add a note or link on the Supporting context step and run the analysis again.</p>
            </>
          ) : rec && (
            <>
              {rec.original_bullet && (
                <div className="rec-field">
                  <span className="rec-field__label">Your resume</span>
                  <p>{rec.original_bullet}</p>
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
                  <p className="rec-suggestion">{decision.editedText ?? rec.suggestion}</p>
                )}
              </div>
              <p className="rec-reason"><span className="rec-field__label">Why</span>{rec.reason}</p>

              {kind === 'supported' && (rec.evidence ?? []).filter((e) => e.source === 'resume').map((e, index) => (
                <div className="rec-field" key={index}>
                  <span className="rec-field__label">Evidence in your resume</span>
                  <HighlightedExcerpt source={analysis.resume_text} start={e.start} end={e.end} />
                </div>
              ))}
              {kind !== 'supported' && (rec.evidence ?? []).map((e, index) => (
                <div className="rec-field" key={index}>
                  <span className="rec-field__label">{e.source === 'resume' ? 'Closest line in your resume' : 'From your note'}</span>
                  {e.source === 'resume' && evidenceMatches(analysis.resume_text, e)
                    ? <HighlightedExcerpt source={analysis.resume_text} start={e.start} end={e.end} />
                    : <p className="excerpt">{e.text}</p>}
                </div>
              ))}
              {!item.evidenceVerified && (
                <p className="rec-warning">We couldn’t find this evidence in your resume, so please check it yourself.</p>
              )}

              {showConfirm && (
                <label className="rec-confirm">
                  <input type="checkbox" checked={decision.confirmed} onChange={(event) => update({ confirmed: event.target.checked })} />
                  <span>{decision.editedText ? 'My edited text is accurate.' : 'This is accurate. I really did this.'}</span>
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
