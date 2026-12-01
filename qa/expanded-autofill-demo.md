# Reviewed autofill demo

This combines the existing Cognito sign-in flow and shared frontend theme with a
reviewed application draft. Expanded autofill is **off by default** and is limited
to the included fictional Tallow & Pine application served on localhost. Other
application websites use different field layouts and controls; support for them is
future work, not a compatibility claim for this demo.

## Start the demo

Install the existing dependencies in `frontend/` with `npm ci`. From the repository
root run:

```sh
node qa/build-expanded-autofill.mjs
node qa/serve-test-pages.mjs
```

The first command creates a mock website and mock extension. The second serves:

- Matchob web review: http://127.0.0.1:5176/
- Fictional application: http://127.0.0.1:5176/job/

For the live sign-in/suggestions extension, first configure the team's existing
public API/Cognito settings in the ignored `frontend/.env.local`, using
`frontend/.env.example` as the reference. Then run:

```sh
node qa/build-expanded-autofill.mjs --live
```

No password, AWS credentials or sign-in token belongs in the configuration or Git.
This helper builds files locally; it does not deploy AWS resources.

In Chrome's Extensions page, enable Developer mode and load one of:

- `qa/overnight-artifacts/mock-extension` for offline sample data.
- `qa/overnight-artifacts/live-extension` for the configured live services.

After rebuilding, reload that extension. Keep the sample-page server running.
The Windows launcher `qa/Start expanded autofill demo.cmd` starts the server too.

## Present the main path

1. Sign in directly in the browser for live mode. Never share the password in chat.
2. Choose/upload the fictional `ai/fixtures/resumes/alex.pdf` in Resume Vault.
3. Check the selected resume in Resume context. Use `qa/demo-job-posting.txt` for
   the job description; leave supporting context blank for the standard walkthrough.
4. Review suggestions. Supported can be accepted; Needs Confirmation requires an
   explicit truth check; Unsupported must be edited or rejected. Copy an accepted
   suggestion to demonstrate that the PDF itself is not silently changed.
5. In Auto-fill review, choose Alex's Junior Web Developer job at Oakline Print
   Shop. Check school, degree, major and May 2028 graduation against the source.
   January 2026 is its start month; its current-job end date stays blank.
6. Enter missing **fictional** details for the sample form: 123 Example Lane,
   North Harbor, Florida, ZIP 32301, and portfolio https://example.com. Use Yes/No
   eligibility answers only as fictional demo inputs. Unknown facts stay blank.
7. Confirm the reviewed details, scan the sample application and separately confirm
   eligibility for this scan. Inspect Ready to fill, then fill the selected fields.
   Counts depend on which facts were supplied and which page fields already have values.
8. Inspect the sample page. Attach a PDF manually if demonstrating attachments.
   Matchob leaves salary, EEO, final consent and submission to the user.

Suggested presentation wording:

> This demo fills the included sample application after the applicant reviews their
> details. Support for real application sites is future work: each platform's field
> labels, custom controls and page behavior need separate integration and testing.

## Safety checks

- Change an existing page answer to KeepMe. Filling again must preserve it.
- Edit a reviewed detail. Review confirmation must clear, even if the old text is restored.
- Rescan. Eligibility confirmation must clear.
- Refresh or switch tabs after scanning. The old result must clear and a fresh scan
  must be required; an old document cannot be filled.
- Sign out and back in. Temporary application facts and the parsed resume must clear;
  profile contacts may reload. Choose a resume opens the saved resume picker again.
- Check the original text for the selected education and job. Do not combine records,
  invent a month for a year-only date, change Helped to Led, or supply an end date for
  a current job.
- External pages must receive the sample-application-only message. Expanded autofill
  requires both a loopback page and the marker in `demo-site/index.html`.

## Automated checks

```sh
cd frontend
npm test
npm run check
cd ../data
npm test
cd ..
python -m unittest discover ai/tests
cd backend/SAMproject
python -m pytest -q
```

Python dependencies are declared in `ai/requirements.txt` and
`backend/SAMproject/tests/requirements.txt`. Use an isolated environment.
After building the mock artifacts, `node qa/run-browser-checks.mjs` exercises the
real web interface, five fictional PDFs, native form filling and the panel through
a local QA adapter. Chrome is required; `MATCHOB_TEST_BROWSER` can override its path.
The panel harness is test-only and is not imported by the shipping frontend.
`node qa/run-extension-checks.mjs` additionally loads a disposable QA extension
copy and exercises the real Chrome scan/fill services, document replacement and
demo-only restrictions. Its generated harness never enters the shipping build.

## Validation status and remaining rehearsal

Combined-branch verification on December 1, 2026:

| Check | Result |
| --- | --- |
| Frontend | 165 tests passed; TypeScript passed |
| Data | 114 tests passed |
| AI | 192 tests passed |
| Backend | 314 tests and 34 subtests passed |
| Browser walkthrough | 24 checks passed |
| Actual Chrome extension APIs | 5 checks passed |
| Builds | Default contact-only web/mock extension and expanded web/mock/live extension passed |

The actual extension API test filled 20 supplied fields on the sample form,
preserved existing answers on repeat, rejected an old document after refresh,
rejected unmarked localhost forms and external origins, and verified that the
mock manifest has no broad optional-host or tabs permission.

User-confirmed installed live-extension checks include sign-in, saved resume
selection, education/job review, expanded sample-form fill, no overwrite, edit
invalidation, refresh invalidation/recovery and sign-out/resume recovery. The
fixture parser is deterministic and makes no extra model call for autofill.

Before presenting, reload the final demo build and do one end-to-end rehearsal on
the sample page. Confirm PDF preview/download and accepted-decision restoration.
If demonstrating fallback/retry or new-account signup, verify those exact paths;
existing-account sign-in does not establish signup or password recovery.

Additional live model checks for Jordan, Sam, Casey and Morgan remain separate
from the five-PDF local parsing checks. Do not describe those live model cases as
passed without comparing their actual suggestions to each resume.

The stricter suggestion checker requires confirmation for changed wording, even
when tools and numbers match. Previously observed live labels have been more
permissive. Merging code does not establish which Lambda/Bedrock configuration is
deployed. Cloud release verification remains a separate owner-coordinated task.

## Publication boundaries

Source code, portable QA scripts and fictional fixtures belong in Git. The ignored
runtime folder, browser profiles, generated builds, screenshots, reports, personal
handoffs, environment files, credentials and local testing state do not. Keep the
existing contact-only build available as a fallback. This change adds no custom
authentication routing, model call or automatic application submission.
