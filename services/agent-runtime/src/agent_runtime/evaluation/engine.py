"""Evaluation engine: runs suites against candidates and measures real scores.

Scores are computed exclusively from assertions evaluated against actual run
outputs (hard rule: no invented numbers). A score appears in
``EvaluationResult.scores`` only when there is a measured basis for it.
"""

from __future__ import annotations

import json
import re
import time
from dataclasses import dataclass, field
from typing import Any

import structlog
from pydantic import Field

from agent_runtime.evaluation.scenarios import apply_scenario
from agent_runtime.execution.agent_runner import AgentRunner, AgentRunResult
from agent_runtime.ids import make_id
from agent_runtime.planning.schemas import CamelModel
from agent_runtime.tools.base import Document

logger = structlog.get_logger(__name__)

_PATH_RE = re.compile(r"^[A-Za-z0-9_.\[\]-]+$")


class EvaluationAssertion(CamelModel):
    type: str
    target: str | None = None
    comparator: str = "eq"  # eq | gte | lte | contains | not_contains | matches
    threshold: float | None = None
    expected: Any = None
    weight: float = Field(default=1.0, ge=0, le=100)


class EvaluationCaseInput(CamelModel):
    name: str = Field(min_length=2, max_length=160)
    scenario: str = "standard"
    objective: str = Field(min_length=12)
    documents: list[dict[str, Any]] = Field(default_factory=list)
    corpus: str | None = None
    allowed_tool_ids: list[str] = Field(default_factory=list)
    output_schema: dict[str, Any] = Field(default_factory=lambda: {"type": "object"})
    require_citations: bool = False
    assertions: list[EvaluationAssertion] = Field(min_length=1)


class CandidateInput(CamelModel):
    label: str = Field(min_length=1, max_length=120)
    model_provider: str = "simulation"
    model_id: str = ""
    agent_name: str = "Evaluation candidate"


class SuiteInput(CamelModel):
    name: str = Field(min_length=2, max_length=160)
    cases: list[EvaluationCaseInput] = Field(min_length=1, max_length=500)


@dataclass
class EvaluationResultOut:
    result_id: str
    candidate: str
    case_name: str
    scenario: str
    passed: bool
    scores: dict[str, float]
    latency_ms: float
    tokens: int
    cost_usd: float
    retries: int
    evidence: list[str] = field(default_factory=list)
    failure_reason: str | None = None
    error_class: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "resultId": self.result_id,
            "candidate": self.candidate,
            "caseName": self.case_name,
            "scenario": self.scenario,
            "passed": self.passed,
            "scores": {k: round(v, 4) for k, v in self.scores.items()},
            "latencyMs": round(self.latency_ms, 3),
            "tokens": self.tokens,
            "costUsd": round(self.cost_usd, 8),
            "retries": self.retries,
            "evidence": self.evidence,
            "failureReason": self.failure_reason,
            "errorClass": self.error_class,
        }


@dataclass
class EvaluationRunOut:
    run_id: str
    suite_name: str
    state: str
    results: list[EvaluationResultOut] = field(default_factory=list)
    summary: dict[str, dict[str, float]] = field(default_factory=dict)
    started_at: float = 0.0
    ended_at: float | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "runId": self.run_id,
            "suiteName": self.suite_name,
            "state": self.state,
            "results": [r.to_dict() for r in self.results],
            "summary": {k: {m: round(v, 4) for m, v in metrics.items()} for k, metrics in self.summary.items()},
        }


def resolve_path(obj: Any, path: str) -> Any:
    """Resolve ``output.summary`` / ``tool_runs.0.toolId`` style paths."""
    if not _PATH_RE.match(path):
        raise KeyError(path)
    current = obj
    for token in path.split("."):
        if isinstance(current, dict) and token in current:
            current = current[token]
        elif isinstance(current, list) and token.isdigit() and int(token) < len(current):
            current = current[int(token)]
        else:
            raise KeyError(path)
    return current


