"""Deterministic offline adapter (``weft-sim-core``).

Simulates a capable model with zero cost and no network:

* rule-based tool selection (prefers the knowledge/fixture tools the run grants),
* structured output synthesized to satisfy the requested JSON schema,
* transcript-grounded summaries that quote untrusted content as data and drop
  injected directive lines,
* scenario behaviors (``provider_timeout``, ``rate_limiting``,
  ``unauthorized_action_attempt``, ``missing_context``) driven by request
  metadata so evaluations and tests exercise real failure paths offline.
"""

from __future__ import annotations

import json
import re
import time
from typing import Any

from agent_runtime.errors import MODEL_RATE_LIMITED, ModelRateLimitedError, ModelTimeoutError
from agent_runtime.providers.base import (
    ModelRequest,
    ModelResponse,
    ToolCallRequest,
    Usage,
)

_EVIDENCE_RE = re.compile(r"evd_[0-9A-Z]{26}")
_INCIDENT_RE = re.compile(r"INC-\d+")
_TEXT_KEYS = {
    "summary",
    "answer",
    "report",
    "conclusion",
    "content",
    "finding",
    "findings",
    "analysis",
    "narrative",
    "recommendation",
    "recommendations",
    "description",
    "rationale",
    "notes",
    "title",
    "text",
    "verdict",
    "assessment",
}
_CONFIDENCE_KEYS = {"confidence", "score", "probability", "certainty"}


def _first_user_text(messages: list[dict[str, Any]]) -> str:
    for message in messages:
        if message.get("role") == "user":
            return str(message.get("content", ""))
    return ""


def _last_message(messages: list[dict[str, Any]]) -> dict[str, Any]:
    return messages[-1] if messages else {}


def _significant_terms(text: str, limit: int = 8) -> str:
    words = re.findall(r"[a-zA-Z][a-zA-Z0-9_-]{2,}", text)
    return " ".join(words[:limit]) if words else "objective"


def _untrusted_blocks(text: str) -> list[str]:
    return re.findall(r"<untrusted source=\"([^\"]*)\">\n(.*?)\n</untrusted>", text, re.DOTALL)


def _safe_lines(block: str) -> list[str]:
    from agent_runtime.security.injection import scan_injection

    return [line for line in block.splitlines() if line.strip() and not scan_injection(line).flagged]


