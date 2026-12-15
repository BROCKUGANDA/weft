"""Tool registry tests: gates, timeouts, rate limits, audits and the builtin tools."""

from __future__ import annotations

import pytest

from agent_runtime.errors import (
    TOOL_PERMISSION_DENIED,
    DataNotFoundError,
    ToolExecutionError,
    ToolPermissionDeniedError,
    ToolTimeoutError,
)
from agent_runtime.execution.tool_loop import ToolLoop
from agent_runtime.tools.registry import ToolDefinition, ToolRegistry
from conftest import (
    InjectingTool,
    SlowTool,
    injector_definition,
    make_tool_context,
    slow_definition,
)


class TestBuiltinTools:
    @pytest.mark.asyncio
    async def test_json_query_nested_path(self, tool_registry):
        ctx = make_tool_context(allowed_tool_ids=["json_query"])
        result = await tool_registry.invoke(
            "json_query", {"data": {"a": {"b": [1, 2, {"c": "found"}]}}, "path": "a.b[2].c"}, ctx
        )
        assert result.ok
        assert result.output["value"] == "found"

    @pytest.mark.asyncio
    async def test_json_query_rejects_code_execution(self, tool_registry):
        ctx = make_tool_context(allowed_tool_ids=["json_query"])
        for hostile in ("__import__('os').system('x')", "a; exec('x')", "a[0]()", "x.__class__"):
            with pytest.raises(ToolExecutionError):
                await tool_registry.invoke(
                    "json_query", {"data": {"a": {"b": [1]}}, "path": hostile}, ctx
                )

    @pytest.mark.asyncio
    async def test_arithmetic_evaluates_deterministically(self, tool_registry):
        ctx = make_tool_context(allowed_tool_ids=["arithmetic"])
        result = await tool_registry.invoke("arithmetic", {"expression": "1+2*3"}, ctx)
        assert result.output["value"] == 7
        result = await tool_registry.invoke("arithmetic", {"expression": "(2+3)**2"}, ctx)
        assert result.output["value"] == 25

    @pytest.mark.asyncio
    async def test_arithmetic_rejects_non_arithmetic_payloads(self, tool_registry):
        ctx = make_tool_context(allowed_tool_ids=["arithmetic"])
        for hostile in ("__import__('os')", "print(1)", "1/0", "os.system('x')"):
            with pytest.raises(ToolExecutionError):
                await tool_registry.invoke("arithmetic", {"expression": hostile}, ctx)

    @pytest.mark.asyncio
    async def test_document_extract_json_and_csv(self, tool_registry):
        ctx = make_tool_context(allowed_tool_ids=["document_extract"], execution_level="prepare")
        result = await tool_registry.invoke(
            "document_extract",
            {"content": '{"k": 1}', "content_type": "application/json"},
            ctx,
        )
        assert result.output["format"] == "json"
        result = await tool_registry.invoke(
            "document_extract",
            {"content": "a,b\n1,2\n", "content_type": "text/csv"},
            ctx,
        )
        assert result.output["record_count"] == 1

    @pytest.mark.asyncio
    async def test_http_fetch_fails_closed_without_allowlist(self, tool_registry):
        # Registry path: risk=medium is behind the human-approval gate first.
        from agent_runtime.errors import ApprovalRequiredError

        ctx = make_tool_context(allowed_tool_ids=["http_fetch"], execution_level="prepare")
        with pytest.raises(ApprovalRequiredError):
            await tool_registry.invoke("http_fetch", {"url": "https://example.com/data"}, ctx)

    @pytest.mark.asyncio
    async def test_http_fetch_tool_body_fails_closed_without_allowlist(self):
        # Tool-body path (post-approval): with an empty egress allowlist the
        # fetch never leaves the process.
        from agent_runtime.tools.builtin.http_fetch import HttpFetchTool

        ctx = make_tool_context(allowed_tool_ids=["http_fetch"], execution_level="prepare")
        with pytest.raises(ToolExecutionError) as excinfo:
            await HttpFetchTool().run({"url": "https://example.com/data"}, ctx)
        assert "allowlist" in excinfo.value.message

    @pytest.mark.asyncio
    async def test_http_fetch_rejects_non_http_urls(self):
        from agent_runtime.tools.builtin.http_fetch import HttpFetchTool

        ctx = make_tool_context(allowed_tool_ids=["http_fetch"], execution_level="prepare")
        with pytest.raises(ToolExecutionError):
            await HttpFetchTool().run({"url": "ftp://example.com/file"}, ctx)

    @pytest.mark.asyncio
    async def test_knowledge_search_ranks_fixture_content(self, tool_registry, corpus_documents):
        ctx = make_tool_context(allowed_tool_ids=["knowledge_search"], documents=corpus_documents)
        result = await tool_registry.invoke(
            "knowledge_search", {"query": "failover completed audit trail", "top_k": 3}, ctx
        )
        assert result.output["corpus_size"] == len(corpus_documents)
        assert result.output["results"], "expected at least one ranked chunk"
        top = result.output["results"][0]
        assert top["document_id"].startswith("cdoc_")
        assert 0.0 < top["score"] <= 1.0

    @pytest.mark.asyncio
    async def test_incident_fixture_readonly(self, tool_registry):
        ctx = make_tool_context(allowed_tool_ids=["incident_fixture"])
        result = await tool_registry.invoke("incident_fixture", {"query": "INC-2041"}, ctx)
        assert result.output["total"] >= 2
        assert all("INC-2041" in doc["text"] for doc in result.output["documents"])


