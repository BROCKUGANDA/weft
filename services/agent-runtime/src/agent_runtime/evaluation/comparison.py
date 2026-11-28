"""Candidate comparison + export (measured numbers only)."""

from __future__ import annotations

import csv
import io
import json
from typing import Any

from agent_runtime.evaluation.engine import EvaluationRunOut


def comparison_table(run: EvaluationRunOut) -> list[dict[str, Any]]:
    """Per-candidate measured comparison rows."""
    rows: list[dict[str, Any]] = []
    for candidate, metrics in run.summary.items():
        results = [r for r in run.results if r.candidate == candidate]
        rows.append(
            {
                "candidate": candidate,
                "pass_rate": metrics.get("passRate", 0.0),
                "avg_latency_ms": metrics.get("avgLatencyMs", 0.0),
                "avg_cost_usd": metrics.get("avgCostUsd", 0.0),
                "cases": len(results),
                "scenarios": sorted({r.scenario for r in results}),
            }
        )
    rows.sort(key=lambda row: (-row["pass_rate"], row["avg_cost_usd"]))
    return rows


def export_json(run: EvaluationRunOut) -> str:
    return json.dumps(
        {"runId": run.run_id, "suiteName": run.suite_name, "comparison": comparison_table(run),
         "results": [r.to_dict() for r in run.results]},
        indent=2,
        sort_keys=True,
    )


def export_csv(run: EvaluationRunOut) -> str:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["candidate", "case", "scenario", "passed", "latency_ms", "tokens", "cost_usd", "failure_reason"])
    for result in run.results:
        writer.writerow(
            [
                result.candidate,
                result.case_name,
                result.scenario,
                result.passed,
                round(result.latency_ms, 3),
                result.tokens,
                f"{result.cost_usd:.8f}",
                result.failure_reason or "",
            ]
        )
    return buffer.getvalue()
