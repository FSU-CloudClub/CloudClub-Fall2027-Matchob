# Sample suggestions (live shape)

Sample data in the exact shape `POST /suggestions` returns
(`backend/SAMproject/docs/general/api-contracts.md`):
`{ "suggestions": [{ "id", "suggestion", "reason", "guardrail": { "status", "reasons", "method" } }] }`.
No requirements, no evidence ranges. The files carry no comments so they stay byte-for-byte like a real reply.

| File | Used for |
| --- | --- |
| `suggestions.json` | Mock mode default (`WXT_MOCK_SCENARIO=suggestions`), and the fallback when a live call fails |
| `suggestions_empty.json` | A reply with no suggestions |

They're written against the Alex Rivera resume and Contoso posting in
`ai/fixtures/mock_responses/full_analysis.json`. Suggestions 2 and 3 overstate the resume
on purpose ("Led" instead of "Helped", and Kubernetes). A real reply can do the same.

The `guardrail` labels are real output, not hand-written: `classify_live()` from
`ai/guardrails/classify.py` run on each suggestion against that resume. `ai/tests/test_classify.py`
(`TestFrontendFixtureLabels`) fails if a label here drifts from what the guardrail gives. After
changing the guardrail, regenerate the labels rather than editing them by hand.

The labeled samples (Supported / Needs Confirmation / Unsupported / Missing, with evidence
ranges) stay in `ai/fixtures/mock_responses/`. That folder belongs to the AI team.
