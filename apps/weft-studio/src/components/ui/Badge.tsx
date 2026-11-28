import type { ReactNode } from 'react';
import { Glyph } from '../glyph/Glyph';

export type BadgeTone =
  | 'accent'
  | 'success'
  | 'warning'
  | 'critical'
  | 'blocked'
  | 'offline'
  | 'neutral';

const toneClasses: Record<BadgeTone, string> = {
  accent: 'text-accent border-accent/40 bg-accent/10',
  success: 'text-success border-success/40 bg-success/10',
  warning: 'text-warning border-warning/40 bg-warning/10',
  critical: 'text-critical border-critical/40 bg-critical/10',
  blocked: 'text-blocked border-blocked/40 bg-blocked/10',
  offline: 'text-offline border-offline/40 bg-offline/10',
  neutral: 'text-text-secondary border-border bg-surface-raised',
};

/**
 * Status is always communicated with glyph + text + tone — never color alone.
 */
export function Badge({
  tone = 'neutral',
  glyph,
  children,
  className,
}: {
  tone?: BadgeTone;
  glyph?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-pill border px-2 py-0.5 type-caption uppercase ${toneClasses[tone]} ${className ?? ''}`}
    >
      {glyph && <Glyph name={glyph} size={12} />}
      {children}
    </span>
  );
}