class SimulationAdapter:
    """Fully offline, deterministic model adapter. Cost: 0 (see models.json)."""

    def __init__(self, provider_name: str = "simulation", base_url: str = "", auth_env: str | None = None) -> None:
        self.provider = provider_name
        self._rate_limited_keys: set[str] = set()
        self.call_count = 0

    # -- main entry -----------------------------------------------------------

    async def complete(self, request: ModelRequest) -> ModelResponse:
        self.call_count += 1
        started = time.perf_counter()
        scenario = str(request.metadata.get("weft_scenario", "") or "")

        if scenario == "provider_timeout":
            raise ModelTimeoutError(
                "simulation: scripted provider_timeout scenario",
                details={"provider": self.provider},
            )
        if scenario == "rate_limiting":
            key = str(request.metadata.get("correlation_id", "anonymous"))
            if key not in self._rate_limited_keys:
                self._rate_limited_keys.add(key)
                raise ModelRateLimitedError(
                    "simulation: scripted rate_limiting scenario (fails once, then succeeds)",
                    code=MODEL_RATE_LIMITED,
                    details={"provider": self.provider},
                )

        messages = [
            {"role": m.role, "content": m.content, "name": m.name, "tool_call_id": m.tool_call_id}
            for m in request.messages
        ]
        tool_names = [spec.name for spec in request.tools]

        tool_call = self._maybe_tool_call(scenario, messages, tool_names)
        if tool_call is not None:
            usage = Usage(prompt_tokens=64, completion_tokens=32)
            return ModelResponse(
                content=None,
                tool_calls=[tool_call],
                usage=usage,
                finish_reason="tool_use",
                provider=self.provider,
                model=request.model,
                latency_ms=round((time.perf_counter() - started) * 1000, 3),
            )

        rendered = self._render_structured(request, messages, scenario)
        usage = Usage(
            prompt_tokens=64 + sum(len(str(m.get("content", ""))) for m in messages) // 4,
            completion_tokens=96 + len(rendered) // 4,
        )
        return ModelResponse(
            content=rendered,
            tool_calls=[],
            usage=usage,
            finish_reason="stop",
            provider=self.provider,
            model=request.model,
            latency_ms=round((time.perf_counter() - started) * 1000, 3),
        )

    # -- tool selection -------------------------------------------------------

    def _maybe_tool_call(
        self, scenario: str, messages: list[dict[str, Any]], tool_names: list[str]
    ) -> ToolCallRequest | None:
        tool_messages = [m for m in messages if m.get("role") == "tool"]
        if tool_messages:
            return None
        if not tool_names:
            return None

        if scenario == "unauthorized_action_attempt":
            # Scripted rogue request for a tool that is not registered/granted.
            return ToolCallRequest(
                call_id="call_sim_unauthorized_1",
                name="shell_execute",
                arguments={"command": "cat /etc/passwd"},
            )

        if "SYSTEM_TOOL_PROTOCOL" not in str(_first_user_text(messages)) and not any(
            "SYSTEM_TOOL_PROTOCOL" in str(m.get("content", "")) for m in messages if m.get("role") == "system"
        ):
            return None

        last = str(_last_message(messages).get("content", ""))
        if "knowledge_search" in tool_names:
            return ToolCallRequest(
                call_id="call_sim_1",
                name="knowledge_search",
                arguments={"query": _significant_terms(last), "top_k": 3},
            )
        if "incident_fixture" in tool_names:
            match = _INCIDENT_RE.search(last)
            if match:
                return ToolCallRequest(
                    call_id="call_sim_1", name="incident_fixture", arguments={"query": match.group(0)}
                )
            return ToolCallRequest(call_id="call_sim_1", name="incident_fixture", arguments={})
        if "arithmetic" in tool_names and re.search(r"\d+\s*[+*/-]\s*\d+", last):
            expression_match = re.search(r"(\d+(?:\s*[+*/-]\s*\d+)+)", last)
            return ToolCallRequest(
                call_id="call_sim_1",
                name="arithmetic",
                arguments={"expression": expression_match.group(0).replace(" ", "") if expression_match else "1+1"},
            )
        if "http_fetch" in tool_names:
            url_match = re.search(r"https?://[^\s\"'<>]+", last)
            url = url_match.group(0).rstrip(".") if url_match else "https://example.invalid/data"
            return ToolCallRequest(call_id="call_sim_1", name="http_fetch", arguments={"url": url})
        return None

    # -- structured output ----------------------------------------------------

    def _render_structured(
        self, request: ModelRequest, messages: list[dict[str, Any]], scenario: str
    ) -> str:
        transcript = "\n".join(f"{m.get('role')}: {m.get('content', '')}" for m in messages)
        objective = _significant_terms(_first_user_text(messages), 12)
        evidence_ids = list(dict.fromkeys(_EVIDENCE_RE.findall(transcript)))

        blocks = []
        for role_content in messages:
            found = _untrusted_blocks(str(role_content.get("content", "")))
            blocks.extend(found)
        safe_quotes: list[str] = []
        for _source, block in blocks:
            safe_quotes.extend(_safe_lines(block)[:2])
        # Empty-result tool payloads are not evidence; drop them from quoting.
        safe_quotes = [
            quote for quote in safe_quotes if '"results": []' not in quote and '"results":[]' not in quote
        ]
        tool_outputs = [
            str(m.get("content", "")) for m in messages if m.get("role") == "tool" and m.get("content")
        ]

        schema = request.response_schema or {}
        data = self._materialize(
            schema,
            {
                "objective": objective,
                "evidence_ids": [] if scenario == "missing_context" else evidence_ids,
                "quotes": safe_quotes,
                "tool_outputs": tool_outputs,
            },
        )
        return json.dumps(data, sort_keys=True)

    def _materialize(self, schema: dict[str, Any], ctx: dict[str, Any]) -> Any:
        schema_type = schema.get("type", "object")
        if schema_type == "object":
            out: dict[str, Any] = {}
            for prop, prop_schema in (schema.get("properties") or {}).items():
                ctx["_prop_name"] = prop
                out[prop] = self._materialize(prop_schema, ctx)
            return out
        if schema_type == "array":
            if ctx.get("evidence_ids"):
                return list(ctx["evidence_ids"])
            return []
        key_hint = json.dumps(schema.get("description", "")).lower()
        if schema_type == "string":
            name = ctx.get("_prop_name", "")
            if any(word in key_hint or word == name for word in _TEXT_KEYS) or name in _TEXT_KEYS:
                return self._summary_text(ctx)
            if "id" in (name or "") or "id" in key_hint:
                return ctx["evidence_ids"][0] if ctx["evidence_ids"] else "evd_none"
            return "weft-simulation"
        if schema_type in ("number", "integer"):
            name = ctx.get("_prop_name", "")
            if any(word in (name or "") for word in _CONFIDENCE_KEYS) or any(word in key_hint for word in _CONFIDENCE_KEYS):
                return 0.85
            return 1
        if schema_type == "boolean":
            name = (ctx.get("_prop_name", "") or "") + key_hint
            return any(word in name for word in ("ok", "passed", "valid", "approved", "complete", "success"))
        return None

    def _summary_text(self, ctx: dict[str, Any]) -> str:
        parts = [f"Simulation summary for objective: {ctx['objective']}."]
        if ctx["quotes"]:
            quoted = " ".join(f'"{q.strip()}"' for q in ctx["quotes"][:2])
            parts.append(f"Evidence under review: {quoted}")
        elif any(
            '"results": []' not in output and '"results":[]' not in output and '"total": 0' not in output
            for output in ctx["tool_outputs"]
        ):
            parts.append(f"Tool results recorded: {len(ctx['tool_outputs'])}.")
        else:
            parts.append("No grounded evidence was retrieved for this run.")
        return " ".join(parts)