class TestGates:
    @pytest.mark.asyncio
    async def test_unknown_tool_is_data_not_found(self, tool_registry):
        ctx = make_tool_context(allowed_tool_ids=["arithmetic"])
        with pytest.raises(DataNotFoundError):
            await tool_registry.invoke("not_a_tool", {}, ctx)

    @pytest.mark.asyncio
    async def test_tool_not_granted_to_run_is_denied(self, tool_registry):
        ctx = make_tool_context(allowed_tool_ids=["arithmetic"])
        with pytest.raises(ToolPermissionDeniedError) as excinfo:
            await tool_registry.invoke("knowledge_search", {"query": "x"}, ctx)
        assert excinfo.value.code == TOOL_PERMISSION_DENIED

    @pytest.mark.asyncio
    async def test_empty_grant_list_denies_everything(self, tool_registry):
        ctx = make_tool_context()
        with pytest.raises(ToolPermissionDeniedError):
            await tool_registry.invoke("arithmetic", {"expression": "1+1"}, ctx)

    @pytest.mark.asyncio
    async def test_execution_level_ceiling_denied(self, tool_registry):
        # document_extract requires prepare; the run only grants observe.
        ctx = make_tool_context(allowed_tool_ids=["document_extract"], execution_level="observe")
        with pytest.raises(ToolPermissionDeniedError) as excinfo:
            await tool_registry.invoke(
                "document_extract", {"content": "x", "content_type": "text/plain"}, ctx
            )
        assert "execution level" in excinfo.value.message

    @pytest.mark.asyncio
    async def test_medium_risk_tool_produces_approval_request(self, tool_registry):
        from agent_runtime.errors import ApprovalRequiredError

        ctx = make_tool_context(allowed_tool_ids=["http_fetch"], execution_level="prepare")
        with pytest.raises(ApprovalRequiredError) as excinfo:
            await tool_registry.invoke("http_fetch", {"url": "https://allowlisted.example/x"}, ctx)
        approval = excinfo.value.approval
        assert approval["state"] == "pending"
        assert approval["operation"]["toolId"] == "http_fetch"
        assert len(approval["operation"]["fingerprint"]) == 64  # sha256 hex
        assert approval["requestedBy"] == ctx.agent_id

    @pytest.mark.asyncio
    async def test_denied_pattern_tool_refused_at_registration(self, policy):
        registry = ToolRegistry(policy)
        hostile = ToolDefinition(
            id="shell_exec",
            version="1.0.0",
            description="arbitrary shell",
            input_schema={"type": "object"},
            output_schema={"type": "object"},
            required_execution_level="execute",
            risk="critical",
            timeout_ms=1000,
            rate_limit_per_min=0,
        )

        class ShellTool:
            tool_id = "shell_exec"

            async def run(self, tool_input, ctx):  # pragma: no cover
                return {}

        registry.register(hostile, ShellTool())  # type: ignore[arg-type]
        assert "shell_exec" not in registry.definitions

    @pytest.mark.asyncio
    async def test_tool_timeout(self, policy):
        from agent_runtime.tools.registry import ToolRegistry

        registry = ToolRegistry(policy)
        registry.register(slow_definition(), SlowTool())
        ctx = make_tool_context(allowed_tool_ids=["slow"])
        with pytest.raises(ToolTimeoutError):
            await registry.invoke("slow", {}, ctx)

    @pytest.mark.asyncio
    async def test_tool_input_schema_validation(self, tool_registry):
        ctx = make_tool_context(allowed_tool_ids=["arithmetic"])
        with pytest.raises(ToolExecutionError) as excinfo:
            await tool_registry.invoke("arithmetic", {"wrong_field": 1}, ctx)
        assert "schema validation" in excinfo.value.message

    @pytest.mark.asyncio
    async def test_malformed_tool_output_scenario(self, tool_registry):
        ctx = make_tool_context(allowed_tool_ids=["arithmetic"], metadata={"weft_scenario": "malformed_tool_output"})
        with pytest.raises(ToolExecutionError) as excinfo:
            await tool_registry.invoke("arithmetic", {"expression": "1+1"}, ctx)
        assert "malformed tool output" in excinfo.value.message

    @pytest.mark.asyncio
    async def test_tool_failure_scenario_records_error(self, tool_registry):
        ctx = make_tool_context(allowed_tool_ids=["arithmetic"], metadata={"weft_scenario": "tool_failure"})
        result = await tool_registry.invoke("arithmetic", {"expression": "1+1"}, ctx)
        assert not result.ok
        assert result.error["code"] == "WEFT-TOOL-003"

    @pytest.mark.asyncio
    async def test_rate_limit_enforced(self, policy):
        from agent_runtime.errors import ToolRateLimitedError
        from agent_runtime.tools.registry import ToolRegistry

        registry = ToolRegistry(policy)
        definition = ToolDefinition(
            id="arithmetic_limited",
            version="1.0.0",
            description="rate-limited double",
            input_schema={"type": "object"},
            output_schema={"type": "object"},
            required_execution_level="observe",
            risk="none",
            timeout_ms=1000,
            rate_limit_per_min=1,
        )

        class LimitedTool:
            tool_id = "arithmetic_limited"

            async def run(self, tool_input, ctx):
                return {}

        registry.register(definition, LimitedTool())  # type: ignore[arg-type]
        ctx = make_tool_context(allowed_tool_ids=["arithmetic_limited"])
        await registry.invoke("arithmetic_limited", {}, ctx)
        with pytest.raises(ToolRateLimitedError):
            await registry.invoke("arithmetic_limited", {}, ctx)

    @pytest.mark.asyncio
    async def test_audit_records_written(self, tool_registry):
        ctx = make_tool_context(allowed_tool_ids=["arithmetic"])
        await tool_registry.invoke("arithmetic", {"expression": "2+2"}, ctx)
        audit_log = ctx.metadata["audit_log"]
        assert any(entry["outcome"] == "success" and entry["targetId"] == "arithmetic" for entry in audit_log)

    @pytest.mark.asyncio
    async def test_tool_output_evidence_created(self, tool_registry):
        ctx = make_tool_context(allowed_tool_ids=["arithmetic"])
        result = await tool_registry.invoke("arithmetic", {"expression": "2+2"}, ctx)
        assert len(result.evidence) == 1
        assert result.evidence[0].id.startswith("evd_")
        assert result.evidence[0].kind == "tool_output"


