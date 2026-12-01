# API Contracts

## Every request

- **Header:** `Authorization: <Cognito ID token>`. Locally, send `X-Local-User: <any-id>` instead.
- **Never send `userId`.** The backend takes it from the token, so users can't act as someone else.
- **Errors are always `{ "error": "<message>" }`.** Act on the status code, not the message.

| Status | Why |
|---|---|
| `400` | Invalid resume ID, or bad body: invalid JSON, missing, wrong-type or unknown field |
| `401` | Missing or invalid token |
| `404` | It doesn't exist, or it belongs to another user |
| `409` | It already exists |
| `422` | The AI guardrail blocked the request |
| `500` | Server error |
| `502` | The AI returned something that isn't a JSON object |
| `503` | The AI is busy or unavailable, including connection failures. Try again in a few seconds |
| `504` | The AI took too long |

When deployed, a bad token is rejected by API Gateway before the Lambda runs, so that `401` body is `{ "message": "Unauthorized" }` instead.

---

## Profile

### Profile object

| Field | Type | Who sets it | Rules |
|---|---|---|---|
| `userId` | string | Backend | From the token |
| `firstname` | string | Frontend | Required, non-empty |
| `lastname` | string | Frontend | Required, non-empty |
| `email` | string | Frontend | Required, valid email |
| `phoneNumber` | string | Frontend | Required. A string so country codes and leading zeros survive |
| `year` | string | Frontend | Required: `freshman`, `sophomore`, `junior`, `senior` or `graduate` |
| `major` | string | Frontend | Required, non-empty |
| `websites` | string[] | Frontend | Optional, defaults to `[]`. Each must start with `http://` or `https://` |
| `resumes` | object | Backend | Resume metadata, keyed by resume ID and managed by the resume endpoints. Starts as `{}`. Metadata is added before upload; failed uploads or S3 cleanup can leave metadata and files out of sync |
| `structuredJsonResume` | object \| null | Backend | Filled in by resume parsing. `null` until then |

What `resumes` looks like on the profile:

```json
"resumes": {
  "3f6c1b2e-...": {
    "s3Key": "users/a1b2c3d4-.../resumes/3f6c1b2e-....pdf",
    "name": "SWE Resume.pdf",
    "tags": ["software"],
    "contentType": "application/pdf",
    "uploadedAt": "2026-10-22T14:03:00Z"
  }
}
```

- **A map, not a list:** rename, tag and delete can update `resumes.<id>` directly, without searching a list or overwriting a concurrent edit.
- **`s3Key`, not a URL:** S3 links expire after minutes. The key is the permanent pointer, and the backend signs a fresh link from it when one is needed.
- **Size limit:** a DynamoDB item is limited to 400 KB, so keep large data like full resume text out of it.

### `GET /profile`

**Send:** nothing

| Status | Returns | Why |
|---|---|---|
| `200` | Profile object | |
| `404` | error | No profile yet. Send the user to create one |

### `POST /profile`

**Send:** every required field. `websites` is optional.

```json
{
  "firstname": "Sarah",
  "lastname": "Lee",
  "email": "sarah@fsu.edu",
  "phoneNumber": "+18505551234",
  "year": "junior",
  "major": "Computer Science",
  "websites": ["https://github.com/sarahlee"]
}
```

| Status | Returns | Why |
|---|---|---|
| `201` | Profile object | Created |
| `400` | error | A required field is missing or invalid, or a backend-only field was sent |
| `409` | error | The user already has a profile. Use `PUT` |

### `PUT /profile`

**Send:** only the fields you're changing. The rest stay the same.

```json
{ "major": "Data Science" }
```

| Status | Returns | Why |
|---|---|---|
| `200` | The full profile object | So the frontend doesn't have to merge changes itself |
| `400` | error | Empty body, invalid field, or a backend-only field was sent |
| `404` | error | No profile yet. Use `POST` |

### `DELETE /profile`

**Send:** nothing

| Status | Returns | Why |
|---|---|---|
| `200` | `{ "message": "Profile deleted" }` | |
| `404` | error | Nothing to delete |
| `500` | error | Profile deletion failed, or the profile was deleted but S3 cleanup failed |

The backend deletes the profile first, then attempts to delete its stored resume files from S3. If any S3 cleanup fails, it returns `500` without restoring the profile; some files may remain. Retrying after the profile is gone returns `404` and does not retry that cleanup.

