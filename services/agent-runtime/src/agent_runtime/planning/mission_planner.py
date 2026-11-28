"""Mission planner: mission spec -> validated workflow proposal."""

from __future__ import annotations

import json
from typing import Any

import structlog

from agent_runtime.config import ConfigBundle
from agent_runtime.errors import GRAPH_BROKEN_REFERENCE, GRAPH_CYCLE, GRAPH_MISSING_JOIN, GraphValidationError
from agent_runtime.ids import ulid_body_from_seed
from agent_runtime.planning.deterministic import deterministic_plan
from agent_runtime.planning.prompt import PLANNER_SYSTEM_PROMPT
from agent_runtime.planning.schemas import (
    MissionSpecInput,
    PlanEdge,
    PlanNode,
    PlanValidationIssue,
    PlanValidationReport,
    WorkflowProposal,
)
from agent_runtime.providers.base import ModelMessage, ModelRequest
from agent_runtime.providers.registry import ProviderRegistry
from agent_runtime.telemetry.traces import SpanCollector
from agent_runtime.vocabulary import EDGE_TYPES, WORKFLOW_NODE_KINDS

logger = structlog.get_logger(__name__)


def compute_ordering(node_ids: list[str], edges: list[PlanEdge]) -> list[str] | None:
    """Kahn topological order; returns None when a cycle exists."""
    id_set = set(node_ids)
    indegree = {node_id: 0 for node_id in node_ids}
    adjacency: dict[str, list[str]] = {node_id: [] for node_id in node_ids}
    for edge in edges:
        if edge.source_id not in id_set or edge.target_id not in id_set:
            continue
        adjacency[edge.source_id].append(edge.target_id)
        indegree[edge.target_id] += 1
    queue = [node_id for node_id in node_ids if indegree[node_id] == 0]
    order: list[str] = []
    while queue:
        current = queue.pop(0)
        order.append(current)
        for nxt in adjacency[current]:
            indegree[nxt] -= 1
            if indegree[nxt] == 0:
                queue.append(nxt)
    if len(order) != len(node_ids):
        return None
    return order


