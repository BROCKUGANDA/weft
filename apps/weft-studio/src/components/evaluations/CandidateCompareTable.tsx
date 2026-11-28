'use client';

import { Glyph } from '@/components/glyph/Glyph';
import type { EvaluationComparison } from '@/lib/api/domain';
import { formatPercent, formatUsd, formatDurationMs } from '@/lib/format';

/**
 * Candidate comparison table: one row per metric, one column per candidate.
 * Winner cells carry a glyph + label, never color alone.
 */
export function CandidateCompareTable({ comparison }: { comparison: EvaluationComparison }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border" data-testid="candidate-compare">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-border bg-surface-raised">
            <th scope="col" className="px-3 py-2 type-micro-label uppercase text-text-secondary">
              Metric
            </th>
            {comparison.candidates.map((candidate) => (
              <th key={candidate.label} scope="col" className="px-3 py-2 type-micro-label uppercase text-text-secondary">
                {candidate.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {comparison.metrics.map((metric) => (
            <tr key={metric.type} className="border-b border-border/60 last:border-b-0">
              <td className="px-3 py-2.5 type-body-small text-text-primary">
                {metric.type.replace(/_/g, ' ')}
                <span className="ml-2 type-caption text-text-tertiary">
                  {metric.higherIsBetter ? 'higher better' : 'lower better'}
                </span>
              </td>
              {comparison.candidates.map((candidate) => {
                const raw = metric.byCandidate[candidate.label];
                const isWinner = metric.winner === candidate.label;
                const value =
                  metric.type === 'latency'
                    ? formatDurationMs(raw)
                    : metric.type === 'cost'
                      ? formatUsd(raw ?? 0)
                      : formatPercent(raw ?? 0, 1);
                return (
                  <td key={candidate.label} className="px-3 py-2.5 font-mono type-body-small text-text-primary">
                    <span className="inline-flex items-center gap-1.5">
                      {isWinner && <Glyph name="states/success" size={12} className="text-success" />}
                      {value}
                      {isWinner && <span className="sr-only"> (best)</span>}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
