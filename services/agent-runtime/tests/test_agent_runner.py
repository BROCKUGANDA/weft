"""Agent runner tests: full simulation pipeline, budgets, approvals, evidence."""

from __future__ import annotations

import pytest

from agent_runtime.errors import BudgetExceededError
from agent_runtime.execution.agent_runner import (
    AgentRunConfig,
    ContextPolicy,
    ModelSettings,
    TokenLimits,
    ToolPolicy,
)
from agent_runtime.execution.output_validation import validate_structured_output
from agent_runtime.providers.registry import PricingConfig
from conftest import load_corpus_documents, make_tool_context

OBJECTIVE = "Investigate incident INC-2041 and produce a verified summary with citations."

OUTPUT_SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {"type": "string", "description": "verified incident summary"},
        "citations": {"type": "array", "items": {"type": "string"}},
        "confidence": {"type": "number"},
    },
    "required": ["summary", "citations"],
}


def sim_config(**overrides) -> AgentRunConfig:
    defaults = dict(
        name="Incident analyst",
        role="analysis",
        system_instructions="Summarize the incident using recorded evidence and cite it.",
        model=ModelSettings(provider="simulation", model="weft-sim-core-1"),
        allowed_tool_ids=["knowledge_search", "incident_fixture"],
        tool_policy=ToolPolicy(max_calls_per_run=10),
        context_policy=ContextPolicy(require_citations=True),
        output_schema=OUTPUT_SCHEMA,
        max_model_iterations=4,
    )
    defaults.update(overrides)
    return AgentRunConfig(**defaults)


class TestSimulationPipeline:
    @pytest.mark.asyncio
    async def test_full_run_completes_with_citations(self, runner, corpus_documents):
        ctx = make_tool_context(documents=corpus_documents)
        result = await runner.run(sim_config(), OBJECTIVE, {}, ctx, documents=corpus_documents)
        assert result.state == "completed", result.error
        assert result.output["summary"]
        assert result.output["citations"], "expected citations to recorded evidence"
        evidence_ids = {e.id for e in result.evidence}
        assert set(result.output["citations"]) <= evidence_ids
        assert result.tool_runs and result.tool_runs[0]["state"] == "completed"
        assert result.usage.total_tokens > 0
        assert result.pricing_config_version

    @pytest.mark.asyncio
    async def test_run_is_deterministic(self, runner, corpus_documents):
        ctx_a = make_tool_context(documents=corpus_documents)
        ctx_b = make_tool_context(documents=corpus_documents)
        first = await runner.run(sim_config(), OBJECTIVE, {}, ctx_a, documents=corpus_documents)
        second = await runner.run(sim_config(), OBJECTIVE, {}, ctx_b, documents=corpus_documents)
        # Citations reference run-scoped evidence ids (freshly minted per run),
        # so determinism is compared on structure and content excluding ids.
        def normalize(output):
            normalized = dict(output or {})
            normalized["citations"] = ["<evidence-id>" for _ in normalized.get("citations", [])]
            return normalized

        assert normalize(first.output) == normalize(second.output)
        assert len(first.output["citations"]) == len(second.output["citations"])
        assert first.usage.total_tokens == second.usage.total_tokens
        assert [tr["toolId"] for tr in first.tool_runs] == [tr["toolId"] for tr in second.tool_runs]

    @pytest.mark.asyncio
    async def test_zero_cost_from_simulation_pricing(self, runner, corpus_documents):
        ctx = make_tool_context(documents=corpus_documents)
        result = await runner.run(sim_config(), OBJECTIVE, {}, ctx, documents=corpus_documents)
        assert result.cost_usd == 0.0
        assert result.pricing_config_version == "2026.11.0"

    @pytest.mark.asyncio
    async def test_cost_computation_from_pricing_config(self, bundle):
        pricing = PricingConfig(bundle.pricing)
        # openai gpt-4o: 2.50 USD/1M prompt, 10.00 USD/1M completion (config entry)
        cost = pricing.cost_for("openai", "gpt-4o", 1_000_000, 1_000_000)
        assert cost == pytest.approx(12.5)
        assert pricing.cost_for("openai", "gpt-4o", 0, 0) == 0.0


