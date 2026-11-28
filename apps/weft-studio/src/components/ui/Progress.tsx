'use client';

import { Glyph } from '../glyph/Glyph';

/**
 * Determinate progress bar. Only rendered with a REAL measured fraction
 * (budget usage, quota) — never for mission planning progress, which reports
 * stages instead (repo rule 6).
 */
export function Progress({
  value,
  max = 1,
  label,
  glyph = 'states/processing',
  formatValue,
}: {
  value: number;
  max?: number;
  label: string;
  glyph?: string;
  formatValue?: (v: number, max: number) => string;
}) {
  const clamped = Math.max(0, Math.min(1, max > 0 ? value / max : 0));
  const percent = Math.round(clamped * 100);
  const tone = percent >= 100 ? 'var(--weft-critical)' : percent >= 80 ? 'var(--weft-warning)' : 'var(--weft-accent)';
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 type-caption uppercase text-text-secondary">
          <Glyph name={glyph} size={12} />
          {label}
        </span>
        <span className="type-coordinate font-mono text-text-primary">
          {formatValue ? formatValue(value, max) : `${percent}%`}
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
        className="h-1.5 w-full overflow-hidden rounded-pill bg-surface-overlay"
      >
        <div
          className="h-full rounded-pill transition-all dur-panel-enter ease-standard"
          style={{ width: `${percent}%`, backgroundColor: tone }}
        />
      </div>
    </div>
  );
}
