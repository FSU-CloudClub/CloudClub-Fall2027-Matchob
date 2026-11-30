# Sample suggestions (new shape)

Sample data in the exact shape `POST /suggestions` returns
(`backend/SAMproject/docs/general/api-contracts.md`): `{ "suggestions": [{ "id", "suggestion", "reason" }] }`.
No labels, no evidence. The files carry no comments so they stay byte-for-byte like a real reply.

| File | Used for |
| --- | --- |
| `suggestions.json` | Mock mode default (`WXT_MOCK_SCENARIO=suggestions`), and the fallback when a live call fails |
| `suggestions_empty.json` | A reply with no suggestions |

They're written against the Alex Rivera resume and Contoso posting in
`ai/fixtures/mock_responses/full_analysis.json`. Suggestions 2 and 3 overstate the resume
on purpose ("Led" instead of "Helped", and Kubernetes). A real reply can do the same, and that's
why the review screen asks the user to confirm every unlabeled suggestion.

The labeled samples (Supported / Needs Confirmation / Unsupported / Missing, with evidence
ranges) stay in `ai/fixtures/mock_responses/`. That folder belongs to the AI team. Real replies
don't have those labels.
