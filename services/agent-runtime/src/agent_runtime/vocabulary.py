"""Python mirror of the canonical WEFT enum vocabulary (ids.ts / workflow.ts / index.ts).

Values are mirrored, never invented. The runtime must not import the TypeScript
package; these literals are the Python-side source of truth for the same names.
"""

from __future__ import annotations

from typing import Literal

ExecutionLevel = Literal["observe", "prepare", "review", "execute"]
RunMode = Literal["simulation", "prepared", "authorized"]
RiskClassification = Literal["none", "low", "medium", "high", "critical"]
RunState = Literal[
    "queued",
    "initializing",
    "planning",
    "running",
    "waiting_for_input",
    "waiting_for_approval",
    "retrying",
    "paused",
    "completed",
    "failed",
    "cancelled",
    "expired",
]
AgentRoleTemplate = Literal[
    "research",
    "analysis",
    "verification",
    "extraction",
    "planning",
    "monitoring",
    "security_investigation",
    "code_review",
    "knowledge",
    "reporting",
    "routing",
    "custom",
]
WorkflowNodeKind = Literal[
    "agent",
    "tool",
    "trigger",
    "input",
    "output",
    "context_source",
    "memory",
    "transform",
    "condition",
    "parallel_branch",
    "join",
    "verification_gate",
    "approval_gate",
    "delay",
    "retry",
    "exception_handler",
    "end",
]
EdgeType = Literal["data", "control", "approval", "error", "memory"]
EvaluationType = Literal[
    "completion_accuracy",
    "structured_output_validity",
    "tool_selection_quality",
    "evidence_quality",
    "task_adherence",
    "policy_compliance",
    "latency",
    "token_consumption",
    "cost",
    "retry_frequency",
    "failure_rate",
]
AdversarialScenario = Literal[
    "missing_context",
    "conflicting_evidence",
    "invalid_source_content",
    "prompt_injection",
    "tool_failure",
    "provider_timeout",
    "rate_limiting",
    "malformed_tool_output",
    "unauthorized_action_attempt",
]

EXECUTION_LEVELS: tuple[ExecutionLevel, ...] = ("observe", "prepare", "review", "execute")
EXECUTION_LEVEL_RANK: dict[str, int] = {"observe": 0, "prepare": 1, "review": 2, "execute": 3}

RISK_CLASSIFICATIONS: tuple[RiskClassification, ...] = ("none", "low", "medium", "high", "critical")
RISK_RANK: dict[str, int] = {"none": 0, "low": 1, "medium": 2, "high": 3, "critical": 4}

RUN_MODES: tuple[RunMode, ...] = ("simulation", "prepared", "authorized")
AGENT_ROLE_TEMPLATES: tuple[AgentRoleTemplate, ...] = (
    "research",
    "analysis",
    "verification",
    "extraction",
    "planning",
    "monitoring",
    "security_investigation",
    "code_review",
    "knowledge",
    "reporting",
    "routing",
    "custom",
)
WORKFLOW_NODE_KINDS: tuple[WorkflowNodeKind, ...] = (
    "agent",
    "tool",
    "trigger",
    "input",
    "output",
    "context_source",
    "memory",
    "transform",
    "condition",
    "parallel_branch",
    "join",
    "verification_gate",
    "approval_gate",
    "delay",
    "retry",
    "exception_handler",
    "end",
)
EDGE_TYPES: tuple[EdgeType, ...] = ("data", "control", "approval", "error", "memory")
EVALUATION_TYPES: tuple[EvaluationType, ...] = (
    "completion_accuracy",
    "structured_output_validity",
    "tool_selection_quality",
    "evidence_quality",
    "task_adherence",
    "policy_compliance",
    "latency",
    "token_consumption",
    "cost",
    "retry_frequency",
    "failure_rate",
)
ADVERSARIAL_SCENARIOS: tuple[AdversarialScenario, ...] = (
    "missing_context",
    "conflicting_evidence",
    "invalid_source_content",
    "prompt_injection",
    "tool_failure",
    "provider_timeout",
    "rate_limiting",
    "malformed_tool_output",
    "unauthorized_action_attempt",
)

TERMINAL_RUN_STATES: frozenset[str] = frozenset({"completed", "failed", "cancelled", "expired"})

# Mirrors of @weft/shared-types (index.ts / ids.ts); parity is enforced by
# scripts/check-vocabulary-parity.mjs.
ORG_ROLES: tuple[str, ...] = ("owner", "admin", "operator", "reviewer", "viewer")
ORG_ROLE_RANK: dict[str, int] = {"owner": 4, "admin": 3, "operator": 2, "reviewer": 1, "viewer": 0}

CONNECTIVITY_STATES: tuple[str, ...] = (
    "connected",
    "degraded",
    "reconnecting",
    "offline",
    "backend_unavailable",
    "provider_unavailable",
    "connector_unavailable",
    "partial_sync",
    "auth_expired",
)

AGENT_VISUAL_STATES: tuple[str, ...] = (
    "dormant",
    "preparing",
    "thinking",
    "tool_execution",
    "awaiting_dependency",
    "verification",
    "success",
    "warning",
    "failure",
    "cancelled",
)

# Mission execution mode maps to the highest execution level a run may grant.
# An agent can never raise its own level; approvals come from humans only.
RUN_MODE_LEVEL_CEILING: dict[str, ExecutionLevel] = {
    "simulation": "observe",
    "prepared": "prepare",
    "authorized": "execute",
}


def execution_level_allows(granted: str, requested: str) -> bool:
    """Mirror of ``executionLevelAllows`` in ids.ts."""
    return EXECUTION_LEVEL_RANK.get(granted, 0) >= EXECUTION_LEVEL_RANK.get(requested, 0)


def risk_allows(max_risk: str | None, candidate: str) -> bool:
    if max_risk is None:
        return True
    return RISK_RANK.get(candidate, 0) <= RISK_RANK.get(max_risk, 0)
