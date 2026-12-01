# Demo job application site

A fictional job posting and application form ("Tallow & Pine Software") for demoing
Matchob's autofill. Static HTML, CSS and JS: no build step, no dependencies, and the
form never sends anything.

## Run it locally

From the repo root:

```sh
python -m http.server 5174 --directory demo-site
```

Open http://localhost:5174/ in Chrome. Autofill needs an `http(s)` page; it can't
run on a `file://` page unless you allow file access for the extension.

## What's on the page

- The posting uses the same requirements as `ai/fixtures/mock_responses/full_analysis.json`,
  so the suggestions demo and the autofill demo tell one story. Copy the posting
  text into Matchob's Job description step.
- The default build fills contact fields. The opt-in reviewed-autofill demo also
  supports supplied address, education, one selected job, skills and links, plus
  separately confirmed eligibility answers. See [the demo runbook](../qa/expanded-autofill-demo.md).
- Missing facts stay blank. Existing page answers are preserved. Documents are
  attached manually; salary, EEO, final consent and submission remain manual.
- Expanded autofill is limited to this sample page on localhost, identified by its
  demo marker. Compatibility with real application websites is future work.
- Edge cases: a field with no `id` (Preferred name), radio buttons, a file upload,
  salary, and EEO questions. Sensitive fields must be skipped
  (`data/formFieldDetector.ts`).

## Hosting

Any static host works (S3 + CloudFront, Amplify Hosting). Not deployed yet; that's
for the cloud lead to decide.