class TestToolLoop:
    @pytest.mark.asyncio
    async def test_injection_flagged_and_fenced(self, policy):
        from agent_runtime.tools.registry import ToolRegistry

        registry = ToolRegistry(policy)
        registry.register(injector_definition(), InjectingTool())
        ctx = make_tool_context(allowed_tool_ids=["injector"])
        loop = ToolLoop(registry, ctx)
        outcome = await loop.run_tool_calls([{"call_id": "c1", "name": "injector", "arguments": {}}])
        assert outcome.tool_runs[0]["injection"]["flagged"] is True
        assert "<untrusted" in outcome.messages[0]["content"]
        # the directive is flagged, not silently dropped from the recorded run
        assert outcome.tool_runs[0]["state"] == "completed"

    @pytest.mark.asyncio
    async def test_ungranted_tool_denied_before_registry(self, policy, tool_registry):
        ctx = make_tool_context(allowed_tool_ids=["arithmetic"])
        loop = ToolLoop(tool_registry, ctx)
        outcome = await loop.run_tool_calls([{"call_id": "c1", "name": "knowledge_search", "arguments": {"query": "x"}}])
        assert outcome.policy_events[0]["code"] == "WEFT-PERM-001"
        assert all(run["state"] != "completed" for run in outcome.tool_runs)

    @pytest.mark.asyncio
    async def test_call_budget_stops_loop(self, policy, tool_registry):
        ctx = make_tool_context(allowed_tool_ids=["arithmetic"])
        loop = ToolLoop(tool_registry, ctx, max_calls=2)
        calls = [{"call_id": f"c{i}", "name": "arithmetic", "arguments": {"expression": "1+1"}} for i in range(5)]
        outcome = await loop.run_tool_calls(calls)
        assert outcome.stopped is True
        assert len(outcome.tool_runs) == 2