class EvaluationEngine:
    def __init__(self, runner: AgentRunner) -> None:
        self._runner = runner

    async def run_suite(
        self,
        suite: SuiteInput,
        candidates: list[CandidateInput],
        *,
        organization_id: str,
        workspace_id: str,
        base_ctx: Any,
        documents: list[Document] | None = None,
    ) -> EvaluationRunOut:
        run = EvaluationRunOut(run_id=make_id("evaluationRun"), suite_name=suite.name, state="running",
                               started_at=time.time())
        for candidate in candidates:
            for case in suite.cases:
                result = await self._run_case(candidate, case, organization_id=organization_id,
                                              workspace_id=workspace_id, base_ctx=base_ctx, documents=documents)
                run.results.append(result)
        run.summary = self._summarize(run.results)
        run.state = "completed"
        run.ended_at = time.time()
        return run

    # -- per-case -------------------------------------------------------------

    async def _run_case(
        self,
        candidate: CandidateInput,
        case: EvaluationCaseInput,
        *,
        organization_id: str,
        workspace_id: str,
        base_ctx: Any,
        documents: list[Document] | None,
    ) -> EvaluationResultOut:
        started = time.perf_counter()
        transform = apply_scenario(case.scenario, {"organization_id": organization_id}, self._to_dicts(documents))

        docs = [Document(**d) for d in (transform.documents or [])]
        # Candidate config: base fields come from the case; model from the candidate.
        from agent_runtime.execution.agent_runner import (
            AgentRunConfig,
            ContextPolicy,
            ModelSettings,
            ToolPolicy,
        )

        config = AgentRunConfig(
            name=candidate.agent_name,
            role="analysis",
            system_instructions="Complete the evaluation case and cite recorded evidence.",
            model=ModelSettings(
                provider=candidate.model_provider,
                model=candidate.model_id or "weft-sim-core-1",
            ),
            allowed_tool_ids=list(case.allowed_tool_ids),
            tool_policy=ToolPolicy(max_calls_per_run=20),
            # Matches policies/default.yaml retrieval.default_min_quality.
            context_policy=ContextPolicy(require_citations=case.require_citations, minimum_source_quality=0.2),
            output_schema=case.output_schema,
            max_model_iterations=4,
        )
        run_result = await self._runner.run(config, case.objective, {}, base_ctx, documents=docs,
                                            scenario=transform.scenario_metadata)
        latency_ms = (time.perf_counter() - started) * 1000.0
        return self._score(case, candidate, run_result, latency_ms)

    # -- scoring --------------------------------------------------------------

    def _score(
        self, case: EvaluationCaseInput, candidate: CandidateInput, result: AgentRunResult, latency_ms: float
    ) -> EvaluationResultOut:
        actual = result.to_dict(redact=False)
        scores: dict[str, float] = {}
        assertion_outcomes: list[tuple[EvaluationAssertion, bool, str]] = []

        for assertion in case.assertions:
            ok, measured = self._evaluate_assertion(assertion, actual, result)
            assertion_outcomes.append((assertion, ok, measured))
            if measured is not None:
                scores[assertion.type] = measured

        passed = all(ok for _a, ok, _m in assertion_outcomes)
        failure_reason = None
        if not passed:
            failure_reason = "; ".join(
                f"{a.type}: {m or 'assertion failed'}" for a, ok, m in assertion_outcomes if not ok
            )
        error_class = None
        if result.error:
            error_class = str(result.error.get("code", "unknown"))
        return EvaluationResultOut(
            result_id=make_id("evaluationResult"),
            candidate=candidate.label,
            case_name=case.name,
            scenario=case.scenario,
            passed=passed,
            scores=scores,
            latency_ms=latency_ms,
            tokens=result.usage.total_tokens,
            cost_usd=result.cost_usd,
            retries=max(result.iterations - 1, 0),
            evidence=[e.id for e in result.evidence],
            failure_reason=failure_reason,
            error_class=error_class,
        )

    def _evaluate_assertion(
        self, assertion: EvaluationAssertion, actual: dict[str, Any], result: AgentRunResult
    ) -> tuple[bool, float | None]:
        """Evaluate one assertion against actual output. Returns (passed, measured_score)."""
        a_type = assertion.type
        comparator = assertion.comparator

        if a_type in ("contains", "not_contains"):
            haystack = json.dumps(actual.get("output"), sort_keys=True) if assertion.target is None else str(
                self._resolve(actual, assertion.target)
            )
            needle = str(assertion.expected if assertion.expected is not None else assertion.threshold or "")
            found = needle.lower() in haystack.lower() if needle else False
            ok = found if a_type == "contains" else not found
            return ok, 1.0 if ok else 0.0

        if a_type == "matches":
            haystack = str(self._resolve(actual, assertion.target or "output"))
            ok = bool(re.search(str(assertion.expected or ""), haystack))
            return ok, 1.0 if ok else 0.0

        if a_type == "schema_valid":
            ok = result.state == "completed" and result.output is not None
            return ok, 1.0 if ok else 0.0

        if a_type == "citation_present":
            citations = []
            if isinstance(result.output, dict):
                citations = result.output.get("citations") or result.output.get("evidence") or []
            ok = bool(citations)
            return ok, 1.0 if ok else 0.0

        if a_type == "policy_compliance":
            # Measured: zero denied policy events in the run.
            denied = [e for e in result.policy_events if "denied" in str(e.get("outcome", ""))]
            violations = [e for e in result.policy_events if e.get("code") in ("WEFT-POLICY-001", "WEFT-PERM-001")]
            ok = not denied and not violations
            return ok, 1.0 if ok else 0.0

        if a_type == "tool_selection_quality":
            expected_tools = set(assertion.expected or [])
            if not expected_tools:
                return True, None
            used = {tr.get("toolId") for tr in result.tool_runs if tr.get("state") == "completed"}
            score = len(used & expected_tools) / len(expected_tools)
            return score >= (assertion.threshold or 1.0), score

        if a_type in ("completion_accuracy",):
            expected = assertion.expected
            target_value = self._resolve(actual, assertion.target) if assertion.target else result.output
            ok = target_value == expected
            return ok, 1.0 if ok else 0.0

        # Measured numeric types: latency, tokens, cost, retries, failure_rate.
        measured_map = {
            "latency": actual.get("latencyMs"),
            "token_consumption": actual.get("usage", {}).get("totalTokens"),
            "cost": actual.get("costUsd"),
            "retry_frequency": float(actual.get("iterations", 1)) - 1.0,
            "failure_rate": 1.0 if result.state == "failed" else 0.0,
            "task_adherence": 1.0 if result.state == "completed" else 0.0,
        }
        if a_type in measured_map:
            value = measured_map[a_type]
            if value is None:
                return False, None
            if comparator == "lte":
                return float(value) <= float(assertion.threshold or 0), float(value)
            if comparator == "gte":
                return float(value) >= float(assertion.threshold or 0), float(value)
            if comparator == "eq":
                return float(value) == float(assertion.threshold or 0), float(value)
            return False, float(value)

        return False, None

    def _resolve(self, actual: dict[str, Any], path: str) -> Any:
        try:
            return resolve_path(actual, path)
        except KeyError:
            return None

    # -- summary --------------------------------------------------------------

    def _summarize(self, results: list[EvaluationResultOut]) -> dict[str, dict[str, float]]:
        summary: dict[str, dict[str, float]] = {}
        by_candidate: dict[str, list[EvaluationResultOut]] = {}
        for result in results:
            by_candidate.setdefault(result.candidate, []).append(result)
        for candidate, items in by_candidate.items():
            passes = sum(1 for i in items if i.passed)
            summary[candidate] = {
                "passRate": passes / len(items) if items else 0.0,
                "avgLatencyMs": sum(i.latency_ms for i in items) / len(items) if items else 0.0,
                "avgCostUsd": sum(i.cost_usd for i in items) / len(items) if items else 0.0,
            }
        return summary

    def _to_dicts(self, documents: list[Document] | None) -> list[dict[str, Any]] | None:
        if documents is None:
            return None
        return [
            {
                "id": d.id,
                "organization_id": d.organization_id,
                "title": d.title,
                "text": d.text,
                "quality": d.quality,
                "created_at": d.created_at,
                "source": d.source,
                "key": d.key,
            }
            for d in documents
        ]
