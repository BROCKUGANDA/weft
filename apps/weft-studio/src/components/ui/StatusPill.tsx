import { Glyph } from '../glyph/Glyph';
import type { BadgeTone } from './Badge';

/**
 * Maps every domain state (run states, connector states, agent lifecycles,
 * source states) to a token tone + a glyph so status is never color-alone.
 */
export type StateToneMap = Record<string, { tone: BadgeTone; glyph: string }>;

const RUN_STATE_MAP: StateToneMap = {
  queued: { tone: 'accent', glyph: 'states/dormant' },
  initializing: { tone: 'accent', glyph: 'states/processing' },
  planning: { tone: 'accent', glyph: 'agents/planning' },
  running: { tone: 'accent', glyph: 'states/active' },
  waiting_for_input: { tone: 'blocked', glyph: 'states/paused' },
  waiting_for_approval: { tone: 'blocked', glyph: 'governance/approval' },
  retrying: { tone: 'warning', glyph: 'workflow/retry' },
  paused: { tone: 'blocked', glyph: 'states/paused' },
  completed: { tone: 'success', glyph: 'states/success' },
  failed: { tone: 'critical', glyph: 'states/failure' },
  cancelled: { tone: 'offline', glyph: 'states/cancelled' },
  expired: { tone: 'offline', glyph: 'states/offline' },
};

const CONNECTOR_STATE_MAP: StateToneMap = {
  not_configured: { tone: 'offline', glyph: 'states/dormant' },
  configured: { tone: 'neutral', glyph: 'states/dormant' },
  authorized: { tone: 'success', glyph: 'states/success' },
  degraded: { tone: 'warning', glyph: 'states/warning' },
  expired: { tone: 'warning', glyph: 'states/warning' },
  revoked: { tone: 'offline', glyph: 'governance/revocation' },
  error: { tone: 'critical', glyph: 'states/failure' },
};

const LIFECYCLE_MAP: StateToneMap = {
  draft: { tone: 'offline', glyph: 'states/dormant' },
  configured: { tone: 'accent', glyph: 'agents/monitoring' },
  validated: { tone: 'accent', glyph: 'agents/verification' },
  testing: { tone: 'pending' as BadgeTone, glyph: 'states/processing' },
  approved: { tone: 'success', glyph: 'governance/approval' },
  published: { tone: 'success', glyph: 'states/success' },
  suspended: { tone: 'blocked', glyph: 'states/paused' },
  archived: { tone: 'offline', glyph: 'states/offline' },
};

const SOURCE_STATE_MAP: StateToneMap = {
  pending: { tone: 'accent', glyph: 'states/dormant' },
  validating: { tone: 'accent', glyph: 'states/processing' },
  indexing: { tone: 'accent', glyph: 'systems/database' },
  ready: { tone: 'success', glyph: 'states/success' },
  parsing: { tone: 'accent', glyph: 'states/processing' },
  chunking: { tone: 'accent', glyph: 'states/processing' },
  error: { tone: 'critical', glyph: 'states/failure' },
};

const MAPS: Record<string, StateToneMap> = {
  run: RUN_STATE_MAP,
  connector: CONNECTOR_STATE_MAP,
  lifecycle: LIFECYCLE_MAP,
  source: SOURCE_STATE_MAP,
};

export function statusTone(
  kind: keyof typeof MAPS | 'generic',
  state: string,
): { tone: BadgeTone; glyph: string } {
  const map = kind === 'generic' ? undefined : MAPS[kind];
  return (
    map?.[state] ?? { tone: 'neutral' as BadgeTone, glyph: 'states/dormant' }
  );
}

export interface StatusPillProps {
  kind: keyof typeof MAPS | 'generic';
  state: string;
  /** Overrides the auto label (defaults to the humanized state). */
  label?: string;
}

export function StatusPill({ kind, state, label }: StatusPillProps) {
  const { tone, glyph } = statusTone(kind, state);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-pill border px-2 py-0.5 type-caption uppercase ${
        tone === 'accent'
          ? 'text-accent border-accent/40 bg-accent/10'
          : tone === 'success'
            ? 'text-success border-success/40 bg-success/10'
            : tone === 'warning'
              ? 'text-warning border-warning/40 bg-warning/10'
              : tone === 'critical'
                ? 'text-critical border-critical/40 bg-critical/10'
                : tone === 'blocked'
                  ? 'text-blocked border-blocked/40 bg-blocked/10'
                  : tone === 'offline'
                    ? 'text-offline border-offline/40 bg-offline/10'
                    : 'text-text-secondary border-border bg-surface-raised'
      }`}
    >
      <Glyph name={glyph} size={12} />
      {label ?? state.replace(/_/g, ' ')}
    </span>
  );
}
