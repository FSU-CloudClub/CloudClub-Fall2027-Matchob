# Matchob frontend developer guide

This guide describes the frontend **as it exists in this repository** (branch `frontend-round3`, based on `main` at `f694beb`, which includes PR #92). Matchob helps people tailor a resume to a job posting without adding experience they don't have, and autofill job applications. The code is in [`frontend/`](frontend/), which builds a **Chrome extension** and a **web app** from the same React code. A fictional job application page for demos lives in [`demo-site/`](demo-site/).

**How to read the labels:** **Verified** means it was run and checked (how is stated). **Assumption** or **UNVERIFIED** means it wasn't, and says who can confirm.

Contents: [1. Status](#1-status) · [2. Get started](#2-get-started) · [3. Demo mode (no backend)](#3-demo-mode-no-backend) · [4. Web app](#4-web-app) · [5. Layout](#5-find-your-way-around) · [6. How it fits together](#6-how-the-pieces-interact) · [7. Services](#7-services) · [8. Backend integration checklist](#8-backend-integration-checklist) · [9. Demo readiness and scripts](#9-demo-readiness) · [10. Team integration notes](#10-integration-notes-for-other-teams) · [11. Making changes](#11-make-a-frontend-change) · [12. Commands](#12-commands) · [13. Questions for the team](#13-questions-for-the-team) · [14. GitHub workflow](#14-github-workflow) · [15. Troubleshooting](#15-troubleshooting) · [16. Manual checks](#16-manual-checks-cant-be-automated-headless) · [17. Theme and design tokens](#17-theme-and-design-tokens)

## 1. Status

### Already done on `main` (unchanged)
- **Resume Vault:** upload (PDF/DOCX, 5 MB), list, rename/tags, delete, download, and PDF preview of the uploaded file. Works against the backend.

### Built on this branch

| Feature | Status | Verified how |
| --- | --- | --- |
| Suggestions client | Done, on the **settled contract** `{ suggestions: [{ id, suggestion, reason, guardrail }] }` (`guardrail` is the backend's deterministic label; §7). Mock by default; `WXT_SUGGESTIONS_MODE=api` calls `POST /suggestions` and falls back to sample data, clearly marked, if it fails | `npm test` (contract, fallback) |
| Recommendation review | Done: live cards show the backend guardrail's label (Supported / Needs Confirmation / Unsupported) and its reasons. A reply with no label (an older backend) still works: every suggestion needs the "accurate" box (§7). Labeled samples keep the four labels, highlighted evidence and the Unsupported rule. Accept/edit/reject; loading/empty/error states; a "Sample data" notice on every result that isn't live | `npm test` (rules, rendering) + browser suites |
| **Saved decisions + Accepted suggestions summary** | Done. Decisions survive the popup closing; summary with Copy / Copy all. Saved state is re-checked against the rules | Logic checks (bypass attempts) + web and real-extension runs |
| Job description + supporting context inputs | **Minimal stubs** (owner: Nalo) | Browser checks |
| Parser hookup + Resume context | Done (Data team's parser in the browser) | `data/fixtures/*.pdf` in browser and real extension |
| Privacy notice + Delete my data | Done; now returns to the notice → Create profile | Web + both extension builds |
| **New-user flow (create profile)** | Done. `GET /profile` 404 → Create profile → app | Real extension against a fake backend; web and mock extension on mocks |
| Autofill (contact fields) | Done via the Data team's detector + engine | Real side panel in real Chrome on the demo page |
| **One flow in popup and side panel** | Done. Both run the whole flow from shared state; the side panel opens on the popup's step; edits in one appear in the other live; Delete my data resets both | 33 checks in real Chrome (both surfaces open at once) |
| **"Open in side panel" + "Open Matchob in" setting** | Done. Header button at every popup step; opt-in preference (default **Popup**) applied by a background worker | Preference state verified in real Chrome; **toolbar click and restart are manual checks** (§16) |
| **Web app** | Done (Vite build in `frontend/`): everything above except autofill | Web run on mocks, end to end |
| **Mock mode** (no backend) | Done for both builds: profile, resumes, files in IndexedDB; suggestions from fixtures | Full flows with zero backend requests |
| **Platform adapter (`@platform`)** | Done: shared code never imports `chrome.*`; build check enforces it | Bundle check + negative test |
| Sign-in | **Stub only, disabled.** Web: Cognito Hosted UI + PKCE redirect; extension: placeholder. **Extension ID pinned** (`dgdmadlibgpinhfhppjdfgjgjpbiodpc`, §8) so the callback URL is known | PKCE checked against the RFC 7636 test vector; never run against a real Cognito pool. Pinned ID verified by loading the build unpacked |
| **Job title required** | Done. Blank or whitespace-only title disables Next (popup, side panel, web) with the reason shown; inline error on the field; the web step list can't skip past it | `npm test` + web dev server in headless Chrome |
| **Autofill source note** | Done. Names the real source of each detail (profile or the resume file); mentions the resume only when it supplied something | `npm test` |
| **PDFs under `npm run dev` / `dev:web`** | Fixed (§9 Known issues) | Headless Chrome on `dev:web`: fails before, parses after |
| Demo job page (`demo-site/`) | Done | Browser checks |
| Build checks | `build` / `build:mock` / `build:web` fail on names starting with `_` (Chromium won't load them); `build:web` also fails on extension-only APIs | Shown failing on bad input |

All builds pass: `npm run check` (tsc), `npm test`, `npm run build`, `npm run build:mock`, `npm run build:web`. Each Round 3 commit type-checks on its own, checked from a clean `npm ci`. Browser checks ran on the built output:
- headless Chrome with fakes
- the unpacked extension in **real Chrome loaded through `Extensions.loadUnpacked`**, the same path as **Load unpacked**

`npm test` (Vitest, `frontend/tests/`) is in the repo. The browser probe scripts are not.

### Remaining

| Item | Blocked on | Owner |
| --- | --- | --- |
| Real sign-in + deployed API URLs | Cognito decision; stack outputs for the three APIs; CORS (Carter is adding it) | Carter |
| Drop `age` from Create profile | Backend removes it from `POST /profile` first; the form keeps it until then | Carter, Tommy |
| Real suggestions | Bedrock config not deployed yet, so live calls fail (the app shows sample data under a notice) | Carter |
| Proper JD / context screens | — | Nalo |
| Data team's resume JSON | Not in repo; `types/resumeData.ts` is PROVISIONAL | Data lead |
| Resume editing/export from accepted suggestions | Out of scope; summary + copy is the hand-off | Product decision |
| Autofill beyond contact fields | Engine only matches contact fields | Data team |
| Web hosting | Pick a static host (S3 + CloudFront or Amplify Hosting) | Carter |
| More frontend tests / lint | `npm test` (Vitest) covers suggestions and review; `profileValidation.ts` and flow inputs are next | Frontend |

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
- **Suggestions:** come from sample fixtures, and every result is marked **"Sample data, live suggestions unavailable"** (§7).
- **The UI:** the privacy notice and web header say "Demo mode".
- **Verified:** with the mock build in real Chrome, new user → Create profile → upload → preview tab → review → accept → reopen popup (decision kept) → Delete my data → Create profile again, with **zero requests** to the backend ports.

Overrides: `WXT_BACKEND_MODE` covers resumes and profile, `WXT_SUGGESTIONS_MODE` covers suggestions. Each is `mock` or `api`. The extension defaults to `api` for the backend and `mock` for suggestions; the web app defaults to `mock` for both.

### Choosing the sample suggestions

`WXT_MOCK_SCENARIO` sets which sample the review screen starts on:

| Value | Shows |
| --- | --- |
| `suggestions` (default) | What a live reply looks like, with real guardrail labels: one Supported, one Needs Confirmation, two Unsupported, each with its reasons |
| `full_analysis` | Labeled sample: Supported (highlighted evidence), Needs Confirmation, Unsupported (blocked as written), Missing |
| `supported`, `needs_confirmation`, `unsupported`, `missing`, `empty`, `suggestions_empty` | One case each |
| `error` | The error state |

Set it without editing a committed file, then rebuild and click **Reload** on `chrome://extensions`:

```bash
# one build only (bash)
WXT_MOCK_SCENARIO=full_analysis npm run build:mock
# one build only (PowerShell)
$env:WXT_MOCK_SCENARIO='full_analysis'; npm run build:mock; Remove-Item Env:WXT_MOCK_SCENARIO
# or keep it: frontend/.env.mock.local (gitignored)
WXT_MOCK_SCENARIO=full_analysis
```

**Verified:** both the shell variable and `.env.mock.local` change the value built into `.output/chrome-mv3-mock`, and with neither set the default is `suggestions`. The **Sample** picker on the review screen switches at any time without a rebuild. A picked sample is remembered (and shared with the other surface) and overrides the variable until you choose **Default** again. Every sample, labeled or not, shows the "Sample data" notice, and labeled samples add "Labeled sample: … Live replies carry the guardrail label but no evidence ranges."

## 4. Web app

**Layout:** a rounded pill top nav (Matchob mark; sections **Resumes**, **Job analysis**, **Accepted suggestions**, **Privacy & data**; demo tag, sign-in and theme on the right). The first step is a landing page on a garnet hero: headline, two pill buttons ("Get started", "See how it works"), floating stat cards and a **suggestion status donut**. The other steps sit in a white card next to the step list (a scrolling row on phones). The privacy notice and Create profile appear as white cards on the hero. The profile gate still comes before the landing.

**Landing numbers are real local state only** ([`web/useLocalStats.ts`](frontend/web/useLocalStats.ts)): resumes in the vault (the resume list), the current job title (the draft), and suggestions accepted plus the donut (the stored result and its saved decisions, read through [`reviewSnapshot.ts`](frontend/features/suggestions/reviewSnapshot.ts), the same path and accept rules the review screen uses). Anything unavailable shows "—" with a note, and the donut has an empty state. Results from sample data are tagged "Sample data". The landing copy describes what Matchob does (labels, asks you to confirm, blocks unsupported claims as written) without absolute promises.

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

**Web sign-in (stub, off):** [`platform/auth/webCognito.ts`](frontend/platform/auth/webCognito.ts) implements the Cognito Hosted UI authorization-code flow with PKCE, using a normal page redirect. The callback URL to register is `WXT_WEB_AUTH_REDIRECT_URI`, which defaults to the app's own URL: **`http://localhost:5175/`** for `npm run dev:web` and `npm run preview:web` (the port is fixed with `strictPort`), and `https://<web host>/` when deployed. Token refresh is not implemented. **UNVERIFIED:** never run against a real user pool.

## 5. Find your way around

```text
frontend/
├── entrypoints/          # extension only
│   ├── popup/            # mounts ExtensionFlowApp (surface="popup"); style.css: popup/side panel frame (header band)
│   ├── sidepanel/        # mounts ExtensionFlowApp (surface="sidepanel")
│   ├── resume-preview/   # PDF preview tab
│   ├── background.ts     # service worker: applies the "Open Matchob in" preference to the toolbar icon
│   └── autofill-scan.ts  # injected into a job page on click
├── web/                  # web app only: WebApp.tsx (pill nav, steps), WebLanding.tsx (hero), StatusDonut.tsx, useLocalStats.ts, web.css
├── styles/               # theme.css (design tokens, §17) and components.css (shared component styles); every surface loads both
├── platform/             # the ONLY place for browser-specific code
│   ├── types.ts          # Platform interface (storage, preview, clipboard, auth, capabilities)
│   ├── extension.ts      # wxt/browser implementation (aliased as @platform by WXT)
│   ├── web.ts            # localStorage/sessionStorage/window.open (aliased by vite.web.config.ts)
│   ├── surfacePreference.ts # extension only: read/apply "Open Matchob in" (action.setPopup + sidePanel.setPanelBehavior)
│   └── auth/             # AuthAdapter; webCognito.ts (stub, off); extensionStub.ts
├── components/           # AppLayout (header band), Button, BrandMark (SVG mark), StepProgress, ThemeToggle
├── pages/                # flow screens
├── features/
│   ├── flow/             # extension only: ExtensionFlowApp (one flow for popup + side panel), SurfacePreference
│   ├── resumes/          # Vault, upload, tags/rename, delete, preview/download
│   ├── profile/          # ProfileGate + CreateProfileScreen
│   ├── suggestions/      # review, reviewLogic.ts (rules + saved decisions), reviewSnapshot.ts (storage keys; SAFETY-CRITICAL), KindIcon, AcceptedSummary, SampleDataNotice
│   ├── autofill/         # side panel UI (extension only)
│   └── privacy/          # notice + delete my data
├── services/             # network/data access, mock and real (§7)
├── types/                # suggestions.ts (POST /suggestions contract), review.ts, analysis.ts (labeled samples only), resumeData.ts (PROVISIONAL), autofill.ts
├── fixtures/suggestions/ # sample replies in the contract shape (mock default + live fallback)
├── tests/                # npm test (Vitest): contract, review rules, fallback, rendering
├── utils/                # flow.ts (step labels), flowState.tsx, privacy.ts
├── scripts/              # check-output.mjs (no "_" names), check-web-bundle.mjs (no chrome.* in web), run-tests.mjs
├── .env.example          # all variables
├── .env.mock             # demo mode for build:mock / dev:mock
├── vite.web.config.ts    # web build
└── wxt.config.ts         # extension build, manifest, permissions
```

**Rules:**
- Components never call `fetch` or `chrome.*`, and never import fixtures; they go through `services/` and `@platform`.
- Shared code never imports `wxt/browser`; `build:web` fails if extension APIs reach the web bundle.
- Extension-only code (`services/autofill.ts`, `features/autofill/`, `features/flow/`, `entrypoints/`) is never imported by `web/`. `build:web` also fails if side-panel UI text reaches the web bundle.

## 6. How the pieces interact

**Flow (every surface):** privacy notice → **profile check** (`GET /profile`; 404 → Create profile) → landing → Resume Vault → Resume context → job description → supporting context → recommendation review → autofill.

The last step differs by surface:
- **Side panel:** runs autofill next to the job page.
- **Popup:** hands off to the side panel.
- **Web:** shows an extension-only message.

### Popup and side panel: one flow
- **Same component, same state.** Both mount `ExtensionFlowApp` with their own `FlowProvider`, and the providers stay in sync through storage events. The current step, drafts, sample choice, resume, analysis and decisions are shared. Each surface follows changes made in the other while both are open:
  - `localStorage` changes arrive through the `storage` event.
  - `chrome.storage.session` changes arrive through `onChanged`.
- **Either can be the starting point.** Opening the side panel first runs the whole flow from the privacy notice.
- **"Open in side panel"** appears in the popup header at every step:
  1. It saves the step.
  2. It calls `sidePanel.open()` inside the click handler, because Chrome requires a user gesture.
  3. It closes the popup.

  The side panel opens on the same step. On Review, the popup's **Autofill in side panel** does the same thing for the autofill step.
- **Writes:** only local edits are written. Values that arrive from the other surface are never written back, and each draft edit merges into the latest stored draft. When both surfaces change the same thing at the same moment, the last write wins.
- **Delete my data** in either surface sends both back to the privacy notice and clears the step, drafts, resume, analysis and decisions.
- **"Open Matchob in: Popup / Side panel"** sits on the landing step, extension only. The default is **Popup**, so nothing changes unless a user opts in.
  - **Side panel:** `action.setPopup({ popup: '' })` plus `sidePanel.setPanelBehavior({ openPanelOnActionClick: true })`. A default popup takes priority over `openPanelOnActionClick`, so the popup has to be cleared.
  - **Popup:** restores both.
  - The preference is stored in `chrome.storage.local`, because the service worker can't read `localStorage`. `entrypoints/background.ts` reapplies it on install, at browser startup and on every change. It needs no new permission.
  - **Verified in Chrome 158:** both settings apply and read back. The worker alone applies them when the stored value changes, and restores them.
  - **Not verifiable headless:** the toolbar icon click itself, and whether the setting survives a browser restart (§16).

```mermaid
flowchart LR
    UI[Shared screens] --> Platform["@platform"]
    Platform -->|extension| Ext[chrome.storage.session, tabs.create]
    Platform -->|web| Web[sessionStorage, window.open]
    UI --> Services[services/]
    Services -->|WXT_BACKEND_MODE=api| API[Backend API :3001 / deployed]
    Services -->|mock| IDB[(IndexedDB mock store)]
    Services -->|suggestions mock, or live failed| Fixtures[fixtures/suggestions + ai/fixtures labeled samples]
    Services -. suggestions api .-> Bedrock[POST /suggestions]
    Panel[Side panel, extension only] -->|executeScript on click| Page[Job page]
```

**What is stored where:**

| Data | Extension | Web | Cleared by |
| --- | --- | --- | --- |
| Privacy acceptance, current step, JD/context drafts, sample choice, theme | `localStorage` (extension origin, shared by popup and side panel) | `localStorage` | Delete my data (all but theme) |
| "Open Matchob in" preference | `chrome.storage.local` | — | Not cleared: it's a UI setting, like the theme |
| Parsed resume text, **stored suggestions** (keyed by a hash of resume + job text + context; live and sample results only, never a fallback), suggestion decisions (live and sample decisions under separate keys) | `chrome.storage.session` (memory, until the browser closes) | `sessionStorage` (until the tab closes) | Delete my data, or closing the browser/tab; the analysis is also replaced when its inputs change |
| Profile, resumes, files (**mock mode**) | IndexedDB | IndexedDB | Delete my data |
| Profile, resumes, files (**api mode**) | Backend (DynamoDB/S3) | Backend | Delete my data (`DELETE /profile`) |

**Manifest permissions:** `storage`, `activeTab`, `scripting`, `sidePanel`; host permissions for localhost only. No content scripts, `<all_urls>` or `tabs`. A background service worker (`background.js`) exists only to apply the open-in preference and adds no permissions. The manifest also carries a public `key` in every build except `--mode mock`, which pins the extension ID (§8).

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
| `suggestionsApi.ts` | Fixtures (with sample picker) or `POST /suggestions`, with a marked fallback to sample data | `WXT_SUGGESTIONS_MODE` |
| `autofill.ts` | Scan/fill the current tab (extension only) | — |

### Suggestions: contract and review rules

**Contract (settled):** `POST /suggestions` returns `{ "suggestions": [{ "id": "1", "suggestion": "...", "reason": "..." }] }`, per [`api-contracts.md`](backend/SAMproject/docs/general/api-contracts.md). **Verified against the backend handler:** `bedrock-pipeline/app.py` returns the model's JSON unchanged and doesn't check the shape, so [`parseSuggestions()`](frontend/types/suggestions.ts) is the only check. It rejects a non-object, a missing array, non-string fields, and blank or repeated ids; it accepts a numeric id as a string; it **drops any other field**, including label- or evidence-like ones, so the app never trusts a label from a live reply. `ai/contracts/analysis.schema.json` is stale and not connected to the API; [`types/analysis.ts`](frontend/types/analysis.ts) now only describes the AI team's labeled sample files.

**Live labels come from the backend guardrail, not the model.** The backend runs `ai/guardrails/classify.py` (`classify_live`) on every suggestion and adds `guardrail: { status, reasons, method }` (`api-contracts.md`). The card shows that label and, for Needs Confirmation or Unsupported, the reasons ("kubernetes is not in your resume"). Supported can be accepted directly. Needs Confirmation needs the "This is accurate" box. Unsupported can't be accepted until the user edits it, and the edit needs the box. `parseSuggestions()` keeps a `guardrail` only when it has the exact shape (a known status, string reasons, `method: "deterministic-span-check"`); anything else is dropped. **No label means "check before accepting".** A reply without `guardrail` (a backend deployed before it) says nothing about whether the resume supports a suggestion. So every unlabeled suggestion follows the Needs Confirmation rule: **Accept stays disabled until the user ticks "This is accurate. I really did this."** We chose this over treating unlabeled suggestions as Supported, because a missing label must never lower the safety bar: a model can overstate ("Led" for "Helped") or add a skill that isn't there. The sample `suggestions.json` includes both on purpose. An edit still needs the box, and an empty suggestion can't be accepted without the user's own text. Live cards have no requirement heading, no evidence and no highlighting; they show "Suggestion N", the suggestion, the reason and the label.

**Labeled samples** (`ai/fixtures/mock_responses/`, AI team) keep today's rules: Supported with highlighted evidence, Needs Confirmation, Unsupported (can't be accepted as written), Missing, and "unverifiable evidence becomes Needs Confirmation". Labels are only ever read from these bundled samples.

**Fallback:** in api mode, if the call fails for any reason except being cancelled (network, any error status, wrong shape, URL not set), the screen shows `fixtures/suggestions/suggestions.json` under **"Sample data, live suggestions unavailable"**, with the actual error and **Try live again**. A fallback is never stored, so the next visit retries live. Its decisions are kept under a separate "sample" key, and the Accepted summary warns "Sample data: … Don't paste them into it."

**Saved state:** the stored result records where it came from (`live` or `sample`) and is re-checked on load. Older formats, stored fallbacks and a "live" entry carrying labels are discarded and fetched again. Saved decisions are keyed by the request plus the suggestions, so a changed suggestion starts fresh. `restoreDecisions()` re-applies every accept rule, so a saved "accepted" without the box goes back to pending. The storage keys live in [`reviewSnapshot.ts`](frontend/features/suggestions/reviewSnapshot.ts), shared by the review screen and the web donut. Tests pin the key formats, because changing one orphans saved data.

## 8. Backend integration checklist

Priority: **P0** = needed to demo against a real backend; **P1** = needed before real users; **P2** = later. "Exists" means the route is defined in `backend/SAMproject` (verified in templates and `api-contracts.md`). **Deployment is UNVERIFIED** (Carter).

| Feature | Endpoint | Payload → response | Auth | Frontend today | Pri | What backend must do |
| --- | --- | --- | --- | --- | --- | --- |
| Sign-in | Cognito Hosted UI (`shared-template.yaml`) | Auth code + PKCE → ID token | — | Disabled stubs (web: redirect + PKCE; extension: placeholder) | P0 | Choose the extension approach. Register callback/logout URLs: **extension** `https://dgdmadlibgpinhfhppjdfgjgjpbiodpc.chromiumapp.org/` (pinned ID, below); **web** `http://localhost:5175/` (dev) and `https://<web host>/`. Share pool ID, client ID, domain; create a test user |
| **CORS for browser origins** | All three APIs (profile, resumes, suggestions) | — | — | — | **P0, in progress (Carter is adding it)** | **The web app calls the APIs from a normal web origin, so each `AWS::Serverless::Api` needs a `Cors` block allowing the web origin(s), the `Authorization` and `Content-Type` headers, and `GET, POST, PUT, PATCH, DELETE, OPTIONS`.** Extension pages with host permissions don't need it. The uploads bucket also needs CORS for the web origin (PUT/GET) |
| API URLs | Stack outputs | **Three separate APIs:** `ResumesApiUrl`, `ProfileApiUrl`, `SuggestionsApiUrl` | — | `.env.example` has placeholder slots (`WXT_RESUMES_API_URL`, `WXT_PROFILE_API_URL`, `WXT_SUGGESTIONS_API_URL`); real values go in `.env.local` only | P0 | Share deployed values |
| Host permissions (extension) | Manifest | execute-api, S3, amazoncognito hosts | — | localhost only | P0 | Confirm exact hosts/region |
| Resume routes | `GET /resumes`, `POST /resumes/upload-url`, `PATCH`/`DELETE /resumes/{id}`, `GET /resumes/{id}/download-url` (all exist) | see `api-contracts.md` | `Authorization: <ID token>`; locally `X-Local-User` | Real (local) + mock | P0 | Fill `UploadBucketName` in `samconfig.toml` |
| Profile read | `GET /profile` (exists) | → profile; 404 = none | Token | **Used by the profile gate** and autofill | P0 | — |
| **Create profile** | `POST /profile` (exists) | `{firstname, lastname, email, phoneNumber, age (13–120, int), year (freshman…graduate), major, websites? (http/https list)}` → 201; 409 if exists | Token | **UI built** (Create profile screen) | P0 | **`age` removal pending (backend).** The form keeps asking for it, with a note, until `POST /profile` stops requiring it. The frontend never sends a default age. Then remove the field and its check in `profileValidation.ts` |
| Update profile | `PUT /profile` (exists) | partial fields → profile | Token | Client only (no edit screen) | P2 | — |
| Delete my data | `DELETE /profile` (exists) | → `{message}`; 404 = nothing | Token | Used; returns to Create profile | P1 | Known gap: if S3 cleanup fails after the profile is deleted, files remain and a retry returns 404 |
| Suggestions | `POST /suggestions` (exists) | `{resumeText, jobDescription:{title, company?, text}, supportingContext?}` → `{suggestions:[{id, suggestion, reason, guardrail}]}` (**settled**, `api-contracts.md`; `guardrail` set by the backend) | Token | Mock; api mode validates the reply and falls back to marked sample data on failure | P0 | **Bedrock config pending:** deploy `PromptArn`, `BedrockModelResourceArns`, `GuardrailId`, `GuardrailVersion` (empty in `samconfig.toml`). Until then real calls fail. Make the console prompt return exactly the contract shape |
| Structured resume | **PROPOSED:** profile's `structuredJsonResume` (exists, always null) | — | Token | Parsed in browser only | P2 | Decide where structured resume data lives |

### Extension ID (for the Cognito callback)

The manifest `key` in [`wxt.config.ts`](frontend/wxt.config.ts) pins the extension ID, so every teammate's unpacked load has the same ID and the same callback URL:

- **Extension ID:** `dgdmadlibgpinhfhppjdfgjgjpbiodpc`
- **Callback / sign-out URL to register (extension):** `https://dgdmadlibgpinhfhppjdfgjgjpbiodpc.chromiumapp.org/` (what `chrome.identity.getRedirectURL()` returns for this ID)
- **Web dev callback URL:** `http://localhost:5175/`

**How the key was made:** a new RSA-2048 key pair generated with Node's `crypto.generateKeyPairSync`. The manifest holds the **public** key as base64 DER (SubjectPublicKeyInfo); it isn't a secret. The ID is the first 32 hex digits of the key's SHA-256, with `0–9a–f` mapped to `a–p`. The private key isn't in the repo, and loading unpacked never needs it. It's only needed to pack a `.crx` by hand. If it's lost, generate a new pair, update `key` and register the new URL.

**Scope:** `key` is added in every build except `--mode mock`, so `npm run build`, `npm run dev` and `npm run build:web` (no manifest) are covered, and the mock build keeps its own ID. **Verified** by loading both builds unpacked into Chrome 158 at once (`Extensions.loadUnpacked`): the default build got `dgdmadlibgpinhfhppjdfgjgjpbiodpc`, the mock build got a different ID, both service workers started, and neither popup logged an error.

**Teammates who loaded the default build before this change:** its ID changes once. Remove the old Matchob card in `chrome://extensions`, then **Load unpacked** again. Local test data in the old install (privacy acceptance, drafts) starts fresh. **Before a Chrome Web Store upload**, remove `key`: the store assigns its own.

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
- **Popup and side panel together (real Chrome, mock build), with both surfaces open at once:**
  - starting in the side panel: accepting the notice and creating a profile there moves the popup on live
  - the side panel follows the popup's step and typed job text, and the popup follows the side panel's step and context
  - **Open in side panel** keeps the step
  - both show the review from one stored analysis, and accepting in either updates the other
  - new job text replaces the stored analysis
  - **Autofill in side panel** lands on step 7, while the popup shows the hand-off card
  - Delete my data in the side panel sends both back to the notice
  - idle surfaces exchange no storage events
  - the preference applies and restores
- **Not automated:** the toolbar-icon click with the side panel preference, and a browser restart (§16).
- **Not run against the real `dev.py`** (no Docker on the test machine), Cognito or Bedrock.

### Known issues and limits
- **Accepting doesn't edit a resume.** The summary and copy are the hand-off.
- **Mock data stays in the browser** (IndexedDB) until Delete my data. Mock profiles are per browser and per extension install.
- **Web:** the step list stays visible on the Create profile screen, but steps don't open until a profile exists. Preview uses a new tab, so a pop-up blocker can stop it; the Vault then shows a generic "Could not open preview".
- **Autofill:** contact fields only. `activeTab` resets when the page changes. Cross-origin iframes aren't supported.
- Name and phone for autofill come from the profile only.
- Skills and sections are found by a simple heading rule (PROVISIONAL). DOCX files can't be parsed.
- **PDFs under the dev servers (fixed).** In dev, Vite's dependency pre-bundler turned `pdf.worker.min.mjs?url` into the worker's code instead of a URL, so every PDF failed with "couldn't read this PDF" (builds were fine). `optimizeDeps.exclude: ['pdfjs-dist']` in `wxt.config.ts` and `vite.web.config.ts` fixes it. **Verified** on `npm run dev:web` in headless Chrome: `alex.pdf` fails without the change and parses with it. Builds are byte-identical either way. **Not verified** inside the extension under `npm run dev` (the dev runner opens Chrome). If PDFs still fail there, test them with `npm run build`.
- The privacy notice text is a draft.
- **Popup and side panel:**
  - The popup closes when it loses focus, so "both open" only happens when you click the icon again while the side panel is open.
  - If both surfaces change the same thing at once, the last write wins: a draft field, or the set of decisions.
  - The side panel follows the popup's step, by design. Navigating in one moves the other.
- **Data team's `data/upload_s3.test.ts` has 7 failing tests** (same on `main`; it tests the old mock uploader).

### Demo script: extension (no backend), ~6 minutes
Setup: `npm run build:mock`, load `.output/chrome-mv3-mock/`, serve `demo-site/`, keep `data/fixtures/alex.pdf` handy.

1. Click the Matchob icon. The notice says **Demo mode**. Click **I understand and agree**.
2. **Create profile:** submit it empty to show the validation, then fill it in. Point out the age note.
3. **Get Started → Vault → Upload new:** upload `alex.pdf`, then click its name to open the preview tab.
4. **Next → Resume context:** contact, skills, sections.
5. **Next → Job description:** Next is disabled while the title is empty ("Add a job title to continue."). Type a title and paste the demo posting.
6. Click **Open in side panel** in the popup header. The side panel opens on **Job description**, with the posting you pasted.
7. Carry on in the side panel. **Next → Supporting context:** add a note.
8. **Next → Review.** Point out the **"Sample data, live suggestions unavailable"** notice.
   - **Live-shaped sample (default):** card 1 is **Supported** and can be accepted directly. Card 2 is **Needs Confirmation**: it says "Led" where the resume says "Helped", and the card lists both reasons. Cards 3 and 4 are **Unsupported** (Kubernetes and Terraform aren't in the resume): Accept stays disabled until you edit them.
   - **Labeled sample:** pick **Full analysis** in the Sample picker (or build with `WXT_MOCK_SCENARIO=full_analysis`, §3):
     - Supported: shows the highlighted evidence; accept it.
     - Needs Confirmation: tick "accurate", then accept.
     - Unsupported: blocked; edit out "Kubernetes", tick the box, accept.
     - Missing: dismiss it.
   - The Accepted suggestions summary updates, with its sample-data warning; click **Copy all**.
9. Click the Matchob icon to open the popup next to the side panel. It's on Review with the same decisions. Accept something in one and watch the other update.
10. Switch to the demo job tab. In the side panel, **Next → Auto-fill review**:
    - Confirm your details.
    - Click **Scan this page** (28 fields, sensitive ones left alone).
    - Click **Fill**.
11. Optional, on the landing step: set **Open Matchob in → Side panel**. The toolbar icon now opens the side panel. Set it back to **Popup** afterwards.
12. Landing step → **Privacy & your data → Delete my data**. Both surfaces go back to the notice, then Create profile.

### Demo script: web, ~4 minutes
Setup: `npm run build:web && npm run preview:web`, or deploy `.output/web/`. Open it in a fresh browser profile.

Run steps 1–5, 7, 8 and 12 from the extension script. Step 5: Next stays disabled until the job title has text. There's no side panel or "Open Matchob in" setting on the web. Also show:
- the step list on the left
- reloading the page on Review, which keeps the decisions
- the **Auto-fill review** step, which explains that autofill needs the extension

## 10. Integration notes for other teams

### AI (Noah, Duy, Javier)
- **The API reply carries one guardrail label per suggestion** (`{suggestions:[{id, suggestion, reason, guardrail}]}`, `api-contracts.md`) but no requirements or evidence ranges. A reply without `guardrail` is treated as needing confirmation (§7). `ai/contracts/analysis.schema.json` isn't connected to the API.
- [`types/analysis.ts`](frontend/types/analysis.ts) still reads your labeled samples in `ai/fixtures/mock_responses/` for the demo's label states. If you change those files, run `npm test` in `frontend/`.
- Review rules for labeled samples ([`reviewLogic.ts`](frontend/features/suggestions/reviewLogic.ts)). *Please confirm these:*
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
- `data/autofillEngine.ts` has one type assertion added for the frontend's stricter tsconfig (no behavior change; your 88 tests pass). *Please review.*
- [`types/resumeData.ts`](frontend/types/resumeData.ts) is PROVISIONAL.

### Cloud / backend (Carter, Tommy)
- See §8: sign-in and callback URLs, **CORS for the web origin (P0)**, URLs, Bedrock settings, profile fields and the age question.

## 11. Make a frontend change

1. **Browser features** (storage, tabs, clipboard, auth): add them to the `Platform` interface and implement both `platform/extension.ts` and `platform/web.ts`. Never import `wxt/browser` elsewhere.
2. **Component:** typed props, named export. `Button` spreads props after its own `className`, so don't pass `className` to it. Style it with the tokens in `styles/theme.css` (§17), never raw colors.
3. **New screen in the flow:** add it to `stepsFor()` in [`ExtensionFlowApp.tsx`](frontend/features/flow/ExtensionFlowApp.tsx), to `steps` in [`web/WebApp.tsx`](frontend/web/WebApp.tsx), and a label in [`flow.ts`](frontend/utils/flow.ts), in the same order.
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
| `npm run check` | `tsc --noEmit` (also checks the imported `data/` files, both platform implementations and `tests/`) |
| `npm test` | Vitest checks in `tests/`: suggestions contract, review rules (no-label and labeled), saved-state bypass attempts, fallback, card and notice rendering. Use `npm test`, not `npx vitest`: `scripts/run-tests.mjs` fixes a Windows drive-letter problem (§15) |
| `npm run check:output` | Underscore-name check on `.output/chrome-mv3` alone |

Dependencies added on this branch, each pinned to a version that was already present:
- `pdfjs-dist` 6.4.299 and `dom-accessibility-api` 0.7.1: the versions `data/` locks.
- `@vitejs/plugin-react` 6.1.2 (dev): the version WXT's React module already installs.
- `vitest` 5.0.5 (dev): the version `data/` locks. Test runner only; it adds packages to the lockfile but changes no existing version. **Verified:** from a clean `npm ci`, `build`, `build:mock` and `build:web` produce byte-identical output with and without it (71 files compared).

## 13. Questions for the team

- **Age field (backend, Carter/Tommy):** decided: it goes. **Removal pending in the backend.** Until `POST /profile` stops requiring it, the form asks for it with a note and never sends a default.
- **Sign-in:** Cognito Hosted UI with `chrome.identity` for the extension (no new packages, per `INTEGRATION_NEXT_STEPS.md`) or Amplify? The web stub uses a Hosted UI redirect. Callback URLs to register: `https://dgdmadlibgpinhfhppjdfgjgjpbiodpc.chromiumapp.org/` and `http://localhost:5175/` (§8). (Carter)
- **CORS:** Carter is adding it. Which web origins will the web app be served from? `http://localhost:5175` for dev. (Carter)
- ~~`/suggestions` response shape~~ **Settled:** `api-contracts.md`, `{suggestions:[{id, suggestion, reason, guardrail}]}` (§7). Still pending: the Bedrock config deploy (Carter).
- **Web hosting:** S3 + CloudFront or Amplify Hosting? (Carter)
- **Data team's resume JSON**, and where it's stored (`structuredJsonResume`?).
- **Privacy notice wording:** team review before real users.
- ~~"Open Matchob in" preference~~ **Decided: kept.** The manual checks in §16 passed (open, close, switch back, survives a Chrome restart).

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
| Toolbar icon opens the side panel, but you want the popup | Landing step → **Open Matchob in → Popup**. Or remove `matchob.openIn` from the extension's `chrome.storage.local` and reload the extension |
| "Open in side panel" does nothing | It must be clicked directly: Chrome only opens the side panel from a user click. Needs Chrome 116+ |
| Popup and side panel disagree | Only while one is mid-edit; they settle on the last write. Reopen either one to reload the shared state |
| Every test file fails with "Vitest failed to find the current suite" | You ran `npx vitest` from a terminal that reports the folder as `c:\…` (lowercase drive; VS Code on Windows), so Vitest loads itself twice. Use `npm test` |
| Review shows "Sample data, live suggestions unavailable" in api mode | The live call failed; the notice names the reason. Expected until the Bedrock config is deployed. **Try live again** retries |
| Mock review doesn't start on the sample set in `WXT_MOCK_SCENARIO` | A sample picked earlier in the **Sample** picker wins. Pick **Default** |

## 16. Manual checks (can't be automated headless)

Use a normal (not headless) Chrome window. Build with `npm run build` (or `build:mock`) and load the output with **Load unpacked**.

**A. Toolbar icon with the side panel preference**
1. Click the Matchob icon. The **popup** opens: the default is Popup.
2. In the popup, accept the notice and create a profile if asked. On the landing step, set **Open Matchob in → Side panel**. You should see "Saved. Clicking the Matchob icon now opens the side panel."
3. Click somewhere else to close the popup, then click the Matchob icon again. **Expected:** the side panel opens on the step you were on, and no popup appears. Click the icon again: **expected:** the side panel closes (`openPanelOnActionClick` toggles it).
4. In the side panel, on the landing step, set **Open Matchob in → Popup**. Click the icon. **Expected:** the popup opens again.

**B. Preference survives a browser restart**
1. Set **Open Matchob in → Side panel** as in A.
2. Quit Chrome completely (all windows), then start it again.
3. Click the Matchob icon. **Expected:** the side panel opens. The background worker reapplies the preference at startup (`runtime.onStartup`), so this should hold even if Chrome drops `action.setPopup` on restart.
4. Optional: in `chrome://extensions`, click **service worker** on the Matchob card and run `await chrome.action.getPopup({})`. **Expected:** `""`. Then run `(await chrome.sidePanel.getPanelBehavior()).openPanelOnActionClick`. **Expected:** `true`.
5. Set the preference back to **Popup**.

**Result:** A and B passed (the Frontend Lead tested open, close, switch back, and surviving a Chrome restart), so the preference stays. Re-run them if `background.ts` or `surfacePreference.ts` changes.

**C. Popup → side panel at the same step** (also automated; worth seeing once)
1. In the popup, go to **Job description** and type a title.
2. Click **Open in side panel**. **Expected:** the popup closes, and the side panel opens on "Job description · 4 of 7" with your title.

## 17. Theme and design tokens

One theme for the web app, popup and side panel: FSU **Garnet `#782F40`** and **Gold `#CEB888`**, with white, near-black and soft tints. All tokens are CSS custom properties in [`frontend/styles/theme.css`](frontend/styles/theme.css). [`styles/components.css`](frontend/styles/components.css) imports it, and every surface loads that file (popup and side panel through `entrypoints/popup/style.css`, web through `web/main.tsx`). There are no web fonts, UI kits or icon packages: system font stacks, inline SVG and plain CSS only.

### Tokens

| Group | Tokens | Notes |
| --- | --- | --- |
| Palette | `--garnet`, `--garnet-500/700/800/900`, `--garnet-50/100`, `--gold`, `--gold-300/100/50`, `--near-black`, `--white` | Fixed in both themes. Use the semantic tokens below in components |
| Surfaces | `--surface` (cards), `--surface-page`, `--surface-sunken` (wells, confirm rows), `--surface-raised` (menus, dialogs), `--line`, `--line-strong` | Redefined for dark mode |
| Text | `--ink`, `--ink-2` (secondary), `--ink-3` (captions) | All pass AA on every surface |
| Accent | `--accent` (links, eyebrows, active states), `--accent-hover`, `--accent-tint`, `--accent-tint-strong`, `--on-accent`, `--primary-bg`, `--primary-bg-hover` | Garnet in light mode; light garnet text and `--garnet-500` buttons in dark mode |
| Status | `--success`, `--warning`, `--danger`, `--neutral`, each with `-bg` and `-line` | Review labels: Supported = success, Needs Confirmation / Check before accepting = warning, Unsupported = danger, Missing = neutral |
| Highlight | `--mark-bg`, `--mark-ink` | Evidence highlighting (gold tint, garnet text) |
| Gradients | `--grad-hero` (web landing), `--grad-band` (popup/side panel header), `--glow-gold` | |
| Spacing | `--space-1` … `--space-9` | 4, 8, 12, 16, 20, 24, 32, 48, 72 px |
| Radii | `--radius-sm` 8, `--radius-md` 12, `--radius-lg` 16, `--radius-xl` 24, `--radius-pill` | Large cards 16–24; controls are pills |
| Shadows | `--shadow-1` … `--shadow-3` | Soft, layered, warm |
| Type | `--font-sans` (system), `--font-serif` (`ui-serif, Georgia, serif`), `--text-xs` … `--text-3xl`, `--leading`, `--leading-tight` | `.serif-accent` gives the italic serif accent word in headlines |
| Focus | `--focus` (garnet in light, gold in dark), `--focus-ring` | Every interactive element has a visible `:focus-visible` outline |
| Motion | `--ease`, `--dur-fast`, `--dur` | `prefers-reduced-motion: reduce` turns animations and transitions off |

### Using them

- **Colors:** use semantic tokens (`var(--surface)`, `var(--ink-2)`, `var(--accent)`), never hex values, so dark mode works by redefining tokens. The only fixed colors in components are white text on garnet and the delete button's red (`#a43b2f`, white text 6.5:1 in both themes).
- **Gold is never text on a light background** (1.94:1, fails). On light surfaces, text and links use `--accent` (garnet). Use gold for accents, rules, glows, the mark, and text on garnet or near-black only.
- **Shared classes** in `components.css`: `.button` (primary pill) and `.button-secondary` (outline pill), with hover, focus and disabled states; `.card`; `.notice`, `.notice--warn` and `.notice--danger`; `.step-progress` (React: `components/StepProgress.tsx`); form fields (inputs, selects and textareas inside the existing form classes get the shared look, `aria-invalid="true"` shows the error state); `.serif-accent`; `.eyebrow`.
- **Review labels never rely on color alone.** Each kind has its own icon ([`KindIcon.tsx`](frontend/features/suggestions/KindIcon.tsx): check, exclamation, slashed circle, dash, question mark), its text label, and its color. The blocked reason sits directly above Accept / Edit / Reject.
- **Popup and side panel** share [`AppLayout`](frontend/components/AppLayout.tsx): a slim `--grad-band` header (mark, name, step progress, Open in side panel, theme toggle) over a light content area. The popup is 360px wide with no horizontal scroll. The side panel is fluid, with content capped at 600px.
- **Dark mode:** the existing theme toggle sets `data-theme="dark"` on `<html>`; `theme.css` redefines the semantic tokens under `:root[data-theme='dark']`.

### Contrast (WCAG 2.x, computed)

| Text | Background | Ratio | Use | Result |
| --- | --- | --- | --- | --- |
| `#ffffff` | `#782f40` | 9.21:1 | White on garnet: primary buttons, header band | pass (≥4.5) |
| `#782f40` | `#ffffff` | 9.21:1 | Garnet (--accent) text on white | pass (≥4.5) |
| `#782f40` | `#faf7f5` | 8.64:1 | Garnet text on --surface-page | pass (≥4.5) |
| `#ceb888` | `#782f40` | 4.75:1 | Gold on garnet: header accents | pass (≥4.5) |
| `#ceb888` | `#1a1014` | 9.61:1 | Gold on near-black: hero accent word | pass (≥4.5) |
| `#2a0f18` | `#ceb888` | 9.18:1 | --garnet-900 on gold: hero primary button, Open in side panel | pass (≥4.5) |
| `#1d1418` | `#ffffff` | 18.02:1 | --ink on white | pass (≥4.5) |
| `#4f4347` | `#ffffff` | 9.43:1 | --ink-2 on white | pass (≥4.5) |
| `#685b60` | `#ffffff` | 6.45:1 | --ink-3 on white | pass (≥4.5) |
| `#685b60` | `#f4eeeb` | 5.62:1 | --ink-3 on --surface-sunken | pass (≥4.5) |
| `#2f6b3a` | `#e9f3eb` | 5.63:1 | --success on --success-bg (Supported badge) | pass (≥4.5) |
| `#7a4f00` | `#fbf1dc` | 6.35:1 | --warning on --warning-bg (Needs Confirmation, Check before accepting, sample notice) | pass (≥4.5) |
| `#a43b2f` | `#fbe9e6` | 5.52:1 | --danger on --danger-bg (Unsupported badge) | pass (≥4.5) |
| `#a43b2f` | `#ffffff` | 6.47:1 | --danger text on white (blocked reason, errors) | pass (≥4.5) |
| `#4f4a44` | `#efeae6` | 7.34:1 | --neutral on --neutral-bg (Missing badge) | pass (≥4.5) |
| `#782f40` | `#f3e4c4` | 7.33:1 | --mark-ink on --mark-bg (highlighted evidence) | pass (≥4.5) |
| `#ffffff` | `#a43b2f` | 6.47:1 | White on the delete button | pass (≥4.5) |
| `#f6f1ee` | `#1c1517` | 16.03:1 | Dark: --ink on --surface | pass (≥4.5) |
| `#b0a4a0` | `#120d0f` | 7.95:1 | Dark: --ink-3 on --surface-page | pass (≥4.5) |
| `#e8aebb` | `#1c1517` | 9.58:1 | Dark: --accent on --surface | pass (≥4.5) |
| `#ffffff` | `#9a4258` | 6.37:1 | Dark: white on --primary-bg | pass (≥4.5) |
| `#f0c46a` | `#1c1517` | 10.96:1 | Dark: --warning on --surface | pass (≥4.5) |
| `#ffa294` | `#1c1517` | 9.28:1 | Dark: --danger on --surface | pass (≥4.5) |
| `#ceb888` | `#ffffff` | 1.94:1 | Gold text on white (NOT USED) | **FAIL** (<4.5) |

Focus outlines (non-text, need 3:1): garnet on white 9.21:1, gold on the garnet band 4.75:1, gold on dark surfaces 9.27:1.

### Checks for a visual change

- `npm run check`, `npm test`, `npm run build`, `npm run build:mock`, `npm run build:web`.
- Look at the popup at 360px, the side panel at about 300px and 900px, and the web app at phone, tablet and desktop widths, with no horizontal scroll. The redesign was checked this way with a headless-Chrome screenshot and overflow script, which isn't in the repo.

