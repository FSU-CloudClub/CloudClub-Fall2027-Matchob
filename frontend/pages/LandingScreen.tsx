// Extension landing (popup and side panel). The web app shows WebLanding instead.
// Copy says what Matchob does, without absolute promises.
export function LandingScreen() {
  return (
    <section className="screen landing" aria-labelledby="landing-title">
      <p className="eyebrow">Welcome</p>
      <h1 id="landing-title">Tailor your resume, <em className="serif-accent">honestly</em>.</h1>
      <p>Matchob suggests changes for a job posting, labels what it could check against your resume, and asks you to confirm the rest.</p>
      <ul className="landing-points">
        <li>Upload your resume and paste the job.</li>
        <li>Review each suggestion: accept, edit or reject.</li>
        <li>Autofill the application from the side panel.</li>
      </ul>
    </section>
  );
}
