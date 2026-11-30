# Matchob frontend developer guide

This guide describes the frontend **as it exists in this repository** (branch `frontend-completion`, based on `main` at `ca2b882`). Matchob helps people tailor a resume to a job posting without adding experience they don't have, and autofill job applications. The Chrome extension lives in [`frontend/`](frontend/); a fictional job application page for demos lives in [`demo-site/`](demo-site/).

**How to read the labels:** **Verified** means it was run and checked (how is stated). **Assumption** or **UNVERIFIED** means it wasn't, and says who can confirm.

Contents: [1. Status](#1-status) · [2. Get started](#2-get-started) · [3. Layout](#3-find-your-way-around) · [4. How it fits together](#4-how-the-pieces-interact) · [5. Services](#5-services) · [6. Backend integration checklist](#6-backend-integration-checklist) · [7. Demo readiness](#7-demo-readiness) · [8. Team integration notes](#8-integration-notes-for-other-teams) · [9. Making changes](#9-make-a-frontend-change) · [10. Commands](#10-commands) · [11. GitHub workflow](#11-github-workflow) · [12. Troubleshooting](#12-troubleshooting) · [13. Decisions still needed](#13-decisions-still-needed)

## 1. Status

### Already done on `main` (not changed except where noted)
- **Resume Vault:** upload (PDF and DOCX, 5 MB, `.doc` rejected), list, rename/tags, delete, download, and PDF preview of the uploaded file. Works against the **local backend only**.

### Built on this branch

| Feature | Status | Verified how |
| --- | --- | --- |
| AI types + suggestions client (`types/analysis.ts`, `services/suggestionsApi.ts`) | Done. Mock by default (serves `ai/fixtures/mock_responses`); `WXT_SUGGESTIONS_MODE=api` calls `POST /suggestions` | 14 rule checks against every fixture; malformed responses rejected |
| Recommendation review | Done against fixtures: Supported / Needs Confirmation / Unsupported / Missing labels, highlighted evidence from start/end offsets, accept/edit/reject, "accurate" checkbox, Unsupported can't be accepted as written, loading/empty/error states | 23 browser checks (headless Chrome + inside the real extension in Edge) |
| Job description + supporting context inputs | **Minimal stubs** (owner: Nalo). Feed the suggestions request; drafts survive the popup closing | Browser checks: draft persists across reopen |
| Parser hookup on upload | Done. Runs `data/pdfParser.ts` in the browser alongside the upload; clear messages for scanned, password-protected, damaged and DOCX files; parsing never fails an upload | 16 browser checks using `data/fixtures/*.pdf` |
| Resume context screen | Done. Shows file, contact details, skills, sections; pick any Vault resume (downloaded and parsed locally) | Same suite |
| Privacy notice + delete my data | Done. Notice before landing (acceptance versioned and stored); Delete my data calls `DELETE /profile`, clears local data, reloads | 13 browser checks incl. server failure |
| Fake job application page (`demo-site/`) | Done. Static, fictional company, never submits | 6 browser checks (validation, summary, phone width) |
| Autofill | Done for **contact fields** (name, email, phone, LinkedIn, GitHub) using the Data team's detector + engine via `chrome.scripting` on click | 19 checks against the demo page + real `executeScript` inside the extension in Edge |
| `.env.example` | Done; `.env*.local` now gitignored | — |
| Cleanup | Removed self-referencing submodule pointer, stray `.gitkeep`, unused mocks/sample PDF, stale TODO | `tsc` + build after removal |

All of the above: `npm run check` (tsc) and `npm run build` pass. Browser checks ran on the built extension: headless Chrome with a fake backend, and Edge with the real unpacked extension. The test scripts are not in the repo.

### Improved
- `data/autofillEngine.ts`: one-line type assertion so it type-checks under the frontend's stricter config. **No behavior change**; Data team's 81 autofill/detector tests pass. *For Data lead review.*
- Build no longer depends on `npm ci` in `data/`: `pdfjs-dist` and `dom-accessibility-api` are installed in `frontend/` at the versions `data/` locks.

### Remaining

| Item | Blocked on | Owner |
| --- | --- | --- |
| Sign-in (Cognito) + deployed API URLs | Decision: hosted UI vs Amplify; stack outputs | Carter |
| Real suggestions | Bedrock settings empty in `samconfig.toml`; response shape conflict (see §6) | Carter, Duy |
| Proper JD / context screens | — | Nalo |
| Data team's resume JSON (education, experience, projects) | Not in repo; `types/resumeData.ts` is PROVISIONAL | Data lead |
| Accepted suggestions go nowhere | No resume editing/export exists; decisions aren't saved | Product decision |
| Create-profile screen | `POST /profile` exists, no UI; new users get 404 | Frontend + backend |
| Web app | Architecture not chosen | Frontend Lead |
| Autofill beyond contact fields | Engine only matches contact fields | Data team |
| Frontend tests / lint | No setup yet (proposal: Vitest for `reviewLogic.ts` and `parseAnalysis`) | Frontend |
| Delete `frontend/mocks/autofill.ts` (unused) | Awaiting OK | Frontend Lead |

## 2. Get started

Install Git, **Node.js 22+**, npm and Chrome.

```bash
git clone https://github.com/FSU-CloudClub/CloudClub-Fall2027-Matchob.git
cd CloudClub-Fall2027-Matchob/frontend
npm ci            # use ci, not install, so the lockfile is respected
npm run dev       # opens Chrome with Matchob loaded
```

If `npm run check` says it can't find `pdf-lib` or `pdfjs-dist`, your `node_modules` is stale: run `npm ci` again.

- **Backend for the Vault:** `python3 dev.py` in `backend/SAMproject` (needs Docker and SAM CLI). Without it, the Vault shows "Cannot reach the local backend"; suggestions (mock) and demo autofill still work.
- **Settings:** copy [`frontend/.env.example`](frontend/.env.example) to `frontend/.env.local`.
- **Manual load:** `npm run build`, `chrome://extensions` → Developer mode → **Load unpacked** → `frontend/.output/chrome-mv3/`. Click **Reload** after each build.
- **Demo job page:** from the repo root, `python -m http.server 5174 --directory demo-site`, open http://localhost:5174/. Autofill needs `http(s)`, not `file://`.

## 3. Find your way around

```text
frontend/
├── entrypoints/
│   ├── popup/            # App.tsx: privacy gate + step navigation; style.css: shared styles + theme variables
│   ├── sidepanel/        # autofill panel
│   ├── resume-preview/   # PDF preview tab
│   └── autofill-scan.ts  # injected into a job page on click; runs data/formFieldDetector.ts
├── components/           # AppLayout, Button, ThemeToggle
├── pages/                # flow screens
├── features/
│   ├── resumes/          # Vault, upload, tags/rename, delete, preview/download
│   ├── suggestions/      # review screen; reviewLogic.ts = accept/confirm rules
│   ├── autofill/         # side panel UI
│   └── privacy/          # notice + delete my data
├── services/             # every network / browser-API call (§5)
├── types/                # index.ts (resume API), analysis.ts (AI contract), resumeData.ts (PROVISIONAL), autofill.ts
├── utils/                # flow.ts (step labels), flowState.tsx (shared popup state), privacy.ts
├── mocks/autofill.ts     # unused; pending deletion
├── .env.example
└── wxt.config.ts         # manifest, permissions, aliases for ../data dependencies
demo-site/                # fictional job application (static)
```

**Rule:** components never call `fetch` or `chrome.*` directly and never import fixtures; they go through `services/`.

## 4. How the pieces interact

Popup flow: **privacy notice → landing → Resume Vault → Resume context → job description → supporting context → recommendation review → Open side panel (autofill).**

```mermaid
flowchart LR
    Popup[Popup] --> Flow[FlowProvider state]
    Flow -->|drafts| LS[(localStorage)]
    Flow -->|parsed resume| SS[(chrome.storage.session)]
    Vault[Resume Vault] --> ResumeAPI[resumeApi / uploadResume]
    ResumeAPI --> Local[Local backend :3001 + S3Mock :9090]
    Vault -->|on upload| Parse[resumeParsing → data/pdfParser]
    Parse --> Flow
    Review[Recommendation review] --> Sugg[suggestionsApi]
    Sugg -->|mock| Fixtures[ai/fixtures/mock_responses]
    Sugg -. api mode .-> Bedrock[POST /suggestions → Bedrock]
    Privacy[Delete my data] --> Profile[DELETE /profile]
    Panel[Side panel] --> AF[services/autofill]
    AF -->|executeScript on click| Scan[autofill-scan.js in job tab]
    Scan --> Detector[data/formFieldDetector]
    Panel --> Engine[data/autofillEngine]
    Panel --> ProfileGet[GET /profile]
```

Dashed = implemented but not runnable yet (Bedrock settings empty, no sign-in).

The popup closes whenever it loses focus, so state is stored:
- **Job description and context drafts:** `localStorage`.
- **Parsed resume:** `chrome.storage.session`, which is in memory only and cleared when the browser closes.
- **Review decisions:** not stored.

**Manifest permissions:** `storage`, `activeTab`, `scripting`, `sidePanel`; host permissions `http://localhost/*` and `http://127.0.0.1/*`. No content scripts, `<all_urls>` or `tabs`.

## 5. Services

| File | What it does | Real or mock |
| --- | --- | --- |
| `resumeApi.ts` | Resume list, upload URL, rename/tags, delete, download URL. Exports `request()` for other local-backend clients. Rejects non-localhost hosts on purpose (no sign-in yet). | Real, **local only** |
| `uploadResume.ts` | Presigned URL → PUT to S3 → cleanup on failure | Real (S3Mock) |
| `resumeFiles.ts` | Downloads a resume's bytes via its presigned URL | Real (local) |
| `profileApi.ts` | `GET /profile` (autofill details), `DELETE /profile` (delete my data) | Real, local only |
| `resumeParsing.ts` | Wraps `data/pdfParser.ts` + `resumeContactExtractor.ts`; builds the PROVISIONAL `ParsedResume`; never rejects | Local, no network |
| `suggestionsApi.ts` | `mock` serves fixtures (with a sample picker in the UI); `api` calls `POST /suggestions` | Mock by default |
| `autofill.ts` | Scans/fills the current tab via `chrome.scripting` | Real, in the browser |

Local backend: `http://localhost:3001`, header `X-Local-User: 12345` (seeded profile). The backend resets data on restart. Upload PUTs to S3 send no API auth headers.

## 6. Backend integration checklist

Priority: **P0** = needed to demo against a real backend; **P1** = needed before real users; **P2** = later. "Exists" means the route is defined in `backend/SAMproject` (verified in the templates and `api-contracts.md`); **deployment is UNVERIFIED** (`INTEGRATION_NEXT_STEPS.md` refers to stack `univ-proj-backend`; Carter can confirm).

| Feature | Endpoint | Payload → response | Auth | Frontend today | Pri | What backend must do |
| --- | --- | --- | --- | --- | --- | --- |
| Sign-in | Cognito hosted UI (`shared-template.yaml`) | Auth code + PKCE → ID token | — | **None** | P0 | Choose hosted UI vs Amplify; add `https://<extension-id>.chromiumapp.org/` to callback/logout URLs; create test user; share pool ID, client ID, domain |
| API URLs | Stack outputs | `ResumesApiUrl`, `ProfileApiUrl`, `SuggestionsApiUrl` | — | `.env.example` has empty slots | P0 | Share deployed values (each service has its own API Gateway) |
| Host permissions | Manifest | `https://*.execute-api.us-east-1.amazonaws.com/*`, `https://*.s3.amazonaws.com/*`, `https://*.amazoncognito.com/*` | — | localhost only | P0 | Confirm exact hosts/region; frontend adds them with sign-in |
| Resume list | `GET /resumes` (exists) | → `Resume[]` | `Authorization: <ID token>`; locally `X-Local-User` | Real (local) | P0 | Nothing beyond sign-in/URL |
| Upload | `POST /resumes/upload-url` (exists) + S3 PUT | `{fileName, contentType}` → `{resumeId, uploadUrl}` | Token; S3 PUT unsigned headers | Real (local) | P0 | Fill `UploadBucketName` in `samconfig.toml`; S3 CORS for `chrome-extension://<id>` (P1 to restrict) |
| Rename / tags | `PATCH /resumes/{id}` (exists) | `{name}` or `{tags}` → `Resume` | Token | Real (local) | P0 | — |
| Delete resume | `DELETE /resumes/{id}` (exists) | → 204 | Token | Real (local) | P0 | — |
| Download / preview | `GET /resumes/{id}/download-url` (exists) | → `{downloadUrl, expiresIn}` | Token | Real (local) | P0 | — |
| Profile for autofill | `GET /profile` (exists) | → `{firstname, lastname, email, phoneNumber, websites, …}` | Token | Real (local); 404 → user types details | P1 | — |
| Create profile | `POST /profile` (exists) | profile fields → 201 | Token | **No UI**; resume routes 404 until a profile exists | P0 | Decide: create on first sign-in (backend trigger) or a frontend form |
| Delete my data | `DELETE /profile` (exists) | → `{message}`; 404 = nothing to delete | Token | Real (local) | P1 | Known gap (backend docs): if S3 cleanup fails after the profile is deleted, files are left behind and a retry returns 404 |
| Suggestions | `POST /suggestions` (exists) | `{resumeText, jobDescription:{title, company?, text}, supportingContext?}` → **should be `analysis.schema.json`** | Token | Mock; api mode built and validates response | P0 | Fill `PromptArn`, `BedrockModelResourceArns`, `GuardrailId`, `GuardrailVersion` (all empty in `samconfig.toml`). **Resolve the shape conflict:** `api-contracts.md` says `{suggestions:[{id,suggestion,reason}]}`; the frontend follows `ai/contracts/`. Whether the console prompt returns the analysis shape is **UNVERIFIED**. API Gateway's 29 s limit returns 504 (frontend retries on click) |
| Structured resume | **PROPOSED:** store Data team's resume JSON in the profile's `structuredJsonResume` field (exists in seed data, always null) | — | Token | Parsed in the browser only | P2 | Decide where structured resume data lives |
| Autofill | none (runs in the browser) | — | — | Real | — | — |

## 7. Demo readiness

### Works end to end (verified on the built extension)
- **Without a backend:**
  - privacy notice and acceptance
  - suggestions review on all six fixtures (rules, highlighting, states)
  - job description and context drafts
  - demo job page
  - autofill on the demo page, where you type your details yourself
- **With the local backend:**
  - the Vault flow (from `main`)
  - parse on upload and the Resume context screen
  - delete my data
  - autofill details prefilled from `GET /profile`
  - These were verified with a fake backend in the browser, not the real `dev.py`, because Docker/SAM wasn't available on the test machine. The real Vault was already working on `main`.

### Mocked
- **Suggestions:** AI team fixtures. The review screen says "Sample mode" and that nothing is sent.

### Needs backend work first
- Real suggestions (Bedrock settings, shape), sign-in, deployed URLs, create-profile (see §6).

### Not automated (test by hand)
- Opening the side panel from the popup.
- The `activeTab` grant on a non-localhost site. In testing, localhost scripting was allowed by host permissions.

### Known issues and limits
- **Accepting a suggestion doesn't change anything outside the screen.** There's no resume editing or export, and decisions are lost when the popup closes.
- **Missing cards suggest adding proof** on Supporting context and re-running, but mock mode always returns the same fixture.
- **Autofill fills contact fields only.** Address, education, experience, skills, selects, radios and files are listed as "Not filled by Matchob". The reasons shown are the engine's raw text (e.g. "No recognized field meaning.").
- **Autofill `activeTab` resets when the page changes:** click the Matchob icon again. Forms inside cross-origin iframes (Greenhouse/Lever embeds) can't be read. The "embedded frames" warning appears for *any* iframe, so it can over-warn.
- **Name and phone come from `GET /profile` only.** By design, the Data team's extractor doesn't read them from the resume.
- **Skills and sections are found by a simple heading rule** (PROVISIONAL). DOCX files can't be parsed.
- **Deleting your data on the local backend:** the Vault returns 404 until `dev.py` restarts and re-seeds, because there's no create-profile UI.
- **Data team's `data/upload_s3.test.ts` has 7 failing tests** (on `main` too). They test the old mock uploader against the real one.
- The privacy notice text is a draft.

### Demo script (~5 minutes)
Setup: build and load the extension; run `dev.py` (or skip the Vault steps); serve `demo-site/`; keep `data/fixtures/alex.pdf` handy.

1. Click the Matchob icon and read through the **privacy notice** → **I understand and agree**.
2. **Get Started → Vault → Upload new:** upload `alex.pdf`. The Vault confirms Matchob will use it. Optionally upload `scanned-resume.pdf` to show the scanned-PDF warning.
3. **Next → Resume context:** contact details, skills and sections that Matchob will use.
4. **Next → Job description:** paste the posting from the demo site (title "Software Engineering Intern").
5. **Next → Supporting context:** e.g. "I led the Excel-to-SQL migration."
6. **Next → Recommendation review** (sample data). Walk through the four cards:
   - **Supported:** shows the highlighted evidence; accept it.
   - **Needs Confirmation:** Accept stays disabled until you tick "accurate".
   - **Unsupported:** Accept is blocked. Edit out "Kubernetes", tick the box, then accept.
   - **Missing:** dismiss it.
   - Use the Sample picker to show the empty and error states.
7. Switch to the demo job tab, click the Matchob icon, then **Open side panel**:
   - Check your details and tick "These details are correct".
   - Click **Scan this page**. It finds 28 fields and leaves 5 sensitive ones alone.
   - Untick one field, then click **Fill**. Contact fields fill, and the EEO and salary fields stay empty.
   - Finish the form by hand and click Submit, which shows the "Application received (demo)" summary.
8. Optional: on the landing page, open **Privacy & your data → Delete my data** to show the confirmation dialog.

## 8. Integration notes for other teams

### AI (Noah, Duy, Javier)
- [`types/analysis.ts`](frontend/types/analysis.ts) mirrors `ai/contracts/*.schema.json`. `parseAnalysis()` rejects responses that don't match. **Change both in the same PR.**
- Review rules ([`reviewLogic.ts`](frontend/features/suggestions/reviewLogic.ts)). *Please confirm these:*
  - `match: "missing"` shows a Missing card, whatever `status` says (per the fixture comment).
  - Supported can be accepted.
  - Needs Confirmation requires the "accurate" box.
  - Unsupported can't be accepted as written; the user can rewrite it and accept after ticking the box.
  - Any edit requires the box.
  - Supported items whose evidence offsets don't match `resume_text` are shown as Needs Confirmation.

### Data
- The frontend imports `data/pdfParser.ts`, `resumeContactExtractor.ts`, `formFieldDetector.ts` and `autofillEngine.ts` directly. **Keep `pdfjs-dist` (6.4.299) and `dom-accessibility-api` (0.7.1) in sync** with `frontend/package.json`.
- The two `DetectedField` types differ (`formFieldDetector` vs `autofillTypes`). The adapter is in [`entrypoints/autofill-scan.ts`](frontend/entrypoints/autofill-scan.ts). The detector's positional `field-N` IDs can't be mapped back to elements, so the scan gives temporary IDs and restores them afterwards. Exporting element references or a stable locator would remove that workaround.
- `pdfParser` needs `GlobalWorkerOptions.workerSrc` in the browser; `resumeParsing.ts` sets it.
- [`types/resumeData.ts`](frontend/types/resumeData.ts) is PROVISIONAL. Replace it with your resume JSON.

### Cloud / backend (Carter, Tommy)
- See §6.

## 9. Make a frontend change

1. **Component:** typed props, named export (see [`Button.tsx`](frontend/components/Button.tsx)). `Button` spreads props after its own `className`, so don't pass `className` to it.
2. **New popup screen:** add it to `popupPages` in [`App.tsx`](frontend/entrypoints/popup/App.tsx) and a label in [`flow.ts`](frontend/utils/flow.ts), in the same order.
3. **Styles:** a CSS file next to the component, using the theme variables (`--text`, `--muted`, `--glass-*`) so dark mode works.
4. **Server data:** a function in `services/` that validates the response and returns friendly errors; the view handles loading, empty and error states.
5. **Check:** `npm run check`, `npm run build`, reload the extension and click through.

## 10. Commands

From `frontend/`:

| Command | What it does |
| --- | --- |
| `npm ci` | Exact locked install, then `wxt prepare` |
| `npm run dev` | Chrome dev runner |
| `npm run check` | `tsc --noEmit` (also type-checks the imported `data/` files) |
| `npm run build` | Production build into `.output/chrome-mv3/` |

No frontend `test` or `lint` script yet. Data team tests: `npm test` in `data/`. AI/QA: `python -m pytest ai qa`. Backend: `pytest` in `backend/SAMproject`.

## 11. GitHub workflow

The root [`README.md`](README.md) sets the team rules: one branch per task, one focused pull request, no direct push to `main`. Link the GitHub issue and Notion task in the PR. Coordinate with the Frontend Lead before changing shared architecture, permissions or API contracts.

```bash
git checkout main && git pull origin main
git checkout -b your-name/issue-short-title
npm run check && npm run build      # from frontend/
git add <the files you changed>
git commit -m "Short description"
git push -u origin your-name/issue-short-title
```

If your branch conflicts with newer `main`: `git fetch origin && git merge origin/main`, resolve, re-run `check` and `build`. Ask the other owner before choosing between competing contract changes.

## 12. Troubleshooting

| Symptom | What to check |
| --- | --- |
| `Cannot find module 'pdf-lib'` / `pdfjs-dist` | Stale `node_modules`: `npm ci` in `frontend/` |
| Vault: "Cannot reach the local backend" | Start `python3 dev.py` in `backend/SAMproject` |
| Vault: "configured for local testing only" | `WXT_API_BASE_URL` is remote; sign-in isn't implemented |
| Upload works but "can't read" message | Expected for scanned, protected and DOCX files; use a text-based PDF |
| Autofill: "Matchob can't read this page yet" | Click the Matchob toolbar icon on the job tab, then scan; repeat after the page changes |
| Autofill finds no fields on Greenhouse/Lever | The form is in a cross-origin iframe; not supported |
| Suggestions show sample data | `WXT_SUGGESTIONS_MODE` is `mock` (default) |
| Vault 404 after Delete my data (local) | Restart `dev.py` to re-seed the profile |
| Changes don't appear | Rebuild, **Reload** the extension card, reopen the popup |

## 13. Decisions still needed

- **Sign-in:** Cognito hosted UI with `chrome.identity` (no new packages; per `INTEGRATION_NEXT_STEPS.md`) or Amplify. Waiting on Carter.
- **`/suggestions` response shape:** AI contract vs `api-contracts.md` (Duy, Carter).
- **What "Accept" should do:** edit and export a resume? save decisions?
- **Data team's resume JSON**, and where it's stored (`structuredJsonResume`?).
- **Web app architecture:** Frontend Lead.
- **Privacy notice wording:** team review before real users.
