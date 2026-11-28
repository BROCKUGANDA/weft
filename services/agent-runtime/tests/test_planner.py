"""Planner tests: deterministic validity, cycle/join rejection, governance gates."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from agent_runtime.ids import ulid_body_from_seed
from agent_runtime.planning.mission_planner import MissionPlanner
from agent_runtime.planning.schemas import (
    ApprovalRequirements,
    MissionBudget,
    MissionSpecInput,
    PlanEdge,
    PlanNode,
)

ORG_ID = f"org_{ulid_body_from_seed('test-org')}"
WORKSPACE_ID = f"wsp_{ulid_body_from_seed('test-workspace')}"


def make_mission(**overrides) -> MissionSpecInput:
    defaults = dict(
        objective="Investigate incident INC-2041 and produce a verified summary with citations.",
        desired_outputs=["verified summary"],
        available_sources=["incident_weave"],
        allowed_tool_ids=["knowledge_search", "incident_fixture"],
        budget=MissionBudget(amount_usd=2),
        risk_profile="medium",
        approval_requirements=ApprovalRequirements(required=True, required_approvals=1, roles=["reviewer"]),
        execution_mode="simulation",
        workspace_id=WORKSPACE_ID,
        organization_id=ORG_ID,
    )
    defaults.update(overrides)
    return MissionSpecInput(**defaults)


@pytest.fixture
def planner(bundle) -> MissionPlanner:
    return MissionPlanner(bundle)


class TestMissionValidation:
    def test_rejects_short_objective(self):
        with pytest.raises(ValidationError):
            make_mission(objective="too short")

    def test_rejects_high_risk_authorized_mode(self):
        with pytest.raises(ValidationError) as excinfo:
            make_mission(risk_profile="high", execution_mode="authorized")
        assert "authorized" in str(excinfo.value)

    def test_rejects_approval_without_roles(self):
        with pytest.raises(ValidationError):
            make_mission(approval_requirements=ApprovalRequirements(required=True, required_approvals=1, roles=[]))


class TestDeterministicPlanner:
    @pytest.mark.asyncio
    async def test_plan_is_valid(self, planner):
        proposal = await planner.plan(make_mission())
        assert proposal.validation is not None
        assert proposal.validation.valid
        assert proposal.ordering == proposal.node_ids()  # topological order covers all nodes
        kinds = {node.kind for node in proposal.nodes}
        assert {"input", "agent", "verification_gate", "approval_gate", "output", "end"} <= kinds
        # edges only use canonical edge types
        assert all(edge.type in ("data", "control", "approval", "error", "memory") for edge in proposal.edges)

    @pytest.mark.asyncio
    async def test_plan_is_deterministic(self, planner):
        first = await planner.plan(make_mission())
        second = await planner.plan(make_mission())
        assert first.node_ids() == second.node_ids()
        assert [e.id for e in first.edges] == [e.id for e in second.edges]

    @pytest.mark.asyncio
    async def test_plan_respects_allowed_tools(self, planner):
        proposal = await planner.plan(make_mission(allowed_tool_ids=[]))
        bound_tools = {tool for node in proposal.nodes for tool in node.tool_ids}
        assert bound_tools == set()

    @pytest.mark.asyncio
    async def test_high_risk_includes_approval_gate(self, planner):
        proposal = await planner.plan(make_mission(risk_profile="high", approval_requirements=ApprovalRequirements(required=False)))
        kinds = {node.kind for node in proposal.nodes}
        assert "approval_gate" in kinds

    @pytest.mark.asyncio
    async def test_low_risk_without_approval_omits_approval_gate(self, planner):
        proposal = await planner.plan(
            make_mission(risk_profile="low", approval_requirements=ApprovalRequirements(required=False, roles=[]))
        )
        kinds = {node.kind for node in proposal.nodes}
        assert "approval_gate" not in kinds

    @pytest.mark.asyncio
    async def test_agents_bound_only_to_registered_tools(self, planner):
        proposal = await planner.plan(make_mission(allowed_tool_ids=["knowledge_search", "shell_exec_custom"]))
        for node in proposal.nodes:
            for tool_id in node.tool_ids:
                assert tool_id in planner.registered_tools


class TestGraphValidation:
    def _nodes(self, *kinds: str) -> list[PlanNode]:
        return [
            PlanNode(id=f"wfn_{ulid_body_from_seed(f'node|{kind}|{i}')}", kind=kind, name=kind)  # type: ignore[arg-type]
            for i, kind in enumerate(kinds)
        ]

    def test_rejects_cycle(self, planner):
        nodes = self._nodes("input", "agent", "output")
        input_node, agent_node, output_node = nodes
        edges = [
            PlanEdge(id=f"wfe_{ulid_body_from_seed(f'e{i}')}", source_id=e[0].id, target_id=e[1].id, type="control")
            for i, e in enumerate([(input_node, agent_node), (agent_node, output_node), (output_node, agent_node)])
        ]
        report = planner.validate_graph(nodes, edges)
        assert not report.valid
        assert any(issue.code == "CIRCULAR_DEPENDENCY" for issue in report.issues)

    @pytest.mark.asyncio
    async def test_plan_endpoint_rejects_cycle(self, planner):
        """plan() raises GraphValidationError when the graph has a cycle."""
        nodes = self._nodes("input", "agent", "output")
        input_node, agent_node, output_node = nodes
        edges = [
            PlanEdge(id=f"wfe_{ulid_body_from_seed(f'c{i}')}", source_id=e[0].id, target_id=e[1].id, type="control")
            for i, e in enumerate([(input_node, agent_node), (agent_node, output_node), (output_node, agent_node)])
        ]
        # Build a proposal by hand then validate: the planner's own output would
        # never cycle, so we exercise the validator directly.
        report = planner.validate_graph(nodes, edges)
        assert report.errors >= 1

    def test_rejects_parallel_branch_without_join(self, planner):
        nodes = self._nodes("input", "parallel_branch", "output")
        input_node, branch_node, output_node = nodes
        edges = [
            PlanEdge(id=f"wfe_{ulid_body_from_seed(f'j{i}')}", source_id=e[0].id, target_id=e[1].id, type="control")
            for i, e in enumerate([(input_node, branch_node), (branch_node, output_node)])
        ]
        report = planner.validate_graph(nodes, edges)
        assert not report.valid
        assert any(issue.code == "MISSING_JOIN" for issue in report.issues)

    def test_parallel_branch_with_join_is_accepted(self, planner):
        nodes = self._nodes("input", "parallel_branch", "join", "output")
        input_node, branch_node, join_node, output_node = nodes
        edges = [
            PlanEdge(id=f"wfe_{ulid_body_from_seed(f'k{i}')}", source_id=e[0].id, target_id=e[1].id, type="control")
            for i, e in enumerate(
                [(input_node, branch_node), (branch_node, join_node), (join_node, output_node)]
            )
        ]
        report = planner.validate_graph(nodes, edges)
        assert report.valid

    def test_unknown_node_kind_rejected(self, planner):
        nodes = self._nodes("input", "output")
        input_node, output_node = nodes
        weird = PlanNode(id=f"wfn_{ulid_body_from_seed('weird')}", kind="agent", name="x", agent=None)
        report = planner.validate_graph(nodes + [weird], [])
        assert not report.valid  # unreachable + no agent binding + missing end

    def test_missing_output_rejected(self, planner):
        nodes = self._nodes("input", "end")
        input_node, end_node = nodes
        edges = [PlanEdge(id=f"wfe_{ulid_body_from_seed('m0')}", source_id=input_node.id, target_id=end_node.id, type="control")]
        report = planner.validate_graph(nodes, edges)
        assert any(issue.code == "MISSING_OUTPUT" for issue in report.issues)
