/** Candidate comparison derived from recorded evaluation results. */
import type { EvaluationResult } from '@weft/shared-types';

export interface CandidateSummary {
  label: string;
  passRate: number;
  avgLatencyMs: number;
  avgCostUsd: number;
  avgTokens: number;
  avgRetries: number;
  cases: number;
}

export interface ComparisonRow {
  metric: 'passRate' | 'avgLatencyMs' | 'avgCostUsd' | 'avgTokens' | 'avgRetries';
  values: Record<string, number>;
  bestLabel: string;
}

export function summarize(
  results: EvaluationResult[],
  labels: Record<string, string>,
): Record<string, CandidateSummary> {
  const byCandidate = new Map<string, EvaluationResult[]>();
  for (const result of results) {
    const list = byCandidate.get(result.agentVersionId) ?? [];
    list.push(result);
    byCandidate.set(result.agentVersionId, list);
  }
  const out: Record<string, CandidateSummary> = {};
  for (const [candidateId, list] of byCandidate) {
    out[labels[candidateId] ?? candidateId] = {
      label: labels[candidateId] ?? candidateId,
      passRate: list.length ? list.filter((r) => r.passed).length / list.length : 0,
      avgLatencyMs: average(list.map((r) => r.latencyMs)),
      avgCostUsd: average(list.map((r) => r.costUsd)),
      avgTokens: average(list.map((r) => r.tokens)),
      avgRetries: average(list.map((r) => r.retries)),
      cases: list.length,
    };
  }
  return out;
}

function average(values: number[]): number {
  if (!values.length) return 0;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 1000) / 1000;
}

/** Builds a comparison table. Lower is better for cost/latency/tokens/retries. */
export function compare(summaries: Record<string, CandidateSummary>): ComparisonRow[] {
  const metrics: ComparisonRow['metric'][] = ['passRate', 'avgLatencyMs', 'avgCostUsd', 'avgTokens', 'avgRetries'];
  return metrics.map((metric) => {
    const values: Record<string, number> = {};
    let bestLabel = '';
    let bestValue = metric === 'passRate' ? -Infinity : Infinity;
    for (const [label, summary] of Object.entries(summaries)) {
      const value = summary[metric];
      values[label] = value;
      const better = metric === 'passRate' ? value > bestValue : value < bestValue;
      if (better && value !== 0) {
        bestValue = value;
        bestLabel = label;
      }
    }
    return { metric, values, bestLabel };
  });
}

export function exportComparison(summaries: Record<string, CandidateSummary>): string {
  return JSON.stringify(
    {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      note: 'All values are measured from recorded evaluation results.',
      summaries,
      comparison: compare(summaries),
    },
    null,
    2,
  );
}
