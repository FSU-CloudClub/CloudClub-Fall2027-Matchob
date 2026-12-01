import { Button } from '../components/Button';
import { StatusDonut } from './StatusDonut';
import { useLocalStats } from './useLocalStats';

// Web landing (step 0 of the flow, web only). Copy says what Matchob actually does,
// with no absolute promises: live suggestions can be unlabeled, and suggestions can be wrong.
// Every number comes from useLocalStats(); "—" means it isn't available.

type WebLandingProps = { onStart: () => void; onJobAnalysis: () => void };

function StatCard({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="web-stat">
      <p className="web-stat__label">{label}</p>
      <p className="web-stat__value">{value}</p>
      <p className="web-stat__note">{note}</p>
    </div>
  );
}

export function WebLanding({ onStart, onJobAnalysis }: WebLandingProps) {
  const { resumes, review, jobTitle } = useLocalStats();

  const resumeValue = resumes.status === 'ready' ? String(resumes.count) : '—';
  const resumeNote = resumes.status === 'loading' ? 'Checking your vault…'
    : resumes.status === 'unavailable' ? 'Couldn’t read your vault right now.'
      : resumes.count === 0 ? 'None yet. Upload a PDF to start.' : resumes.count === 1 ? 'Resume ready to use.' : 'Resumes ready to use.';

  const breakdown = review.status === 'ready' ? review.breakdown : null;
  const acceptedValue = breakdown && breakdown.total ? `${breakdown.accepted + breakdown.edited} of ${breakdown.total}` : '—';
  const acceptedNote = review.status === 'loading' ? 'Reading your review…'
    : !breakdown ? 'No review yet for your current resume and job.'
      : review.status === 'ready' && review.origin !== 'live' ? 'From sample data, not a live review.' : 'In your current review.';

  return (
    <div className="web-landing">
      <section className="web-hero" aria-labelledby="web-hero-title">
        <div className="web-hero__copy">
          <p className="web-hero__eyebrow">Resume help for real applications</p>
          <h1 id="web-hero-title">Tailor your resume, <em className="serif-accent">honestly</em>.</h1>
          <p className="web-hero__lead">
            Matchob compares your resume with a job posting and suggests changes that fit the role.
            It labels what it could check against your resume, asks you to confirm anything it couldn’t,
            and won’t let you accept an unsupported claim as written.
          </p>
          <div className="web-hero__actions">
            <Button onClick={onStart}>Get started</Button>
            <Button
              variant="secondary"
              onClick={() => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            >See how it works</Button>
          </div>
          <p className="web-hero__fineprint">Suggestions can be wrong. You decide what goes on your resume.</p>
        </div>

        <div className="web-hero__panel">
          <section className="web-float web-float--donut" aria-labelledby="web-status-title">
            <div className="web-float__head">
              <h2 id="web-status-title">Suggestion status</h2>
              {review.status === 'ready' && review.origin !== 'live' && <span className="web-tag">Sample data</span>}
            </div>
            <StatusDonut breakdown={breakdown} />
            {!breakdown && review.status !== 'loading' && (
              <button type="button" className="privacy-link web-float__link" onClick={onJobAnalysis}>Start a job analysis</button>
            )}
          </section>
          <div className="web-stats">
            <StatCard label="Resumes in your vault" value={resumeValue} note={resumeNote} />
            <StatCard label="Current job" value={jobTitle || '—'} note={jobTitle ? 'From your job description.' : 'Add one in Job analysis.'} />
            <StatCard label="Suggestions accepted" value={acceptedValue} note={acceptedNote} />
          </div>
        </div>
      </section>

      <section className="web-how" id="how-it-works" aria-labelledby="web-how-title">
        <p className="eyebrow">How it works</p>
        <h2 id="web-how-title">Three steps, and <em className="serif-accent">you</em> stay in charge</h2>
        <ol className="web-how__steps">
          <li>
            <span className="web-how__num" aria-hidden="true">1</span>
            <h3>Add your resume</h3>
            <p>Upload a PDF to your vault. Matchob reads its text in your browser to find your contact details, skills and sections.</p>
          </li>
          <li>
            <span className="web-how__num" aria-hidden="true">2</span>
            <h3>Paste the job</h3>
            <p>Add the job title and posting, plus anything you want to highlight. Matchob suggests changes aimed at what the job asks for.</p>
          </li>
          <li>
            <span className="web-how__num" aria-hidden="true">3</span>
            <h3>Review each suggestion</h3>
            <p>
              Every suggestion shows why it was made. Ones Matchob couldn’t check, or that go beyond your resume,
              need your confirmation, and unsupported claims can’t be accepted as written. Nothing is kept until you
              accept it, and Matchob doesn’t edit your resume file.
            </p>
          </li>
        </ol>
        <Button onClick={onStart}>Get started</Button>
      </section>
    </div>
  );
}
