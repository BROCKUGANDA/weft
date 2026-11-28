"""Tool protocol, run context, results and evidence.

Every tool is server-side, typed (JSON Schema in/out), permission-checked before
invocation, risk-classified, timeout-bound and audited (hard rule 5).
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from agent_runtime.ids import make_id, ulid_body
from agent_runtime.vocabulary import ExecutionLevel


@dataclass
class Document:
    """A tenant-scoped document available to retrieval and tools."""

    id: str
    organization_id: str
    title: str
    text: str
    quality: float = 1.0
    created_at: str = ""
    source: str = ""
    workspace_ids: list[str] = field(default_factory=list)
    key: str = ""  # fixture key, e.g. "timeline"

    def to_metadata(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "title": self.title,
            "source": self.source,
            "quality": self.quality,
            "createdAt": self.created_at,
        }


@dataclass
class ToolContext:
    """Everything a tool may know about the run invoking it.

    ``permissions`` is a list of DataPermission-shaped dicts
    (``{"resource": ..., "actions": [...], "maxExecutionLevel": ...}``).
    """

    run_id: str
    agent_id: str
    organization_id: str
    workspace_id: str
    correlation_id: str
    #: Fixed at run start; an agent can never raise it (no self-authorization).
    execution_level: ExecutionLevel = "observe"
    permissions: list[dict[str, Any]] = field(default_factory=list)
    allowed_tool_ids: list[str] = field(default_factory=list)
    allow_unlisted_tools: bool = False
    #: Org-scoped documents available to retrieval-flavored tools.
    documents: list[Document] = field(default_factory=list)
    #: Security envelope from the policy engine (egress allowlist, caps...).
    security: dict[str, Any] = field(default_factory=dict)
    #: Scenario/eval metadata (never attacker-controlled at runtime).
    metadata: dict[str, Any] = field(default_factory=dict)
    audit_sink: Callable[[dict[str, Any]], None] | None = None

    def audit(self, event: dict[str, Any]) -> None:
        record = {
            "occurredAt": _utc_now(),
            "organizationId": self.organization_id,
            "runId": self.run_id,
            "agentId": self.agent_id,
            "correlationId": self.correlation_id,
        }
        record.update(event)
        if self.audit_sink is not None:
            self.audit_sink(record)

    def has_permission(self, resource: str, action: str) -> bool:
        for grant in self.permissions:
            pattern = str(grant.get("resource", "*"))
            if pattern == "*" or pattern == resource or pattern.rstrip("*") in resource:
                if action in grant.get("actions", []) or "*" in grant.get("actions", []):
                    return True
        return False


@dataclass
class Evidence:
    """A citable artifact recorded by the run (never invented by the model)."""

    id: str
    kind: str  # "tool_output" | "context_chunk"
    source: str
    title: str
    content_hash: str
    snippet: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "kind": self.kind,
            "source": self.source,
            "title": self.title,
            "contentHash": self.content_hash,
            "snippet": self.snippet[:280],
        }


@dataclass
class ToolResult:
    tool_id: str
    tool_run_id: str
    ok: bool
    output: dict[str, Any] | None = None
    error: dict[str, Any] | None = None
    evidence: list[Evidence] = field(default_factory=list)
    duration_ms: float = 0.0
    injection: dict[str, Any] | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "toolId": self.tool_id,
            "toolRunId": self.tool_run_id,
            "ok": self.ok,
            "output": self.output,
            "error": self.error,
            "evidence": [e.to_dict() for e in self.evidence],
            "durationMs": round(self.duration_ms, 3),
            "injection": self.injection,
        }


def new_tool_run_id() -> str:
    return make_id("toolRun")


def new_evidence_id() -> str:
    return f"evd_{ulid_body()}"


def _utc_now() -> str:
    import time

    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


class BuiltinTool:
    """Base class for built-in tool implementations."""

    tool_id: str = ""
    #: Declared egress/secret needs, used by tests and policy hints.
    requires_env: list[str] = []

    async def run(self, tool_input: dict[str, Any], ctx: ToolContext) -> dict[str, Any]:
        raise NotImplementedError
