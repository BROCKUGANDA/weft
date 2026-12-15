"""Typed tool registry.

Invocation pipeline (all gates before the tool body ever runs):

1. definition lookup (unknown tool -> WEFT-DATA-002),
2. policy gate: emergency stop, denied lists/patterns, run allowlist,
   execution-level ceiling (no self-authorization),
3. approval gate: review/execute-level risk -> ``ApprovalRequiredError``
   carrying a bound ``ApprovalRequest`` instead of executing,
4. input validation against the tool's JSON Schema,
5. rate limiting per tool,
6. execution under a hard timeout,
7. output validation against the tool's output JSON Schema,
8. audit record with redacted payloads.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import re
import time
from collections import deque
from dataclasses import dataclass, field
from typing import Any

import structlog

from agent_runtime.errors import (
    POLICY_APPROVAL_REQUIRED,
    ApprovalRequiredError,
    DataNotFoundError,
    ToolExecutionError,
    ToolPermissionDeniedError,
    ToolRateLimitedError,
    ToolTimeoutError,
)
from agent_runtime.ids import make_id
from agent_runtime.jsonschema import validate as validate_schema
from agent_runtime.security.policy import PolicyEngine
from agent_runtime.telemetry.metrics import METRICS
from agent_runtime.tools.base import BuiltinTool, Evidence, ToolContext, ToolResult, new_evidence_id

logger = structlog.get_logger(__name__)


@dataclass
class ToolDefinition:
    id: str
    version: str
    description: str
    input_schema: dict[str, Any]
    output_schema: dict[str, Any]
    required_execution_level: str
    risk: str
    timeout_ms: int
    rate_limit_per_min: int
    provider: str = "builtin"

    def to_dict(self) -> dict[str, Any]:
        """CamelCase wire shape consumed by the core-api connector gate."""
        return {
            "id": self.id,
            "version": self.version,
            "description": self.description,
            "inputSchema": self.input_schema,
            "outputSchema": self.output_schema,
            "requiredExecutionLevel": self.required_execution_level,
            "risk": self.risk,
            "timeoutMs": self.timeout_ms,
            "provider": self.provider,
        }

    @classmethod
    def from_config(cls, raw: dict[str, Any]) -> ToolDefinition:
        return cls(
            id=str(raw["id"]),
            version=str(raw.get("version", "1.0.0")),
            description=str(raw.get("description", "")),
            input_schema=dict(raw.get("input_schema", {}) or {}),
            output_schema=dict(raw.get("output_schema", {}) or {}),
            required_execution_level=str(raw.get("required_execution_level", "observe")),
            risk=str(raw.get("risk", "none")),
            timeout_ms=int(raw.get("timeout_ms", 10000)),
            rate_limit_per_min=int(raw.get("rate_limit", {}).get("requests_per_minute", 0) or 0),
            provider=str(raw.get("provider", "builtin")),
        )


@dataclass
class ToolRegistry:
    policy: PolicyEngine
    definitions: dict[str, ToolDefinition] = field(default_factory=dict)
    implementations: dict[str, BuiltinTool] = field(default_factory=dict)
    _call_times: dict[str, deque[float]] = field(default_factory=dict)
    #: per-run scenario state: run_id -> {"failed": set[tool_id], "malformed": set[tool_id]}
    _scenario_state: dict[str, dict[str, set[str]]] = field(default_factory=dict)

    # -- registration ---------------------------------------------------------

    def register(self, definition: ToolDefinition, implementation: BuiltinTool) -> None:
        for pattern in self.policy.denied_resource_patterns:
            if re.fullmatch(pattern.replace("*", ".*"), definition.id):
                logger.warning("tool.refused_by_policy", tool_id=definition.id, pattern=pattern)
                return
        self.definitions[definition.id] = definition
        self.implementations[definition.id] = implementation

    def register_configured(self, tool_config: dict[str, Any], implementations: dict[str, BuiltinTool]) -> None:
        definition = ToolDefinition.from_config(tool_config)
        implementation = implementations.get(definition.id)
        if implementation is None:
            logger.warning("tool.no_implementation", tool_id=definition.id)
            return
        self.register(definition, implementation)

    # -- rate limiting --------------------------------------------------------

    def _acquire(self, tool_id: str, per_minute: int) -> None:
        if per_minute <= 0:
            return
        now = time.monotonic()
        window = self._call_times.setdefault(tool_id, deque())
        while window and now - window[0] > 60.0:
            window.popleft()
        if len(window) >= per_minute:
            raise ToolRateLimitedError(f"tool {tool_id} exceeded its rate limit of {per_minute}/min")
        window.append(now)

    # -- invocation -----------------------------------------------------------

    async def invoke(self, tool_id: str, tool_input: dict[str, Any], ctx: ToolContext) -> ToolResult:
        tool_run_id = make_id("toolRun")
        definition = self.definitions.get(tool_id)
        if definition is None:
            raise DataNotFoundError(f"unknown tool {tool_id!r}", details={"tool_id": tool_id})
        implementation = self.implementations.get(tool_id)
        if implementation is None:
            raise ToolExecutionError(f"tool {tool_id!r} has no registered implementation")

        started = time.perf_counter()

        # 2+3. policy + approval gates ----------------------------------------
        decision = self.policy.check_tool(definition, ctx)
        if not decision.allowed and not decision.requires_approval:
            ctx.audit(
                {"action": "tool.invoke", "targetType": "tool", "targetId": tool_id, "outcome": "denied",
                 "metadata": {"reason": decision.reason, "code": decision.code}}
            )
            METRICS.increment("weft_tool_denied_total", {"tool": tool_id})
            raise ToolPermissionDeniedError(decision.reason, details={"tool_id": tool_id, "policy_code": decision.code})

        if decision.requires_approval:
            approval = self._build_approval(definition, tool_input, tool_run_id, ctx)
            ctx.audit(
                {"action": "tool.invoke", "targetType": "tool", "targetId": tool_id, "outcome": "denied",
                 "metadata": {"reason": "approval required", "approvalId": approval["id"], "code": POLICY_APPROVAL_REQUIRED}}
            )
            METRICS.increment("weft_tool_approval_required_total", {"tool": tool_id})
            raise ApprovalRequiredError(
                f"tool {tool_id} requires human approval before execution",
                approval=approval,
                code=POLICY_APPROVAL_REQUIRED,
                details={"tool_id": tool_id},
            )

        # 4. input validation ---------------------------------------------------
        input_errors = validate_schema(tool_input or {}, definition.input_schema)
        if input_errors:
            raise ToolExecutionError(
                "tool input failed schema validation",
                details={"tool_id": tool_id, "errors": input_errors[:8]},
            )

        # 5. rate limit ---------------------------------------------------------
        self._acquire(tool_id, definition.rate_limit_per_min)

        # Scenario hooks (evaluation harness only; deterministic) ---------------
        scenario = str(ctx.metadata.get("weft_scenario", "") or "")
        state = self._scenario_state.setdefault(ctx.run_id, {"failed": set(), "malformed": set()})
        if scenario == "tool_failure" and tool_id not in state["failed"]:
            state["failed"].add(tool_id)
            return self._error_result(definition, tool_run_id, ctx, started, "scripted tool_failure scenario")
        if scenario == "malformed_tool_output" and tool_id not in state["malformed"]:
            state["malformed"].add(tool_id)

        # 6. execution under timeout -------------------------------------------
        try:
            async with asyncio.timeout(definition.timeout_ms / 1000.0):
                output = await implementation.run(tool_input or {}, ctx)
        except TimeoutError as exc:
            ctx.audit(
                {"action": "tool.invoke", "targetType": "tool", "targetId": tool_id, "outcome": "failure",
                 "metadata": {"error": "timeout"}}
            )
            METRICS.increment("weft_tool_timeouts_total", {"tool": tool_id})
            raise ToolTimeoutError(
                f"tool {tool_id} exceeded its timeout of {definition.timeout_ms}ms",
                details={"tool_id": tool_id, "timeout_ms": definition.timeout_ms},
            ) from exc

        if scenario == "malformed_tool_output" and tool_id in state["malformed"]:
            output = {"weft_scenario_output": "deliberately-malformed"}

        # 7. output validation --------------------------------------------------
        output_errors = validate_schema(output or {}, definition.output_schema)
        if output_errors:
            ctx.audit(
                {"action": "tool.invoke", "targetType": "tool", "targetId": tool_id, "outcome": "failure",
                 "metadata": {"error": "malformed_tool_output"}}
            )
            METRICS.increment("weft_tool_failures_total", {"tool": tool_id, "reason": "malformed_output"})
            raise ToolExecutionError(
                f"tool {tool_id} produced output violating its schema (malformed tool output)",
                details={"tool_id": tool_id, "errors": output_errors[:8]},
            )

        duration_ms = (time.perf_counter() - started) * 1000.0
        evidence = Evidence(
            id=new_evidence_id(),
            kind="tool_output",
            source=tool_id,
            title=f"tool:{tool_id}",
            content_hash=hashlib.sha256(json.dumps(output, sort_keys=True).encode()).hexdigest()[:32],
            snippet=json.dumps(output, sort_keys=True)[:280],
        )
        ctx.audit(
            {"action": "tool.invoke", "targetType": "tool", "targetId": tool_id, "outcome": "success",
             "metadata": {"toolRunId": tool_run_id, "durationMs": round(duration_ms, 3)}}
        )
        METRICS.increment("weft_tool_invocations_total", {"tool": tool_id, "outcome": "success"})
        METRICS.observe("weft_tool_latency_ms", duration_ms, {"tool": tool_id})
        return ToolResult(
            tool_id=tool_id,
            tool_run_id=tool_run_id,
            ok=True,
            output=output,
            evidence=[evidence],
            duration_ms=duration_ms,
        )

    # -- helpers --------------------------------------------------------------

    def _error_result(
        self, definition: ToolDefinition, tool_run_id: str, ctx: ToolContext, started: float, message: str
    ) -> ToolResult:
        ctx.audit(
            {"action": "tool.invoke", "targetType": "tool", "targetId": definition.id, "outcome": "failure",
             "metadata": {"error": message}}
        )
        METRICS.increment("weft_tool_failures_total", {"tool": definition.id, "reason": "scenario"})
        return ToolResult(
            tool_id=definition.id,
            tool_run_id=tool_run_id,
            ok=False,
            error={"code": "WEFT-TOOL-003", "message": message},
            duration_ms=(time.perf_counter() - started) * 1000.0,
        )

    def _build_approval(
        self, definition: ToolDefinition, tool_input: dict[str, Any], tool_run_id: str, ctx: ToolContext
    ) -> dict[str, Any]:
        """Create an ApprovalRequest; binds to an exact operation fingerprint."""
        operation_content = json.dumps(
            {"tool_id": definition.id, "version": definition.version, "arguments": tool_input}, sort_keys=True
        )
        fingerprint = hashlib.sha256(operation_content.encode()).hexdigest()
        return {
            "id": make_id("approval"),
            "organizationId": ctx.organization_id,
            "runId": ctx.run_id,
            "nodeId": "",
            "operation": {
                "toolId": definition.id,
                "summary": f"Invoke {definition.id} v{definition.version} (risk {definition.risk})",
                "arguments": tool_input,
                "fingerprint": fingerprint,
            },
            "requestedBy": ctx.agent_id,
            "requestedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "expiresAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + 3600)),
            "state": "pending",
            "policyVersion": str(self.policy.policy.get("version", "0")),
            "requiredApprovals": 1,
            "approvals": [],
            "toolRunId": tool_run_id,
        }
