# Builds GuardrailsLayer for the suggestions Lambda (backend/SAMproject/templates/bedrock-template.yaml).
# `sam build` runs this target. It copies only the deterministic guardrail and the term normalizer
# (Python stdlib only, no pip installs) into python/ai/, so `from ai.guardrails.classify import classify`
# works in Lambda. ai/ stays the single source: nothing is copied into backend/.
LAYER := $(ARTIFACTS_DIR)/python/ai

build-GuardrailsLayer:
	mkdir -p "$(LAYER)/guardrails" "$(LAYER)/matching"
	cp __init__.py "$(LAYER)/"
	cp guardrails/__init__.py guardrails/claims.py guardrails/classify.py guardrails/span_check.py guardrails/text.py "$(LAYER)/guardrails/"
	cp matching/__init__.py matching/normalize.py matching/synonyms.json "$(LAYER)/matching/"