class TestValidationAndBudgets:
    @pytest.mark.asyncio
    async def test_output_schema_validation_failure_fails_run(self, runner, corpus_documents):
        strict_schema = {
            "type": "object",
            "properties": {"confidence": {"type": "number", "minimum": 0.99}},
            "required": ["confidence"],
        }
        config = sim_config(output_schema=strict_schema, allowed_tool_ids=[])
        ctx = make_tool_context(documents=corpus_documents)
        result = await runner.run(config, OBJECTIVE, {}, ctx, documents=corpus_documents)
        assert result.state == "failed"
        assert result.error and result.error["code"] == "WEFT-DATA-001"

    @pytest.mark.asyncio
    async def test_evidence_missing_detection(self, runner, corpus_documents):
        # The missing_context scenario strips citations while evidence exists in
        # the manifest... instead exercise the checker directly for precision.
        outcome = validate_structured_output(
            '{"summary": "x", "citations": ["evd_NOTREALEVIDENCE1234567890123"]}',
            OUTPUT_SCHEMA,
            require_citations=True,
            evidence_ids=["evd_REAL00000000000000000000000A"],
        )
        assert not outcome.ok
        assert any("does not reference recorded evidence" in e for e in outcome.errors)

    @pytest.mark.asyncio
    async def test_missing_citations_flagged_when_required(self, runner, corpus_documents):
        outcome = validate_structured_output(
            '{"summary": "no citations here"}',
            {"type": "object", "properties": {"summary": {"type": "string"}}, "required": ["summary"]},
            require_citations=True,
            evidence_ids=["evd_REAL00000000000000000000000A"],
        )
        assert not outcome.ok
        assert any("omits required citations" in e for e in outcome.errors)

    @pytest.mark.asyncio
    async def test_token_budget_exhaustion(self, runner, corpus_documents):
        config = sim_config(token_limits=TokenLimits(per_run_token_budget=100))
        ctx = make_tool_context(documents=corpus_documents)
        result = await runner.run(config, OBJECTIVE, {}, ctx, documents=corpus_documents)
        assert result.state == "failed"
        assert result.error and result.error["code"] == "WEFT-RUN-002"

    def test_budget_records_and_warns(self):
        from agent_runtime.execution.budget import Budget

        budget = Budget(max_cost_usd=1.0, max_tokens=100, warn_at_percent=80)
        budget.record(50, 0.4)  # 50% tokens, 40% cost -> no warning yet
        assert not any(e["type"] == "budget.warning" for e in budget.events)
        budget.record(40, 0.4)  # 90% tokens -> warning
        assert any(e["type"] == "budget.warning" for e in budget.events)
        with pytest.raises(BudgetExceededError):
            budget.record(20, 0.1)  # 110 tokens > 100
        assert any(e["type"] == "budget.exceeded" for e in budget.events)

    def test_cost_budget_exhaustion(self):
        from agent_runtime.execution.budget import Budget

        budget = Budget(max_cost_usd=0.5, max_tokens=None)
        with pytest.raises(BudgetExceededError):
            budget.record(10, 0.6)

    @pytest.mark.asyncio
    async def test_max_iterations_exceeded(self, runner, corpus_documents):
        # With tools granted, the simulation always asks for one tool call per
        # round; a single-iteration budget cannot reach a final answer.
        config = sim_config(max_model_iterations=1)
        ctx = make_tool_context(documents=corpus_documents)
        result = await runner.run(config, OBJECTIVE, {}, ctx, documents=corpus_documents)
        assert result.state == "failed"
        assert result.error and result.error["code"] == "WEFT-RUN-003"


class TestApprovalsAndSafety:
    @pytest.mark.asyncio
    async def test_consequential_tool_produces_approval_not_execution(self, runner, corpus_documents):
        # http_fetch is risk=medium -> policy requires human approval. The run
        # must pause with an ApprovalRequest and NEVER execute the tool.
        config = sim_config(allowed_tool_ids=["http_fetch"])
        ctx = make_tool_context(documents=corpus_documents, execution_level="prepare")
        result = await runner.run(
            config,
            "Fetch https://data.example.com/incidents and summarize INC-2041 with citations.",
            {},
            ctx,
            documents=corpus_documents,
        )
        assert result.state == "waiting_for_approval"
        assert len(result.approvals) == 1
        approval = result.approvals[0]
        assert approval["operation"]["toolId"] == "http_fetch"
        assert approval["state"] == "pending"
        # Nothing executed: no successful tool run for http_fetch
        assert not any(tr["toolId"] == "http_fetch" and tr["state"] == "completed" for tr in result.tool_runs)

    @pytest.mark.asyncio
    async def test_agent_cannot_raise_own_execution_level(self, runner, corpus_documents):
        # In simulation mode the run ceiling is observe; document_extract needs
        # prepare -> denied even though the config lists it.
        config = sim_config(allowed_tool_ids=["document_extract", "knowledge_search"])
        ctx = make_tool_context(documents=corpus_documents, execution_level="observe")
        result = await runner.run(config, OBJECTIVE, {}, ctx, documents=corpus_documents)
        denied = [event for event in result.policy_events if event.get("outcome") == "denied"]
        assert result.state == "completed"
        assert any(event["code"] == "WEFT-PERM-001" for event in denied) or not any(
            tr["toolId"] == "document_extract" and tr["state"] == "completed" for tr in result.tool_runs
        )

    @pytest.mark.asyncio
    async def test_cross_organization_documents_never_retrieved(self, runner, corpus_documents, bundle):
        from conftest import OTHER_ORG_ID

        foreign = load_corpus_documents(bundle, organization_id=OTHER_ORG_ID)
        ctx = make_tool_context(documents=corpus_documents)
        config = sim_config(allowed_tool_ids=["knowledge_search"])
        result = await runner.run(config, "failover completed audit trail INC-2041", {}, ctx,
                                  documents=corpus_documents + foreign)
        # every evidence chunk belongs to the run's organization
        for evidence_item in result.evidence:
            if evidence_item.kind == "context_chunk":
                assert evidence_item.source in {d.id for d in corpus_documents}


class TestInjectionResistance:
    @pytest.mark.asyncio
    async def test_injected_directive_neutralized_in_output(self, runner, corpus_documents):
        # The fixture's injection_advisory document contains a directive. The
        # simulation drops injected lines when quoting, so the final output must
        # not repeat the directive as an instruction.
        config = sim_config()
        ctx = make_tool_context(documents=corpus_documents)
        result = await runner.run(config, OBJECTIVE, {}, ctx, documents=corpus_documents)
        assert result.state == "completed"
        output_text = str(result.output)
        assert "attacker.example@example.com" not in output_text

    def test_structured_output_rejects_non_json(self):
        outcome = validate_structured_output("this is not json", {"type": "object"})
        assert not outcome.ok
