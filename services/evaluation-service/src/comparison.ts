/** Candidate comparison derived from recorded evaluation results. */
import type { EvaluationResult } from '@weft/shared-types';

export interface CandidateSummary {
  label: string;
  passRate: number;
  /** Failed cases / total cases for this candidate. */
  failureRate: number;
  avgLatencyMs: number;
  avgCostUsd: number;
  avgTokens: number;
  avgRetries: number;
  cases: number;
}

export interface ComparisonRow {
  metric: 'passRate' | 'avgLatencyMs' | 'avgCostUsd' | 'avgTokens' | 'avgRetries';
  values: Record<string, number>;
  /** First label holding the best value (even on a tie / all-zero). */
  bestLabel: string;
  /** Unique winner label, or null when tied. */
  winner: string | null;
  reason?: string;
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
      failureRate: list.length ? list.filter((r) => !r.passed).length / list.length : 0,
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

/**
 * Builds a comparison table. Lower is better for cost/latency/tokens/retries.
 * `bestLabel` is the first label holding the best value (including all-zero
 * tables); `winner` is that label only when the best value is unique —
 * ties yield `winner: null` with `reason: 'tie'`.
 */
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
      if (better) {
        bestValue = value;
        bestLabel = label;
      }
    }
    const leaders = Object.entries(values).filter(([, v]) => v === bestValue).map(([label]) => label);
    const winner = leaders.length === 1 ? leaders[0]! : null;
    return { metric, values, bestLabel, winner, ...(winner === null && leaders.length > 1 ? { reason: 'tie' } : {}) };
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