---

## Resumes

Resumes live in the profile's `resumes` map, and the files live in S3. These endpoints match `ResumeApi` in `frontend/services/resumeApi.ts`. Each one needs an existing profile, or it returns `404`.

### Resume object

This is what the resume endpoints return. It's the [stored resume](#profile-object) plus its `id` and a fresh `downloadUrl`, without the internal `s3Key`. It extends the `Resume` type in `frontend/types/index.ts`.

```json
{
  "id": "3f6c1b2e-...",
  "name": "SWE Resume.pdf",
  "tags": ["software"],
  "contentType": "application/pdf",
  "uploadedAt": "2026-10-22T14:03:00Z",
  "downloadUrl": "https://...",
  "expiresIn": 300
}
```

| Field | Rules |
|---|---|
| `id` | Set by the backend |
| `name` | 1–100 characters. Starts as the file name |
| `tags` | Up to 10, each 1–30 characters. Starts as `[]` |
| `contentType` | Set from the upload |
| `uploadedAt` | Set by the backend. ISO 8601 UTC |
| `downloadUrl` | A temporary link, signed for each response, so files are never public |
| `expiresIn` | Seconds until `downloadUrl` stops working. Fetch again after that |

Files must be PDF or DOCX, 5 MB at most. The frontend checks the size, because an S3 upload link can't.

### `GET /resumes`

**Send:** nothing

| Status | Returns | Why |
|---|---|---|
| `200` | Resume object[], newest first | Everything the resume page needs, links included, in one request. `[]` if the user has none |
| `404` | error | No profile yet |

### `POST /resumes/upload-url`

Generates the presigned **upload** link and adds the resume to the profile.

**Send:**
```json
{ "fileName": "SWE Resume.pdf", "contentType": "application/pdf" }
```

| Status | Returns | Why |
|---|---|---|
| `201` | `{ "resumeId": "...", "uploadUrl": "https://..." }` | The file goes straight to S3, so large files don't pass through the API |
| `400` | error | Missing field, or the file type isn't PDF or DOCX |
| `404` | error | No profile yet |

Then upload the file: `PUT` the bytes to `uploadUrl` with the same `Content-Type`, and no `Authorization` header. The link expires after 5 minutes.

```ts
const { uploadUrl } = await resumeApi.getUploadUrl(file.name, file.type);
await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
```

### `PATCH /resumes/{id}`

**Send:** `name`, `tags` or both. `tags` replaces the whole list.
```json
{ "name": "SWE Resume - Fall", "tags": ["software", "internship"] }
```

| Status | Returns | Why |
|---|---|---|
| `200` | The full resume object | |
| `400` | error | Empty body or an invalid field |
| `404` | error | Not found, or not this user's |

### `DELETE /resumes/{id}`

**Send:** nothing

| Status | Returns | Why |
|---|---|---|
| `200` | `{ "message": "Resume deleted" }` | Removes the metadata from `resumes` and attempts to delete the S3 file |
| `400` | error | Invalid ID: must be 1–128 ASCII letters, digits, underscores or hyphens |
| `404` | error | Not found, or not this user's |

S3 deletion is best effort: if it fails, the backend logs the failure and still returns `200`. The metadata stays deleted, but the file may remain in S3. Retrying returns `404` and does not retry S3 cleanup.

### `GET /resumes/{id}/download-url`

Generates a fresh presigned **download** link for one resume. Use it when a link from `GET /resumes` has expired, so the whole list doesn't have to be fetched again.

**Send:** nothing

| Status | Returns | Why |
|---|---|---|
| `200` | `{ "downloadUrl": "https://...", "expiresIn": 300 }` | `expiresIn` is in seconds |
| `400` | error | Invalid ID: must be 1–128 ASCII letters, digits, underscores or hyphens |
| `404` | error | Not found, or not this user's |

---

## Suggestions

The frontend parses the resume the user picked for this application into plain text. It then sends that text, the job description and any supporting context here. The backend passes them to a prompt that's set up ahead of time in the Bedrock console, with its model, system prompt, output format and guardrail. It then runs the deterministic guardrail (`ai/guardrails/classify.py`) on every suggestion and adds a `guardrail` label to it. Apart from that label, it returns the model's JSON unchanged. Nothing is saved.

### `POST /suggestions`