class MissionPlanner:
    def __init__(self, bundle: ConfigBundle, providers: ProviderRegistry | None = None) -> None:
        self._bundle = bundle
        self._providers = providers
        self.registered_tools = [str(t.get("id")) for t in bundle.tool_definitions]

    # -- public ---------------------------------------------------------------

    async def plan(self, mission: MissionSpecInput) -> WorkflowProposal:
        proposal = await self._produce(mission)
        report = self.validate_graph(proposal.nodes, proposal.edges)
        proposal.validation = report
        if not report.valid:
            error_issues = [i for i in report.issues if i.severity == "error"]
            code = GRAPH_CYCLE if any(i.code == "CIRCULAR_DEPENDENCY" for i in error_issues) else (
                GRAPH_MISSING_JOIN if any(i.code == "MISSING_JOIN" for i in error_issues) else GRAPH_BROKEN_REFERENCE
            )
            raise GraphValidationError(
                "plan validation failed",
                code=code,
                issues=[i.model_dump() for i in error_issues],
                details={"issues": [i.model_dump() for i in error_issues]},
            )
        ordering = compute_ordering(proposal.node_ids(), proposal.edges)
        proposal.ordering = ordering or []
        return proposal

    async def _produce(self, mission: MissionSpecInput) -> WorkflowProposal:
        mode = self._bundle.settings.planner_mode
        if mode == "model" and self._providers is not None:
            return await self._plan_with_model(mission)
        return self._plan_deterministic(mission)

    def _plan_deterministic(self, mission: MissionSpecInput) -> WorkflowProposal:
        nodes, edges, agents = deterministic_plan(mission)
        return WorkflowProposal(
            mission_id=mission.mission_id,
            mission_version_id=mission.mission_version_id,
            organization_id=mission.organization_id,
            workspace_id=mission.workspace_id,
            planner="deterministic",
            nodes=nodes,
            edges=edges,
            governance={
                "approval_required": mission.approval_requirements.required or mission.risk_profile == "high",
                "required_approvals": mission.approval_requirements.required_approvals,
                "roles": mission.approval_requirements.roles,
                "execution_mode": mission.execution_mode,
                "budget_usd": mission.budget.amount_usd,
            },
        )

    async def _plan_with_model(self, mission: MissionSpecInput) -> WorkflowProposal:
        assert self._providers is not None
        settings = self._bundle.settings
        provider = settings.planner_provider
        model = settings.planner_model or self._providers.entry(provider).model_ids()[0]
        schema: dict[str, Any] = {
            "type": "object",
            "properties": {
                "nodes": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "id": {"type": "string"},
                            "kind": {"type": "string"},
                            "name": {"type": "string"},
                        },
                        "required": ["id", "kind", "name"],
                    },
                },
                "edges": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "source_id": {"type": "string"},
                            "target_id": {"type": "string"},
                            "type": {"type": "string"},
                        },
                        "required": ["source_id", "target_id", "type"],
                    },
                },
            },
            "required": ["nodes", "edges"],
        }
        request = ModelRequest(
            model=model,
            messages=[
                ModelMessage(role="system", content=PLANNER_SYSTEM_PROMPT),
                ModelMessage(
                    role="user",
                    content=json.dumps(
                        {
                            "objective": mission.objective,
                            "desired_outputs": mission.desired_outputs,
                            "constraints": mission.constraints,
                            "allowed_tool_ids": mission.allowed_tool_ids,
                            "risk_profile": mission.risk_profile,
                        }
                    ),
                ),
            ],
            response_schema=schema,
            metadata={"correlation_id": f"plan-{mission.mission_version_id or mission.objective}"},
        )
        response = await self._providers.complete(provider, request, trace=SpanCollector())
        raw = json.loads(response.content or "{}")
        nodes = [
            PlanNode(
                id=n["id"],
                kind=n["kind"],
                name=n.get("name", str(n["kind"])),
            )
            for n in raw.get("nodes", [])
        ]
        edges = [
            PlanEdge(
                id="wfe_" + ulid_body_from_seed("plan-edge|" + str(i) + "|" + e["source_id"] + "|" + e["target_id"]),
                source_id=e["source_id"],
                target_id=e["target_id"],
                type=e.get("type", "control"),
            )
            for i, e in enumerate(raw.get("edges", []))
        ]
        return WorkflowProposal(
            mission_id=mission.mission_id,
            mission_version_id=mission.mission_version_id,
            organization_id=mission.organization_id,
            workspace_id=mission.workspace_id,
            planner="model",
            nodes=nodes,
            edges=edges,
            governance={"execution_mode": mission.execution_mode},
        )

    # -- validation -----------------------------------------------------------

    def validate_graph(self, nodes: list[PlanNode], edges: list[PlanEdge]) -> PlanValidationReport:
        issues: list[PlanValidationIssue] = []
        ids = [n.id for n in nodes]
        id_set = set(ids)
        if len(id_set) != len(ids):
            issues.append(PlanValidationIssue(code="BROKEN_REFERENCE", severity="error", message="duplicate node ids"))

        for node in nodes:
            if node.kind not in WORKFLOW_NODE_KINDS:
                issues.append(
                    PlanValidationIssue(
                        code="BROKEN_REFERENCE", severity="error",
                        message=f"unknown node kind {node.kind!r}", node_id=node.id,
                    )
                )
            if node.kind == "agent" and node.agent is None:
                issues.append(
                    PlanValidationIssue(code="BROKEN_REFERENCE", severity="error",
                                        message="agent node has no agent binding", node_id=node.id)
                )
            if node.kind == "agent":
                for tool_id in node.tool_ids:
                    if tool_id not in self.registered_tools:
                        issues.append(
                            PlanValidationIssue(code="TOOL_UNAVAILABLE", severity="error",
                                                message=f"tool {tool_id!r} is not registered", node_id=node.id)
                        )
        for edge in edges:
            if edge.type not in EDGE_TYPES:
                issues.append(
                    PlanValidationIssue(code="BROKEN_REFERENCE", severity="error",
                                        message=f"unknown edge type {edge.type!r}", edge_id=edge.id)
                )
            if edge.source_id not in id_set or edge.target_id not in id_set:
                issues.append(
                    PlanValidationIssue(code="BROKEN_REFERENCE", severity="error",
                                        message="edge references a missing node", edge_id=edge.id)
                )

        ordering = compute_ordering(ids, edges)
        if ordering is None:
            cyclic = sorted(id_set - set(self._reachable_without_cycle(ids, edges)))
            issues.append(
                PlanValidationIssue(
                    code="CIRCULAR_DEPENDENCY", severity="error",
                    message="plan contains a cycle", details={"nodes": sorted(cyclic)},
                )
            )
        else:
            # every node reachable from roots
            reachable = self._reachable(ids, edges)
            for node in nodes:
                if node.id not in reachable:
                    issues.append(
                        PlanValidationIssue(code="UNREACHABLE_NODE", severity="warning",
                                            message="node is not reachable from the input", node_id=node.id)
                    )
            # join requirements: every parallel_branch must reach a join
            joins = {n.id for n in nodes if n.kind == "join"}
            for node in nodes:
                if node.kind == "parallel_branch" and not self._reaches_kind(node.id, ids, edges, joins):
                    issues.append(
                        PlanValidationIssue(code="MISSING_JOIN", severity="error",
                                            message="parallel_branch does not reach a join", node_id=node.id)
                    )
            kinds = {n.kind for n in nodes}
            if "output" not in kinds:
                issues.append(PlanValidationIssue(code="MISSING_OUTPUT", severity="error", message="plan has no output node"))
            if "input" not in kinds:
                issues.append(PlanValidationIssue(code="MISSING_INPUT", severity="error", message="plan has no input node"))

        errors = sum(1 for i in issues if i.severity == "error")
        warnings = sum(1 for i in issues if i.severity == "warning")
        return PlanValidationReport(valid=errors == 0, errors=errors, warnings=warnings, issues=issues)

    # -- graph helpers ----------------------------------------------------------

    def _adjacency(self, ids: list[str], edges: list[PlanEdge]) -> dict[str, list[str]]:
        id_set = set(ids)
        adjacency: dict[str, list[str]] = {node_id: [] for node_id in ids}
        for edge in edges:
            if edge.source_id in id_set and edge.target_id in id_set:
                adjacency[edge.source_id].append(edge.target_id)
        return adjacency

    def _reachable(self, ids: list[str], edges: list[PlanEdge]) -> set[str]:
        adjacency = self._adjacency(ids, edges)
        roots = [node_id for node_id in ids if not any(e.target_id == node_id for e in edges)]
        seen: set[str] = set()
        stack = list(roots)
        while stack:
            current = stack.pop()
            if current in seen:
                continue
            seen.add(current)
            stack.extend(adjacency[current])
        return seen

    def _reachable_without_cycle(self, ids: list[str], edges: list[PlanEdge]) -> set[str]:
        ordering = compute_ordering(ids, edges)
        return set(ordering or [])

    def _reaches_kind(self, start: str, ids: list[str], edges: list[PlanEdge], targets: set[str]) -> bool:
        adjacency = self._adjacency(ids, edges)
        seen: set[str] = set()
        stack = [start]
        while stack:
            current = stack.pop()
            for nxt in adjacency[current]:
                if nxt in targets:
                    return True
                if nxt not in seen:
                    seen.add(nxt)
                    stack.append(nxt)
        return False
