"""Tool-calling loop: permission re-checked before EVERY call, injection-scanned."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any

import structlog

from agent_runtime.errors import ApprovalRequiredError, ToolError, ToolPermissionDeniedError, WeftError
from agent_runtime.security.injection import InjectionScan, fence, scan_injection
from agent_runtime.tools.base import Evidence, ToolContext
from agent_runtime.tools.registry import ToolRegistry

logger = structlog.get_logger(__name__)


@dataclass
class ToolLoopOutcome:
    messages: list[dict[str, Any]] = field(default_factory=list)
    tool_runs: list[dict[str, Any]] = field(default_factory=list)
    approvals: list[dict[str, Any]] = field(default_factory=list)
    policy_events: list[dict[str, Any]] = field(default_factory=list)
    evidence: list[Evidence] = field(default_factory=list)
    stopped: bool = False
    stop_reason: str | None = None


class ToolLoop:
    """Executes a batch of requested tool calls under the run's authority."""

    def __init__(self, registry: ToolRegistry, ctx: ToolContext, max_calls: int = 50) -> None:
        self._registry = registry
        self._ctx = ctx
        self._max_calls = max_calls

    async def run_tool_calls(self, tool_calls: list[dict[str, Any]]) -> ToolLoopOutcome:
        outcome = ToolLoopOutcome()
        for call in tool_calls:
            if len(outcome.tool_runs) >= self._max_calls:
                outcome.stopped = True
                outcome.stop_reason = f"tool call budget exhausted ({self._max_calls})"
                outcome.policy_events.append(
                    {"code": "WEFT-RUN-002", "message": outcome.stop_reason, "toolId": call.get("name", "")}
                )
                break
            await self._invoke_one(call, outcome)
            if outcome.stopped:
                break
        return outcome

    async def _invoke_one(self, call: dict[str, Any], outcome: ToolLoopOutcome) -> None:
        name = str(call.get("name", ""))
        call_id = str(call.get("call_id", ""))
        arguments = call.get("arguments") or {}

        # Permission re-check before EVERY call: a tool not granted to this run
        # is refused before the registry ever sees it.
        if self._ctx.allowed_tool_ids and name not in self._ctx.allowed_tool_ids:
            self._ctx.audit(
                {"action": "tool.invoke", "targetType": "tool", "targetId": name, "outcome": "denied",
                 "metadata": {"reason": "tool not in the run's allowed tool list"}}
            )
            outcome.policy_events.append(
                {"code": "WEFT-TOOL-001", "message": f"tool {name} is not in the run's allowed tool list",
                 "toolId": name, "outcome": "denied"}
            )
            outcome.tool_runs.append(
                {"toolRunId": "", "toolId": name, "state": "failed",
                 "error": {"code": "WEFT-TOOL-001", "message": "tool not granted to this run"}}
            )
            outcome.messages.append(
                {"role": "tool", "tool_call_id": call_id, "name": name,
                 "content": json.dumps({"status": "denied", "code": "WEFT-TOOL-001"})}
            )
            return

        # The registry re-checks policy/permission for every single call —
        # never batch-authorized, never cached.
        try:
            result = await self._registry.invoke(name, arguments, self._ctx)
        except ApprovalRequiredError as exc:
            outcome.approvals.append(exc.approval)
            outcome.policy_events.append(
                {"code": "WEFT-POLICY-002", "message": exc.message, "toolId": name,
                 "approvalId": exc.approval.get("id")}
            )
            outcome.stopped = True
            outcome.stop_reason = "waiting_for_approval"
            outcome.messages.append(
                {"role": "tool", "tool_call_id": call_id, "name": name,
                 "content": json.dumps({"status": "approval_required", "approvalId": exc.approval.get("id")})}
            )
            return
        except ToolPermissionDeniedError as exc:
            outcome.policy_events.append(
                {"code": exc.code, "message": exc.message, "toolId": name, "outcome": "denied"}
            )
            outcome.tool_runs.append(
                {"toolRunId": "", "toolId": name, "state": "failed", "error": {"code": exc.code, "message": exc.message}}
            )
            outcome.messages.append(
                {"role": "tool", "tool_call_id": call_id, "name": name,
                 "content": json.dumps({"status": "denied", "code": exc.code})}
            )
            return
        except ToolError as exc:
            outcome.tool_runs.append(
                {"toolRunId": "", "toolId": name, "state": "failed", "error": {"code": exc.code, "message": exc.message}}
            )
            outcome.messages.append(
                {"role": "tool", "tool_call_id": call_id, "name": name,
                 "content": json.dumps({"status": "error", "code": exc.code, "message": exc.message})}
            )
            return
        except WeftError as exc:
            outcome.policy_events.append({"code": exc.code, "message": exc.message, "toolId": name})
            outcome.tool_runs.append(
                {"toolRunId": "", "toolId": name, "state": "failed", "error": {"code": exc.code, "message": exc.message}}
            )
            outcome.messages.append(
                {"role": "tool", "tool_call_id": call_id, "name": name,
                 "content": json.dumps({"status": "error", "code": exc.code})}
            )
            return

        if not result.ok:
            outcome.tool_runs.append(
                {"toolRunId": result.tool_run_id, "toolId": result.tool_id, "state": "failed",
                 "error": result.error}
            )
            outcome.messages.append(
                {"role": "tool", "tool_call_id": call_id, "name": name,
                 "content": json.dumps({"status": "error", "code": (result.error or {}).get("code"),
                                        "message": (result.error or {}).get("message")})}
            )
            return

        # Injection resistance: tool output is untrusted; scan, flag and fence.
        payload_text = json.dumps(result.output or {}, sort_keys=True)
        scan: InjectionScan = scan_injection(payload_text)
        result.injection = scan.to_dict() if scan.flagged else None
        outcome.tool_runs.append(
            {
                "toolRunId": result.tool_run_id,
                "toolId": result.tool_id,
                "state": "completed",
                "durationMs": round(result.duration_ms, 3),
                "injection": scan.to_dict() if scan.flagged else None,
            }
        )
        outcome.evidence.extend(result.evidence)
        evidence_ids = [e.id for e in result.evidence]
        outcome.messages.append(
            {
                "role": "tool",
                "tool_call_id": call_id,
                "name": name,
                "content": f"EVIDENCE_IDS: {json.dumps(evidence_ids)}\n"
                + fence(f"tool:{name}", payload_text),
            }
        )