**Send:** `jobDescription` matches the `JobDescription` type in `frontend/types/index.ts`.
```json
{
  "resumeText": "Sarah Lee\nComputer Science, FSU...",
  "jobDescription": {
    "title": "Software Engineering Intern",
    "company": "Acme",
    "text": "We're looking for..."
  },
  "supportingContext": "I want to highlight my cloud club projects."
}
```

| Field | Rules |
|---|---|
| `resumeText` | Required, 1–20,000 characters |
| `jobDescription.title` | Required, 1–200 characters |
| `jobDescription.company` | Optional, 1–200 characters |
| `jobDescription.text` | Required, 1–20,000 characters |
| `supportingContext` | Optional, 1–2,000 characters. What the user wants to highlight, from the supporting context screen |

The limits keep calls fast and cheap. Longer inputs take longer to process, which brings the 29-second limit below closer.

| Status | Returns | Why |
|---|---|---|
| `200` | The model's JSON object, with a `guardrail` label added to each suggestion | |
| `400` | error | Missing, empty, too long or unknown field |
| `422` | error | The guardrail blocked the input or the output |
| `502` | error | The model's reply wasn't a JSON object |
| `503` | error | Bedrock throttled the call, the service is unavailable, or the connection failed. Retry after a few seconds |
| `504` | error | No answer within the time limit. Safe to retry |

**The model sets `id`, `suggestion` and `reason`. The backend sets `guardrail`.** The prompt must return `id`, `suggestion` and `reason` for each item. The backend adds `guardrail`. Each item is the `Suggestion` type in `frontend/types/suggestions.ts`:

```json
{
  "suggestions": [
    {
      "id": "1",
      "suggestion": "Built a Python ETL pipeline that processed 2 million rows a day.",
      "reason": "The posting asks for data pipeline experience.",
      "guardrail": {
        "status": "supported",
        "reasons": [],
        "method": "deterministic-span-check"
      }
    },
    {
      "id": "2",
      "suggestion": "Led a team of 8 engineers building Kubernetes tooling.",
      "reason": "The posting asks for leadership.",
      "guardrail": {
        "status": "unsupported",
        "reasons": ["8 is not in your resume", "kubernetes is not in your resume"],
        "method": "deterministic-span-check"
      }
    }
  ]
}
```

| Field | Set by | Rules |
|---|---|---|
| `id` | Model | String, unique within the response. The model numbers them `"1"`, `"2"`, ... |
| `suggestion` | Model | String. The change to make |
| `reason` | Model | String. Why it fits this job |
| `guardrail.status` | Backend | `supported`, `needs_confirmation` or `unsupported` |
| `guardrail.reasons` | Backend | Strings. Why the status isn't `supported`. Empty when it is |
| `guardrail.method` | Backend | Always `deterministic-span-check` |

#### How `guardrail` is decided

The label comes from rules in `ai/guardrails/classify.py`, not from the model. The model never labels its own work: if its reply contains a `guardrail` or `status` key, the backend deletes it before adding its own.

| Status | Meaning | What the extension allows |
|---|---|---|
| `supported` | An unchanged complete resume line passes the claim checks (ignoring only whitespace and a leading list marker) | Accept |
| `needs_confirmation` | Something is only in `supportingContext`, is only in the Skills list, is reworded beyond the resume, or the check itself failed | Accept after the user ticks "This is accurate" |
| `unsupported` | Something is in neither `resumeText` nor `supportingContext` | No Accept until the user edits it |

Limits to say out loud:

- The live reply does not identify its source bullet. Claim rules still detect known inventions against the resume/context, but word overlap never proves that a rewrite preserves meaning. Every otherwise-passing changed sentence is `needs_confirmation` until source-bullet verification is available.
- This deliberately asks for confirmation on honest rewordings too. Supported is reserved for unchanged complete lines; it is not a claim that the system can prove arbitrary paraphrases correct.
- If the check crashes on an item, that item is labeled `needs_confirmation`, never `supported`, and the Lambda logs the error type.

If the prompt's format changes, update this example and the `Suggestion` type in the same PR.

**Time limit:** API Gateway ends any request after 29 seconds and returns its own `504` with the body `{ "message": "Endpoint request timed out" }`. The backend stops waiting on Bedrock before that, so it normally sends the `504` itself, as `{ "error": ... }`. Treat a `504` as retryable either way.

---

New to a term? See the [glossary](glossary.md).
