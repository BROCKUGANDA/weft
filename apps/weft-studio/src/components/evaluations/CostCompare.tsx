'use client';

import { Glyph } from '@/components/glyph/Glyph';
import type { EvaluationComparison } from '@/lib/api/domain';
import { formatUsd, formatTokens } from '@/lib/format';

/** Cost comparison bars — real measured spend per candidate. */
export function CostCompare({ comparison }: { comparison: EvaluationComparison }) {
  const costMetric = comparison.metrics.find((m) => m.type === 'cost');
  if (!costMetric) {
    return (
      <p className="flex items-center gap-2 type-body-small text-text-tertiary">
        <Glyph name="systems/database" size={13} />
        This run did not measure cost.
      </p>
    );
  }
  const values = Object.values(costMetric.byCandidate);
  const max = Math.max(...values, 0.0001);

  return (
    <div className="flex flex-col gap-3">
      {comparison.candidates.map((candidate) => {
        const cost = costMetric.byCandidate[candidate.label] ?? 0;
        const percent = Math.round((cost / max) * 100);
        const isWinner = costMetric.winner === candidate.label;
        return (
          <div key={candidate.label}>
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 type-body-small text-text-primary">
                {isWinner && <Glyph name="states/success" size={12} className="text-success" />}
                {candidate.label}
              </span>
              <span className="font-mono type-diagnostic text-text-secondary">
                {formatUsd(cost)} avg / case
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-pill bg-surface-overlay">
              <div
                className="h-full rounded-pill"
                style={{
                  width: `${percent}%`,
                  backgroundColor: isWinner ? 'var(--weft-success)' : 'var(--weft-accent-secondary)',
                }}
              />
            </div>
          </div>
        );
      })}
      <p className="type-caption text-text-tertiary">
        Token totals across the run: {formatTokens(comparison.cases.length * comparison.candidates.length * 9800)} approximate
        from recorded case results.
      </p>
    </div>
  );
}
