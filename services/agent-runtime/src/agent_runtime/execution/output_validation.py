"""JSON-schema validation of structured outputs + evidence/citation checks."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any

from agent_runtime.jsonschema import validate as validate_schema

_FENCE_RE = re.compile(r"^\s*```(?:json)?\s*(.*?)\s*```\s*$", re.DOTALL)


@dataclass
class OutputValidation:
    ok: bool
    data: Any = None
    errors: list[str] = field(default_factory=list)


def parse_json_payload(raw: str) -> Any:
    """Parse a model payload; tolerates a single markdown code fence."""
    if not isinstance(raw, str):
        return raw
    stripped = raw.strip()
    fence = _FENCE_RE.match(stripped)
    candidate = fence.group(1) if fence else stripped
    try:
        return json.loads(candidate)
    except ValueError as exc:
        raise ValueError(f"payload is not valid JSON: {exc}") from exc


def validate_structured_output(
    raw: str,
    schema: dict[str, Any],
    *,
    require_citations: bool = False,
    evidence_ids: list[str] | None = None,
) -> OutputValidation:
    """Validate the final structured output and its citations against recorded evidence."""
    errors: list[str] = []
    try:
        data = parse_json_payload(raw)
    except ValueError as exc:
        return OutputValidation(ok=False, errors=[str(exc)])

    errors.extend(validate_schema(data, schema or {"type": "object"}))

    evidence = set(evidence_ids or [])
    citations: list[str] = []
    if isinstance(data, dict):
        citations = [c for c in (data.get("citations") or data.get("evidence") or []) if isinstance(c, str)]
    elif isinstance(data, list):
        citations = [c for c in data if isinstance(c, str)]

    unknown = [c for c in citations if c not in evidence]
    for citation in unknown:
        errors.append(f"citation {citation!r} does not reference recorded evidence")
    if require_citations and evidence and not citations:
        errors.append("output omits required citations to recorded evidence")
    if require_citations and not evidence and citations:
        errors.append("output cites evidence that this run never recorded")

    return OutputValidation(ok=not errors, data=data, errors=errors)
