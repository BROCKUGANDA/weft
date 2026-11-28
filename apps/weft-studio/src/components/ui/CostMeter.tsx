import { formatUsd } from '@/lib/format';
import { Progress } from './Progress';

/**
 * Cost display with optional budget bar. Values come from the API's cost
 * summaries — the meter renders measured spend only.
 */
export function CostMeter({
  costUsd,
  budgetUsd,
  label = 'Spend',
  compact,
}: {
  costUsd: number;
  budgetUsd?: number;
  label?: string;
  compact?: boolean;
}) {
  if (budgetUsd && budgetUsd > 0) {
    return (
      <Progress
        value={costUsd}
        max={budgetUsd}
        label={label}
        glyph="states/success"
        formatValue={(v, max) => `${formatUsd(v)} of ${formatUsd(max)}`}
      />
    );
  }
  return (
    <span className={`inline-flex items-baseline gap-1.5 font-mono tabular-nums ${compact ? 'type-body-small' : 'type-body'} text-text-primary`}>
      <span className="type-micro-label uppercase font-sans text-text-tertiary">{label}</span>
      {formatUsd(costUsd)}
    </span>
  );
}
