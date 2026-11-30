# Matchob frontend developer guide

This guide describes the frontend **as it exists in this repository** (branch `frontend-completion`, based on `main` at `ca2b882`). Matchob helps people tailor a resume to a job posting without adding experience they don't have, and autofill job applications. The code is in [`frontend/`](frontend/), which builds a **Chrome extension** and a **web app** from the same React code. A fictional job application page for demos lives in [`demo-site/`](demo-site/).

**How to read the labels:** **Verified** means it was run and checked (how is stated). **Assumption** or **UNVERIFIED** means it wasn't, and says who can confirm.

Contents: [1. Status](#1-status) · [2. Get started](#2-get-started) · [3. Demo mode (no backend)](#3-demo-mode-no-backend) · [4. Web app](#4-web-app) · [5. Layout](#5-find-your-way-around) · [6. How it fits together](#6-how-the-pieces-interact) · [7. Services](#7-services) · [8. Backend integration checklist](#8-backend-integration-checklist) · [9. Demo readiness and scripts](#9-demo-readiness) · [10. Team integration notes](#10-integration-notes-for-other-teams) · [11. Making changes](#11-make-a-frontend-change) · [12. Commands](#12-commands) · [13. Questions for the team](#13-questions-for-the-team) · [14. GitHub workflow](#14-github-workflow) · [15. Troubleshooting](#15-troubleshooting)

## 1. Status

### Already done on `main` (unchanged)
- **Resume Vault:** upload (PDF/DOCX, 5 MB), list, rename/tags, delete, download, and PDF preview of the uploaded file. Works against the backend.

### Built on this branch

| Feature | Status | Verified how |
| --- | --- | --- |
| AI types + suggestions client | Done. Mock by default; `WXT_SUGGESTIONS_MODE=api` calls `POST /suggestions` | Rule checks against every AI fixture |
| Recommendation review | Done: four labels, highlighted evidence, accept/edit/reject, "accurate" checkbox, Unsupported can't be accepted as written, loading/empty/error states | Browser suites + real extension |
| **Saved decisions + Accepted suggestions summary** | Done. Decisions survive the popup closing; summary with Copy / Copy all. Saved state is re-checked against the rules | Logic checks (bypass attempts) + web and real-extension runs |
| Job description + supporting context inputs | **Minimal stubs** (owner: Nalo) | Browser checks |
| Parser hookup + Resume context | Done (Data team's parser in the browser) | `data/fixtures/*.pdf` in browser and real extension |
| Privacy notice + Delete my data | Done; now returns to the notice → Create profile | Web + both extension builds |
| **New-user flow (create profile)** | Done. `GET /profile` 404 → Create profile → app | Real extension against a fake backend; web and mock extension on mocks |
| Autofill (contact fields) | Done via the Data team's detector + engine | Real side panel in real Chrome on the demo page |
| **Web app** | Done (Vite build in `frontend/`): everything above except autofill | Web run on mocks, end to end |
| **Mock mode** (no backend) | Done for both builds: profile, resumes, files in IndexedDB; suggestions from fixtures | Full flows with zero backend requests |
| **Platform adapter (`@platform`)** | Done: shared code never imports `chrome.*`; build check enforces it | Bundle check + negative test |
| Sign-in | **Stub only, disabled.** Web: Cognito Hosted UI + PKCE redirect; extension: placeholder | PKCE checked against the RFC 7636 test vector; never run against a real Cognito pool |
| Demo job page (`demo-site/`) | Done | Browser checks |
| Build checks | `build` / `build:mock` / `build:web` fail on names starting with `_` (Chromium won't load them); `build:web` also fails on extension-only APIs | Shown failing on bad input |

All builds pass: `npm run check` (tsc), `npm run build`, `npm run build:mock`, `npm run build:web`. Each Round 2 commit also type-checks on its own. Browser checks ran on the built output:
- headless Chrome with fakes
- the unpacked extension in **real Chrome loaded through `Extensions.loadUnpacked`**, the same path as **Load unpacked**

The test scripts are not in the repo.

### Remaining

| Item | Blocked on | Owner |
| --- | --- | --- |
| Real sign-in + deployed API URLs | Cognito decision; stack outputs; API CORS for the web origin | Carter |
| Real suggestions | Bedrock settings empty in `samconfig.toml`; response shape conflict (§8) | Carter, Duy |
| Proper JD / context screens | — | Nalo |
| Data team's resume JSON | Not in repo; `types/resumeData.ts` is PROVISIONAL | Data lead |
| Resume editing/export from accepted suggestions | Out of scope; summary + copy is the hand-off | Product decision |
| Autofill beyond contact fields | Engine only matches contact fields | Data team |
| Web hosting | Pick a static host (S3 + CloudFront or Amplify Hosting) | Carter |
| Frontend tests / lint in the repo | Proposal: Vitest for `reviewLogic.ts`, `profileValidation.ts`, `parseAnalysis` | Frontend |

## 2. Get started

Install Git, **Node.js 22+**, npm and Chrome.

```bash
git clone https://github.com/FSU-CloudClub/CloudClub-Fall2027-Matchob.git
cd CloudClub-Fall2027-Matchob/frontend
npm ci            # use ci, not install, so the lockfile is respected
```

If `npm run check` says it can't find `pdf-lib` or `pdfjs-dist`, your `node_modules` is stale: run `npm ci` again.

| You want | Run (from `frontend/`) | Output |
| --- | --- | --- |
| Extension against the backend (default) | `npm run dev` or `npm run build` | `.output/chrome-mv3/` |
| Extension with **no backend** | `npm run dev:mock` or `npm run build:mock` (§3) | `.output/chrome-mv3-mock/` |
| Web app (mock by default) | `npm run dev:web` (http://localhost:5175) or `npm run build:web` (§4) | `.output/web/` |

The three outputs live side by side. **Verified:** `wxt build` only empties `chrome-mv3`, and `build:web` only empties `web`.

- **Backend (default extension build):** `python3 dev.py` in `backend/SAMproject` (needs Docker and SAM CLI).
- **Settings:** copy [`frontend/.env.example`](frontend/.env.example) to `frontend/.env.local`.
- **Load the extension:** `chrome://extensions` → Developer mode → **Load unpacked** → pick the output folder. Click **Reload** after each build.
- **Demo job page:** from the repo root, `python -m http.server 5174 --directory demo-site`, open http://localhost:5174/. It's a separate static site, not part of the extension.

## 3. Demo mode (no backend)

For a demo with no backend running or deployed:

```bash
cd frontend
npm ci
npm run build:mock          # extension → .output/chrome-mv3-mock/
npm run build:web           # web app  → .output/web/ (mock is already the web default)
```

`build:mock` runs `wxt build --mode mock`, which loads the committed [`frontend/.env.mock`](frontend/.env.mock):

```dotenv
WXT_BACKEND_MODE=mock
WXT_SUGGESTIONS_MODE=mock
```

It needs no extra tools and works the same in PowerShell and bash. `npm run dev:mock` is the dev-server version.

Then:
1. Load `.output/chrome-mv3-mock/` with **Load unpacked**. You can keep the normal build loaded too; they get different extension IDs.
2. Serve the demo job page (§2).

What mock mode does:
- **Profile, resumes and files:** stored in the browser's IndexedDB (`matchob-mock-backend`), separately for each extension install and web origin. They survive reloads until Delete my data.
- **Suggestions:** come from `ai/fixtures/mock_responses`.
- **The UI:** the privacy notice and web header say "Demo mode".
- **Verified:** with the mock build in real Chrome, new user → Create profile → upload → preview tab → review → accept → reopen popup (decision kept) → Delete my data → Create profile again, with **zero requests** to the backend ports.

Overrides: `WXT_BACKEND_MODE` covers resumes and profile, `WXT_SUGGESTIONS_MODE` covers suggestions. Each is `mock` or `api`. The extension defaults to `api` for the backend and `mock` for suggestions; the web app defaults to `mock` for both.

## 4. Web app

Same screens as the extension popup in a wider layout:
- privacy notice
- create profile
- Vault (upload, list, rename/tags, delete, download, preview in a new tab)
- Resume context
- job description and context
- review with the accepted summary
- Delete my data

The Autofill step explains that autofill needs the extension.

| Task | Command |
| --- | --- |
| Develop | `npm run dev:web` → http://localhost:5175/ |
| Build | `npm run build:web` → `.output/web/` (`index.html`, `resume-preview.html`, `assets/`) |
| Preview the build locally | `npm run preview:web` → http://localhost:5175/ |

**Deploy as a static site:** upload the contents of `.output/web/` to any static host (S3 + CloudFront, Amplify Hosting, GitHub Pages). Asset URLs are relative (`base: './'`), so it works at the domain root or in a subfolder. No server-side routing is needed. Settings are baked in at build time from `WXT_*` variables, so build with the target's `.env` values.

**Pointing it at a real backend** needs all of these:
- `WXT_BACKEND_MODE=api`
- a deployed API URL
- sign-in turned on (`WXT_AUTH_ENABLED=true` plus the Cognito variables)
- **CORS on the API for the web app's origin**

Until sign-in exists, `resumeApi.ts` refuses non-localhost API hosts.

**Web sign-in (stub, off):** [`platform/auth/webCognito.ts`](frontend/platform/auth/webCognito.ts) implements the Cognito Hosted UI authorization-code flow with PKCE, using a normal page redirect. The callback URL to register is `WXT_WEB_AUTH_REDIRECT_URI`, which defaults to the app's own URL: `http://localhost:5175/` in dev and `https://<web host>/` when deployed. Token refresh is not implemented. **UNVERIFIED:** never run against a real user pool.

## 5. Find your way around

```text
frontend/
├── entrypoints/          # extension only
│   ├── popup/            # App.tsx: privacy → ProfileGate → steps; style.css: shared styles + theme variables
│   ├── sidepanel/        # autofill panel
│   ├── resume-preview/   # PDF preview tab
│   └── autofill-scan.ts  # injected into a job page on click
├── web/                  # web app only: index.html, resume-preview.html, WebApp.tsx, web.css
├── platform/             # the ONLY place for browser-specific code
│   ├── types.ts          # Platform interface (storage, preview, clipboard, auth, capabilities)
│   ├── extension.ts      # wxt/browser implementation (aliased as @platform by WXT)
│   ├── web.ts            # localStorage/sessionStorage/window.open (aliased by vite.web.config.ts)
│   └── auth/             # AuthAdapter; webCognito.ts (stub, off); extensionStub.ts
├── components/           # AppLayout, Button, ThemeToggle
├── pages/                # flow screens
├── features/
│   ├── resumes/          # Vault, upload, tags/rename, delete, preview/download
│   ├── profile/          # ProfileGate + CreateProfileScreen
│   ├── suggestions/      # review, reviewLogic.ts (rules + saved decisions), AcceptedSummary
│   ├── autofill/         # side panel UI (extension only)
│   └── privacy/          # notice + delete my data
├── services/             # network/data access, mock and real (§7)
├── types/                # index.ts, analysis.ts (AI contract), resumeData.ts (PROVISIONAL), autofill.ts
├── utils/                # flow.ts (step labels), flowState.tsx, privacy.ts
├── scripts/              # check-output.mjs (no "_" names), check-web-bundle.mjs (no chrome.* in web)
├── .env.example          # all variables
├── .env.mock             # demo mode for build:mock / dev:mock
├── vite.web.config.ts    # web build
└── wxt.config.ts         # extension build, manifest, permissions
```

**Rules:**
- Components never call `fetch` or `chrome.*`, and never import fixtures; they go through `services/` and `@platform`.
- Shared code never imports `wxt/browser`; `build:web` fails if extension APIs reach the web bundle.
- Extension-only code (`services/autofill.ts`, `features/autofill/`, `entrypoints/`) is never imported by `web/`.

## 6. How the pieces interact

**Flow (both builds):** privacy notice → **profile check** (`GET /profile`; 404 → Create profile) → landing → Resume Vault → Resume context → job description → supporting context → recommendation review → autofill (extension: side panel; web: extension-only message).

```mermaid
flowchart LR
    UI[Shared screens] --> Platform["@platform"]
    Platform -->|extension| Ext[chrome.storage.session, tabs.create]
    Platform -->|web| Web[sessionStorage, window.open]
    UI --> Services[services/]
    Services -->|WXT_BACKEND_MODE=api| API[Backend API :3001 / deployed]
    Services -->|mock| IDB[(IndexedDB mock store)]
    Services -->|suggestions mock| Fixtures[ai/fixtures]
    Services -. suggestions api .-> Bedrock[POST /suggestions]
    Panel[Side panel, extension only] -->|executeScript on click| Page[Job page]
```

**What is stored where:**

| Data | Extension | Web | Cleared by |
| --- | --- | --- | --- |
| Privacy acceptance, JD/context drafts, theme | `localStorage` (extension origin) | `localStorage` | Delete my data (drafts, acceptance) |
| Parsed resume text, suggestion decisions | `chrome.storage.session` (memory, until the browser closes) | `sessionStorage` (until the tab closes) | Delete my data, or closing the browser/tab |
| Profile, resumes, files (**mock mode**) | IndexedDB | IndexedDB | Delete my data |
| Profile, resumes, files (**api mode**) | Backend (DynamoDB/S3) | Backend | Delete my data (`DELETE /profile`) |

**Manifest permissions:** `storage`, `activeTab`, `scripting`, `sidePanel`; host permissions for localhost only. No content scripts, `<all_urls>` or `tabs`.

## 7. Services

| File | What it does | Modes |
| --- | --- | --- |
| `config.ts` | Picks `backendMode` from `WXT_BACKEND_MODE` (extension default `api`, web default `mock`) | — |
| `mockStore.ts` | IndexedDB key-value store for mock mode (memory fallback) | mock |
| `resumeApi.ts` | Resumes: list, upload URL, `putFile`, rename/tags, delete, download URL. `request()` sends the Cognito token when sign-in is enabled, otherwise `X-Local-User` to localhost only | api + mock |
| `uploadResume.ts` / `resumeFiles.ts` | Upload with cleanup on failure / download bytes | api + mock |
| `profileApi.ts` | `GET` / `POST` / `PUT` / `DELETE /profile` | api + mock |
| `profileValidation.ts` | POST /profile rules, mirroring the backend's `PROFILE_FIELDS` | pure |
| `resumeParsing.ts` | Data team's PDF parser in the browser; PROVISIONAL `ParsedResume` | local |
| `suggestionsApi.ts` | Fixtures (with sample picker) or `POST /suggestions` | `WXT_SUGGESTIONS_MODE` |
| `autofill.ts` | Scan/fill the current tab (extension only) | — |

## 8. Backend integration checklist

Priority: **P0** = needed to demo against a real backend; **P1** = needed before real users; **P2** = later. "Exists" means the route is defined in `backend/SAMproject` (verified in templates and `api-contracts.md`). **Deployment is UNVERIFIED** (Carter).

| Feature | Endpoint | Payload → response | Auth | Frontend today | Pri | What backend must do |
| --- | --- | --- | --- | --- | --- | --- |
| Sign-in | Cognito Hosted UI (`shared-template.yaml`) | Auth code + PKCE → ID token | — | Disabled stubs (web: redirect + PKCE; extension: placeholder) | P0 | Choose the extension approach. Register callback/logout URLs: **extension** `https://<extension-id>.chromiumapp.org/`; **web** `http://localhost:5175/` (dev) and `https://<web host>/`. Share pool ID, client ID, domain; create a test user |
| **CORS for browser origins** | All three APIs (profile, resumes, suggestions) | — | — | — | **P0** | **The web app calls the APIs from a normal web origin, so each `AWS::Serverless::Api` needs a `Cors` block allowing the web origin(s), the `Authorization` and `Content-Type` headers, and `GET, POST, PUT, PATCH, DELETE, OPTIONS`.** Extension pages with host permissions don't need it. The uploads bucket also needs CORS for the web origin (PUT/GET) |
| API URLs | Stack outputs | `ResumesApiUrl`, `ProfileApiUrl`, `SuggestionsApiUrl` | — | `.env.example` slots | P0 | Share deployed values |
| Host permissions (extension) | Manifest | execute-api, S3, amazoncognito hosts | — | localhost only | P0 | Confirm exact hosts/region |
| Resume routes | `GET /resumes`, `POST /resumes/upload-url`, `PATCH`/`DELETE /resumes/{id}`, `GET /resumes/{id}/download-url` (all exist) | see `api-contracts.md` | `Authorization: <ID token>`; locally `X-Local-User` | Real (local) + mock | P0 | Fill `UploadBucketName` in `samconfig.toml` |
| Profile read | `GET /profile` (exists) | → profile; 404 = none | Token | **Used by the profile gate** and autofill | P0 | — |
| **Create profile** | `POST /profile` (exists) | `{firstname, lastname, email, phoneNumber, age (13–120, int), year (freshman…graduate), major, websites? (http/https list)}` → 201; 409 if exists | Token | **UI built** (Create profile screen) | P0 | Confirm these are final; **question: can `age` be dropped or made optional?** (§13). Frontend never sends a default age |
| Update profile | `PUT /profile` (exists) | partial fields → profile | Token | Client only (no edit screen) | P2 | — |
| Delete my data | `DELETE /profile` (exists) | → `{message}`; 404 = nothing | Token | Used; returns to Create profile | P1 | Known gap: if S3 cleanup fails after the profile is deleted, files remain and a retry returns 404 |
| Suggestions | `POST /suggestions` (exists) | `{resumeText, jobDescription:{title, company?, text}, supportingContext?}` → **should be `analysis.schema.json`** | Token | Mock; api mode validates response | P0 | Fill `PromptArn`, `BedrockModelResourceArns`, `GuardrailId`, `GuardrailVersion` (empty in `samconfig.toml`). Resolve the shape conflict with `api-contracts.md` (`{suggestions:[…]}`). **UNVERIFIED** what the console prompt returns |
| Structured resume | **PROPOSED:** profile's `structuredJsonResume` (exists, always null) | — | Token | Parsed in browser only | P2 | Decide where structured resume data lives |

## 9. Demo readiness

### Works end to end (verified on the built output)
- **Web app on mocks:**
  - new user → privacy → create profile (validation, typed age) → Vault upload → preview tab → rename → Resume context → job description → review → accept two → summary and Copy all (clipboard checked)
  - reload keeps the decisions; tampered storage can't accept blocked items
  - Autofill step shows the extension-only message
  - Delete my data → notice → Create profile
  - no backend requests; no horizontal scroll at phone width
- **Extension, mock build (real Chrome):** the same flow, including the preview tab, a decision kept across popup reopen in `chrome.storage.session`, and Delete my data. Zero backend requests.
- **Extension, default build (real Chrome, fake backend server):** new user → Create profile (`POST` received with the typed age) → Vault works; an existing user skips Create profile. Popup, preview tab, the real side panel opened from the popup, scan (28 fields, 5 sensitive skipped) and fill on the demo page.
- **Not run against the real `dev.py`** (no Docker on the test machine), Cognito or Bedrock.

### Known issues and limits
- **Accepting doesn't edit a resume.** The summary and copy are the hand-off.
- **Mock data stays in the browser** (IndexedDB) until Delete my data. Mock profiles are per browser and per extension install.
- **Web:** the step list stays visible on the Create profile screen, but steps don't open until a profile exists. Preview uses a new tab, so a pop-up blocker can stop it; the Vault then shows a generic "Could not open preview".
- **Autofill:** contact fields only. `activeTab` resets when the page changes. Cross-origin iframes aren't supported.
- Name and phone for autofill come from the profile only.
- Skills and sections are found by a simple heading rule (PROVISIONAL). DOCX files can't be parsed.
- The privacy notice text is a draft.
- **Data team's `data/upload_s3.test.ts` has 7 failing tests** (same on `main`; it tests the old mock uploader).

### Demo script: extension (no backend), ~6 minutes
Setup: `npm run build:mock`, load `.output/chrome-mv3-mock/`, serve `demo-site/`, keep `data/fixtures/alex.pdf` handy.

1. Click the Matchob icon. The notice says **Demo mode**. Click **I understand and agree**.
2. **Create profile:** submit it empty to show the validation, then fill it in. Point out the age note.
3. **Get Started → Vault → Upload new:** upload `alex.pdf`, then click its name to open the preview tab.
4. **Next → Resume context:** contact, skills, sections.
5. **Next → Job description:** paste the demo posting. **Next → Supporting context:** a note.
6. **Next → Review** (sample):
   - Supported: shows the highlighted evidence; accept it.
   - Needs Confirmation: tick "accurate", then accept.
   - Unsupported: blocked; edit out "Kubernetes", tick the box, accept.
   - Missing: dismiss it.
   - The Accepted suggestions summary updates; click **Copy all**.
7. Close and reopen the popup, go back to Review: the decisions are still there.
8. Switch to the demo job tab, click the Matchob icon → **Open side panel**:
   - Confirm your details.
   - Click **Scan this page** (28 fields, sensitive ones left alone).
   - Click **Fill**.
9. Landing page → **Privacy & your data → Delete my data** → back to the notice, then Create profile.

### Demo script: web, ~4 minutes
Setup: `npm run build:web && npm run preview:web`, or deploy `.output/web/`. Open it in a fresh browser profile.

Run steps 1–6 and 9 from the extension script. Also show:
- the step list on the left
- reloading the page on Review, which keeps the decisions
- the **Auto-fill review** step, which explains that autofill needs the extension

## 10. Integration notes for other teams

### AI (Noah, Duy, Javier)
- [`types/analysis.ts`](frontend/types/analysis.ts) mirrors `ai/contracts/*.schema.json`; `parseAnalysis()` rejects responses that don't match. Change both in the same PR.
- Review rules ([`reviewLogic.ts`](frontend/features/suggestions/reviewLogic.ts)). *Please confirm these:*
  - Missing = `match: "missing"`.
  - Supported can be accepted.
  - Needs Confirmation requires the box.
  - Unsupported can't be accepted as written; a rewrite must differ from the suggestion and needs the box.
  - Any edit needs the box.
  - Unverifiable evidence is shown as Needs Confirmation.
- Saved decisions are re-checked on load by `restoreDecisions()`.

### Data
- The frontend imports `data/pdfParser.ts`, `resumeContactExtractor.ts`, `formFieldDetector.ts` and `autofillEngine.ts` directly. **Keep `pdfjs-dist` (6.4.299) and `dom-accessibility-api` (0.7.1) in sync** with `frontend/package.json`.
- The two `DetectedField` types differ. The adapter is in [`entrypoints/autofill-scan.ts`](frontend/entrypoints/autofill-scan.ts).
- `data/autofillEngine.ts` has one type assertion added for the frontend's stricter tsconfig (no behavior change; your 81 tests pass). *Please review.*
- [`types/resumeData.ts`](frontend/types/resumeData.ts) is PROVISIONAL.

### Cloud / backend (Carter, Tommy)
- See §8: sign-in and callback URLs, **CORS for the web origin (P0)**, URLs, Bedrock settings, profile fields and the age question.

## 11. Make a frontend change

1. **Browser features** (storage, tabs, clipboard, auth): add them to the `Platform` interface and implement both `platform/extension.ts` and `platform/web.ts`. Never import `wxt/browser` elsewhere.
2. **Component:** typed props, named export. `Button` spreads props after its own `className`, so don't pass `className` to it.
3. **New screen in the flow:** add it to `popupPages` in [`App.tsx`](frontend/entrypoints/popup/App.tsx), to `steps` in [`web/WebApp.tsx`](frontend/web/WebApp.tsx), and a label in [`flow.ts`](frontend/utils/flow.ts), in the same order.
4. **Server data:** add a function to the matching service, with **both** a real and a mock implementation. Validate responses, return friendly errors, and handle loading, empty and error states.
5. **Check:** `npm run check`, `npm run build`, `npm run build:web`, then load the extension and click through.

## 12. Commands

From `frontend/`:

| Command | What it does |
| --- | --- |
| `npm ci` | Exact locked install, then `wxt prepare` |
| `npm run dev` / `npm run build` | Extension, default (`api`) mode → `.output/chrome-mv3/` |
| `npm run dev:mock` / `npm run build:mock` | Extension, no backend (`.env.mock`) → `.output/chrome-mv3-mock/` |
| `npm run dev:web` / `npm run build:web` / `npm run preview:web` | Web app → `.output/web/` (port 5175) |
| `npm run check` | `tsc --noEmit` (also checks the imported `data/` files and both platform implementations) |
| `npm run check:output` | Underscore-name check on `.output/chrome-mv3` alone |

Dependencies added on this branch, each pinned to a version that was already present:
- `pdfjs-dist` 6.4.299 and `dom-accessibility-api` 0.7.1: the versions `data/` locks.
- `@vitejs/plugin-react` 6.1.2 (dev): the version WXT's React module already installs.

## 13. Questions for the team

- **Age field (backend, Carter/Tommy):** `POST /profile` requires `age` (13–120), but Matchob never uses it. Collecting age on a job-application tool is sensitive. **Can it be dropped or made optional?** Until then, the form asks for it with a note, and never sends a default.
- **Sign-in:** Cognito Hosted UI with `chrome.identity` for the extension (no new packages, per `INTEGRATION_NEXT_STEPS.md`) or Amplify? The web stub uses a Hosted UI redirect. (Carter)
- **CORS:** which web origins will the web app be served from? (Carter)
- **`/suggestions` response shape:** AI contract vs `api-contracts.md`. (Duy, Carter)
- **Web hosting:** S3 + CloudFront or Amplify Hosting? (Carter)
- **Data team's resume JSON**, and where it's stored (`structuredJsonResume`?).
- **Privacy notice wording:** team review before real users.

## 14. GitHub workflow

The root [`README.md`](README.md) sets the team rules: one branch per task, one focused pull request, no direct push to `main`. Link the GitHub issue and Notion task in the PR. Coordinate with the Frontend Lead before changing shared architecture, permissions or API contracts.

```bash
git checkout main && git pull origin main
git checkout -b your-name/issue-short-title
npm run check && npm run build && npm run build:web   # from frontend/
git add <the files you changed>
git commit -m "Short description"
git push -u origin your-name/issue-short-title
```

If your branch conflicts with newer `main`: `git fetch origin && git merge origin/main`, resolve, re-run the checks. Ask the other owner before choosing between competing contract changes.

## 15. Troubleshooting

| Symptom | What to check |
| --- | --- |
| Chrome: "Filenames starting with '_' are reserved…" | Something wrote an underscore-named file into the output (a build never does). Rebuild; `npm run check:output` names the culprit |
| `Cannot find module 'pdf-lib'` / `pdfjs-dist` | Stale `node_modules`: `npm ci` |
| Extension: "Cannot reach the local backend" | Start `dev.py`, or use `npm run build:mock` |
| "configured for local testing only" | `WXT_API_BASE_URL` is remote; sign-in isn't enabled |
| Stuck on Create profile after Delete my data (local `dev.py`) | Expected: the profile is gone. Create it again, or restart `dev.py` to re-seed |
| Mock data won't go away | It's in IndexedDB: use Delete my data, or clear site data |
| Web preview doesn't open | Allow pop-ups for the site |
| Autofill: "Matchob can't read this page yet" | Click the Matchob icon on the job tab first, then scan |
| Changes don't appear | Rebuild, **Reload** the extension card, reopen the popup |
