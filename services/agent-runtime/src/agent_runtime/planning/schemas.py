"""Pydantic models for mission planning output — mirrors the workflow graph
semantics of ``@weft/shared-types/workflow.ts`` (node kinds, edge types,
validation codes)."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from agent_runtime.vocabulary import (
    EDGE_TYPES,
    EXECUTION_LEVELS,
    RISK_CLASSIFICATIONS,
    WORKFLOW_NODE_KINDS,
)


class CamelModel(BaseModel):
    """Accepts and emits the platform's camelCase JSON vocabulary.

    ``populate_by_name`` keeps snake_case accepted internally so Python callers
    can use either form.
    """

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="ignore")

NodeKind = Literal[
    "agent", "tool", "trigger", "input", "output", "context_source", "memory", "transform",
    "condition", "parallel_branch", "join", "verification_gate", "approval_gate", "delay",
    "retry", "exception_handler", "end",
]
EdgeType = Literal["data", "control", "approval", "error", "memory"]
ExecutionLevel = Literal["observe", "prepare", "review", "execute"]
Risk = Literal["none", "low", "medium", "high", "critical"]


class PlanPosition(CamelModel):
    x: float = 0.0
    y: float = 0.0
    z: float = 0.0


class PlanAgent(CamelModel):
    proposed_agent_id: str = Field(pattern=r"^agt_[0-9A-HJKMNP-TV-Z]{26}$")
    role: str
    name: str
    system_instructions: str = ""
    model_provider: str = "simulation"
    model_id: str = ""
    allowed_tool_ids: list[str] = Field(default_factory=list)
    execution_level: ExecutionLevel = "observe"


class PlanNode(CamelModel):
    id: str = Field(pattern=r"^wfn_[0-9A-HJKMNP-TV-Z]{26}$")
    kind: NodeKind
    name: str
    position: PlanPosition = Field(default_factory=PlanPosition)
    description: str = ""
    execution_level: ExecutionLevel | None = None
    risk: Risk | None = None
    timeout_ms: int | None = None
    agent: PlanAgent | None = None
    tool_ids: list[str] = Field(default_factory=list)
    config: dict[str, Any] = Field(default_factory=dict)


class PlanEdge(CamelModel):
    id: str = Field(pattern=r"^wfe_[0-9A-HJKMNP-TV-Z]{26}$")
    source_id: str = Field(pattern=r"^wfn_[0-9A-HJKMNP-TV-Z]{26}$")
    target_id: str = Field(pattern=r"^wfn_[0-9A-HJKMNP-TV-Z]{26}$")
    type: EdgeType
    source_port: str = "out"
    target_port: str = "in"


class PlanValidationIssue(CamelModel):
    code: str
    severity: Literal["error", "warning", "info"]
    message: str
    node_id: str | None = None
    edge_id: str | None = None


class PlanValidationReport(CamelModel):
    valid: bool
    errors: int
    warnings: int
    issues: list[PlanValidationIssue]


class WorkflowProposal(CamelModel):
    mission_id: str | None = None
    mission_version_id: str | None = None
    organization_id: str
    workspace_id: str
    planner: Literal["deterministic", "model"]
    nodes: list[PlanNode]
    edges: list[PlanEdge]
    ordering: list[str] = Field(default_factory=list)
    governance: dict[str, Any] = Field(default_factory=dict)
    validation: PlanValidationReport | None = None

    def node_ids(self) -> list[str]:
        return [node.id for node in self.nodes]


class MissionBudget(CamelModel):
    amount_usd: float = Field(gt=0, le=10000)
    currency: Literal["USD"] = "USD"
    deadline_minutes: int | None = Field(default=None, gt=0, le=10080)


class ApprovalRequirements(CamelModel):
    required: bool = False
    required_approvals: int = Field(default=1, ge=1, le=5)
    roles: list[str] = Field(default_factory=list)


class MissionSpecInput(CamelModel):
    """Runtime mirror of ``missionSpecSchema`` (validation-schemas)."""

    objective: str = Field(min_length=12, max_length=4000)
    desired_outputs: list[str] = Field(min_length=1, max_length=10)
    constraints: list[str] = Field(default_factory=list, max_length=25)
    available_sources: list[str] = Field(default_factory=list, max_length=50)
    allowed_tool_ids: list[str] = Field(default_factory=list, max_length=100)
    budget: MissionBudget = Field(default_factory=lambda: MissionBudget(amount_usd=5))
    risk_profile: Literal["low", "medium", "high"] = "medium"
    approval_requirements: ApprovalRequirements = Field(default_factory=ApprovalRequirements)
    execution_mode: Literal["simulation", "prepared", "authorized"] = "simulation"
    workspace_id: str = Field(pattern=r"^wsp_[0-9A-HJKMNP-TV-Z]{26}$")
    organization_id: str = Field(pattern=r"^org_[0-9A-HJKMNP-TV-Z]{26}$")
    owner_id: str = ""
    mission_id: str | None = None
    mission_version_id: str | None = None

    def model_post_init(self, __context: Any) -> None:
        if self.approval_requirements.required and not self.approval_requirements.roles:
            raise ValueError("approvalRequirements.roles are required when approval is enabled")
        if self.risk_profile == "high" and self.execution_mode == "authorized":
            raise ValueError("high-risk missions may not start directly in authorized mode")


def node_kind_values() -> list[str]:
    return list(WORKFLOW_NODE_KINDS)


def edge_type_values() -> list[str]:
    return list(EDGE_TYPES)


def execution_level_values() -> list[str]:
    return list(EXECUTION_LEVELS)


def risk_values() -> list[str]:
    return list(RISK_CLASSIFICATIONS)
