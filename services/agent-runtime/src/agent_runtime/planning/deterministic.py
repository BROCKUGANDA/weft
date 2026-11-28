"""Offline heuristic planner — used when no provider key is configured.

Produces a valid, deterministic workflow proposal: same mission in, same plan
out (ids included). The plan uses only node kinds and edge types defined in
``@weft/shared-types``.
"""

from __future__ import annotations

from agent_runtime.ids import ulid_body_from_seed
from agent_runtime.planning.prompt import ROLE_PROMPTS
from agent_runtime.planning.schemas import MissionSpecInput, PlanAgent, PlanEdge, PlanNode, PlanPosition
from agent_runtime.vocabulary import RUN_MODE_LEVEL_CEILING

_RESEARCH_TOOLS = ("knowledge_search", "incident_fixture", "document_extract", "http_fetch")
_COMPUTE_TOOLS = ("arithmetic", "json_query")


def _node_id(seed: str) -> str:
    return f"wfn_{ulid_body_from_seed(seed)}"


def _edge_id(seed: str) -> str:
    return f"wfe_{ulid_body_from_seed(seed)}"


def _agent_id(seed: str) -> str:
    return f"agt_{ulid_body_from_seed(seed)}"


def _pick_tools(allowed: list[str], wanted: tuple[str, ...]) -> list[str]:
    return [tool for tool in wanted if tool in allowed]


