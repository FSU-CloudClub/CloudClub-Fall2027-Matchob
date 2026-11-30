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
- Contact fields (name, email, phone, LinkedIn, GitHub) are the ones the Data team's
  autofill engine (`data/autofillEngine.ts`) can fill today.
- Address, education, experience and skills fields are included on purpose: the
  engine doesn't match them yet, so they show as "not matched" in the review.
- Edge cases: a field with no `id` (Preferred name), radio buttons, a file upload,
  salary, and EEO questions. Sensitive fields must be skipped
  (`data/formFieldDetector.ts`).

## Hosting

Any static host works (S3 + CloudFront, Amplify Hosting). Not deployed yet; that's
for the cloud lead to decide.
