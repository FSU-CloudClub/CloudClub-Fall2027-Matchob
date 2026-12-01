"""Helpers used only by the suggestions Lambda. Design: docs/bedrock-pipeline/helpers.md."""

import json
import os
import re

import boto3
from botocore.config import Config
from matchob_common.validators import REQUIRED, str_length, validate_fields

# The deterministic guardrail from ai/guardrails, shipped in GuardrailsLayer
# (templates/bedrock-template.yaml builds it with ai/Makefile).
from ai.guardrails.classify import classify_live

# IDs from the Bedrock console, passed in by the template. See docs/bedrock-pipeline/README.md.
PROMPT_ARN = os.environ["PROMPT_ARN"]
GUARDRAIL_ID = os.environ["GUARDRAIL_ID"]
GUARDRAIL_VERSION = os.environ["GUARDRAIL_VERSION"]

# Console {{variable}} -> where its value comes from in the validated fields.
# The console prompt must use exactly these names.
PROMPT_VARIABLES = {
    "resume": lambda f: f["resumeText"],
    "job_title": lambda f: f["jobDescription"]["title"],
    "company": lambda f: f["jobDescription"]["company"] or "",
    "job_description": lambda f: f["jobDescription"]["text"],
    "supporting_context": lambda f: f["supportingContext"] or "",
}

BLOCKED_STOP_REASONS = {"guardrail_intervened", "content_filtered"}

# Bedrock ClientError code -> status. Any other code is a 500.
ERROR_STATUS = {
    "ThrottlingException": 503,
    "ServiceUnavailableException": 503,
    "ModelTimeoutException": 504,
}

# Gives up before the Lambda's 28 s timeout and API Gateway's 29 s. No retries: one retry
# of a slow call would pass 29 s, so the client retries on 503/504 instead.
bedrock = boto3.client(
    "bedrock-runtime",
    config=Config(read_timeout=25, connect_timeout=5, retries={"total_max_attempts": 1}),
)


# Field specs for validate_fields. Anything else, at either level, is rejected.
JOB_DESCRIPTION_FIELDS = {
    "title": (REQUIRED, str_length(1, 200)),
    "company": (None, str_length(1, 200)),
    "text": (REQUIRED, str_length(1, 20000)),
}


def job_description(value):
    """Return the validated job description object, or raise ValueError."""
    if not isinstance(value, dict):
        raise ValueError("must be an object with title and text")
    fields, error = validate_fields(value, JOB_DESCRIPTION_FIELDS, partial=False)
    if error:
        raise ValueError(error)
    return fields


SUGGESTION_FIELDS = {
    "resumeText": (REQUIRED, str_length(1, 20000)),
    "jobDescription": (REQUIRED, job_description),
    "supportingContext": (None, str_length(1, 2000)),
}


def prompt_variables(fields):
    """Return converse's promptVariables. Every variable is sent, "" for a missing optional field."""
    return {name: {"text": build(fields)} for name, build in PROMPT_VARIABLES.items()}


def call_bedrock(variables):
    """Run the console prompt with its guardrail and return the raw converse response."""
    return bedrock.converse(
        modelId=PROMPT_ARN,
        promptVariables=variables,
        guardrailConfig={"guardrailIdentifier": GUARDRAIL_ID, "guardrailVersion": GUARDRAIL_VERSION},
    )


def was_blocked(response):
    """Return True if the guardrail or a content filter stopped the reply."""
    return response.get("stopReason") in BLOCKED_STOP_REASONS


def parse_reply(response):
    """Return the model's reply as a dict, or None if it isn't a JSON object."""
    content = response.get("output", {}).get("message", {}).get("content", [])
    text = "".join(block.get("text", "") for block in content).strip()
    fenced = re.fullmatch(r"```(?:json)?\s*(.*?)\s*```", text, re.DOTALL)
    if fenced:
        text = fenced.group(1)
    try:
        reply = json.loads(text)
    except ValueError:
        return None
    return reply if isinstance(reply, dict) else None


# The only labels the guardrail gives. Anything else is never sent to the client.
GUARDRAIL_STATUSES = {"supported", "needs_confirmation", "unsupported"}
GUARDRAIL_METHOD = "deterministic-span-check"


def check_suggestion(suggestion, resume_text, supporting_context):
    """Return the guardrail label for one suggestion's text.

    The label comes from ai/guardrails/classify.py (classify_live): rules, not the model. Every number, tool,
    title, time unit and result word in the suggestion must appear in the resume (supported),
    only in the user's supporting context (needs_confirmation) or nowhere (unsupported).
    A crash in the check never passes a suggestion: it falls back to needs_confirmation.
    """
    text = suggestion if isinstance(suggestion, str) else ""
    try:
        result = classify_live(text, resume_text, supporting_context)
    except Exception as error:  # noqa: BLE001: any failure must still label the item
        return {"status": "needs_confirmation", "reasons": ["Matchob couldn't check this one"],
                "method": GUARDRAIL_METHOD, "error_type": type(error).__name__}
    status = result.get("status")
    if status not in GUARDRAIL_STATUSES:
        status = "needs_confirmation"
    reasons = [r for r in result.get("reasons", []) if isinstance(r, str)]
    return {"status": status, "reasons": reasons, "method": GUARDRAIL_METHOD}


def label_suggestions(reply, resume_text, supporting_context):
    """Add a server-made `guardrail` object to every suggestion in the model's reply.

    The model never labels its own work: any `guardrail` or `status` key it wrote is removed
    first, so the only label the client sees is the one computed here. Items that aren't
    objects are left for the client's shape check to reject. Returns the count of each label
    (for logging) and the names of any errors the check hit.
    """
    counts = dict.fromkeys(sorted(GUARDRAIL_STATUSES), 0)
    errors = []
    items = reply.get("suggestions")
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict):
            continue
        item.pop("status", None)
        item.pop("guardrail", None)
        label = check_suggestion(item.get("suggestion"), resume_text, supporting_context)
        error_type = label.pop("error_type", None)
        if error_type:
            errors.append(error_type)
        item["guardrail"] = label
        counts[label["status"]] += 1
    return counts, errors
