import type { ReactNode } from 'react';
import { Glyph } from '../glyph/Glyph';

/**
 * Per-context empty state: purpose glyph, explanation, primary action and an
 * alternative route. One component, caller supplies context — never a generic
 * "no data" box.
 */
export function EmptyState({
  glyph,
  title,
  explanation,
  primaryAction,
  alternative,
  demoLabel,
}: {
  glyph: string;
  title: string;
  explanation: string;
  primaryAction?: ReactNode;
  alternative?: ReactNode;
  demoLabel?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-surface px-6 py-12 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-surface-raised text-text-tertiary">
        <Glyph name={glyph} size={28} />
      </span>
      <div className="max-w-md">
        <h3 className="type-heading-3 text-text-primary">{title}</h3>
        <p className="type-body-small text-text-secondary">{explanation}</p>
      </div>
      {demoLabel && (
        <p className="type-caption uppercase text-warning">{demoLabel}</p>
      )}
      {(primaryAction || alternative) && (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          {primaryAction}
          {alternative}
        </div>
      )}
    </div>
  );
}