def deterministic_plan(
    mission: MissionSpecInput,
    *,
    default_model_provider: str = "simulation",
    default_model_id: str = "weft-sim-core-1",
) -> tuple[list[PlanNode], list[PlanEdge], list[PlanAgent]]:
    """Build nodes/edges/agents for a mission deterministically."""
    version = "1"
    seed_base = f"{mission.organization_id}|{mission.workspace_id}|{mission.mission_version_id or mission.objective}|{version}"

    def node_seed(slot: str) -> str:
        return ulid_body_from_seed(f"{seed_base}|{slot}")

    allowed = list(mission.allowed_tool_ids)
    research_tools = _pick_tools(allowed, _RESEARCH_TOOLS)
    compute_tools = _pick_tools(allowed, _COMPUTE_TOOLS)
    level = RUN_MODE_LEVEL_CEILING[mission.execution_mode]

    nodes: list[PlanNode] = []
    edges: list[PlanEdge] = []

    # 1. input
    input_node = PlanNode(
        id=_node_id(f"{seed_base}|input"),
        kind="input",
        name="Mission input",
        description="Objective, constraints and operator inputs.",
        position=PlanPosition(x=0, y=0, z=0),
        config={"required": True},
    )
    nodes.append(input_node)

    # 2. context source (when sources are declared)
    context_node: PlanNode | None = None
    if mission.available_sources:
        context_node = PlanNode(
            id=_node_id(f"{seed_base}|context"),
            kind="context_source",
            name="Retrieved context",
            description="Org-scoped retrieval over the mission's available sources.",
            position=PlanPosition(x=120, y=0, z=0),
            config={"sources": mission.available_sources, "retrieval_mode": "relevance", "max_chunks": 6},
        )
        nodes.append(context_node)

    # 3. research agent (only when research tools are granted)
    research_agent: PlanAgent | None = None
    research_node: PlanNode | None = None
    if research_tools:
        research_agent = PlanAgent(
            proposed_agent_id=_agent_id(f"{seed_base}|agent-research"),
            role="research",
            name="Research agent",
            system_instructions=ROLE_PROMPTS["research"],
            model_provider=default_model_provider,
            model_id=default_model_id,
            allowed_tool_ids=research_tools,
            execution_level=level,
        )
        research_node = PlanNode(
            id=_node_id(f"{seed_base}|agent-research"),
            kind="agent",
            name="Research",
            description="Gathers grounded evidence with granted read-only tools.",
            position=PlanPosition(x=240, y=0, z=0),
            agent=research_agent,
            tool_ids=research_tools,
            execution_level=level,
            risk="low",
            timeout_ms=120_000,
        )
        nodes.append(research_node)

    # 4. analysis agent (always; the plan always produces an analytical output)
    analysis_tools = compute_tools
    analysis_agent = PlanAgent(
        proposed_agent_id=_agent_id(f"{seed_base}|agent-analysis"),
        role="analysis",
        name="Analysis agent",
        system_instructions=ROLE_PROMPTS["analysis"],
        model_provider=default_model_provider,
        model_id=default_model_id,
        allowed_tool_ids=analysis_tools,
        execution_level=level,
    )
    analysis_node = PlanNode(
        id=_node_id(f"{seed_base}|agent-analysis"),
        kind="agent",
        name="Analysis",
        description="Reasons over recorded evidence and produces the structured draft.",
        position=PlanPosition(x=360, y=0, z=0),
        agent=analysis_agent,
        tool_ids=analysis_tools,
        execution_level=level,
        risk="low",
        timeout_ms=120_000,
    )
    nodes.append(analysis_node)

    # 5. verification gate with a verifier agent
    verifier_agent = PlanAgent(
        proposed_agent_id=_agent_id(f"{seed_base}|agent-verifier"),
        role="verification",
        name="Verification agent",
        system_instructions=ROLE_PROMPTS["verification"],
        model_provider=default_model_provider,
        model_id=default_model_id,
        allowed_tool_ids=[],
        execution_level=level,
    )
    verification_node = PlanNode(
        id=_node_id(f"{seed_base}|verification"),
        kind="verification_gate",
        name="Verification gate",
        description="Checks draft claims against cited evidence before delivery.",
        position=PlanPosition(x=480, y=0, z=0),
        agent=verifier_agent,
        config={
            "verifier_agent_id": verifier_agent.proposed_agent_id,
            "criteria": ["every claim cites recorded evidence", "no uncited claims in output"],
            "on_failure": "request_approval" if mission.approval_requirements.required else "fail_run",
        },
        execution_level="observe",
        risk="low",
    )
    nodes.append(verification_node)

    # 6. approval gate when required (human approval, never agent approval)
    approval_node: PlanNode | None = None
    if mission.approval_requirements.required or mission.risk_profile == "high":
        approval_node = PlanNode(
            id=_node_id(f"{seed_base}|approval"),
            kind="approval_gate",
            name="Human approval gate",
            description="Blocks delivery until the required human approvals are recorded.",
            position=PlanPosition(x=600, y=0, z=0),
            config={
                "required_role": mission.approval_requirements.roles[0] if mission.approval_requirements.roles else "reviewer",
                "required_approvals": mission.approval_requirements.required_approvals,
                "bind_to_operation_fingerprint": True,
                "allowed_operations": list(allowed),
            },
            execution_level="observe",
            risk="low",
        )
        nodes.append(approval_node)

    # 7. output + end
    output_node = PlanNode(
        id=_node_id(f"{seed_base}|output"),
        kind="output",
        name="Mission output",
        description="Final structured deliverable.",
        position=PlanPosition(x=720, y=0, z=0),
        config={"format": "json", "desired_outputs": mission.desired_outputs},
    )
    nodes.append(output_node)
    end_node = PlanNode(
        id=_node_id(f"{seed_base}|end"),
        kind="end",
        name="End",
        position=PlanPosition(x=840, y=0, z=0),
        config={"outcome": "success"},
    )
    nodes.append(end_node)

    # -- edges ----------------------------------------------------------------
    def edge(source: PlanNode, target: PlanNode, type_: str = "data", seed_slot: str = "") -> PlanEdge:
        return PlanEdge(
            id=_edge_id(f"{seed_base}|edge|{seed_slot or source.kind}-{target.kind}"),
            source_id=source.id,
            target_id=target.id,
            type=type_,  # type: ignore[arg-type]
        )

    upstream = input_node
    if context_node is not None:
        edges.append(edge(input_node, context_node))
        upstream = context_node
    if research_node is not None:
        edges.append(edge(upstream, research_node))
        upstream = research_node
    edges.append(edge(upstream, analysis_node))
    edges.append(edge(analysis_node, verification_node, "control"))
    gate_tail = verification_node
    if approval_node is not None:
        edges.append(edge(verification_node, approval_node, "approval"))
        gate_tail = approval_node
    edges.append(edge(gate_tail, output_node, "control"))
    edges.append(edge(output_node, end_node, "control"))

    agents = [a for a in [research_agent, analysis_agent, verifier_agent] if a is not None]
    return nodes, edges, agents
