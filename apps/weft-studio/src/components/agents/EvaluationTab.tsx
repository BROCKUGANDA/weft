'use client';

import Link from 'next/link';
import { Glyph } from '@/components/glyph/Glyph';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { useAgentMetrics, useEvaluationSuites } from '@/lib/api/queries';
import { formatPercent, formatTokens, formatUsd } from '@/lib/format';

/** Evaluation tab: reliability metrics + pointers into the Evaluation Arena. */
export function EvaluationTab({ agentId, agentVersionId }: { agentId: string; agentVersionId?: string }) {
  const metrics = useAgentMetrics(agentId);
  const suites = useEvaluationSuites();

  return (
    <div className="flex flex-col gap-5">
      <section aria-label="Reliability metrics" className="grid gap-3 sm:grid-cols-3">
        <MetricTile label="Success rate" value={formatPercent(metrics.data?.successRate ?? 0, 1)} glyph="states/success" />
        <MetricTile label="Retry rate" value={formatPercent(metrics.data?.retryRate ?? 0, 1)} glyph="workflow/retry" />
        <MetricTile label="Avg cost / run" value={formatUsd(metrics.data?.averageCostUsd ?? 0)} glyph="systems/database" />
        <MetricTile label="Avg latency" value={metrics.data ? `${(metrics.data.averageLatencyMs / 1000).toFixed(1)} s` : '—'} glyph="workflow/delay" />
        <MetricTile label="Prompt tokens" value={formatTokens(metrics.data?.tokenUsage.prompt ?? 0)} glyph="systems/model" />
        <MetricTile label="Completion tokens" value={formatTokens(metrics.data?.tokenUsage.completion ?? 0)} glyph="systems/model" />
      </section>

      <section aria-label="Evaluation suites">
        <h3 className="mb-2 flex items-center gap-2 type-heading-3 text-text-primary">
          <Glyph name="navigation/arena" size={15} />
          Suites that cover this agent
        </h3>
        {suites.isPending ? (
          <p className="type-body-small text-text-tertiary">Loading suites…</p>
        ) : (suites.data?.data?.length ?? 0) === 0 ? (
          <EmptyState
            glyph="navigation/arena"
            title="No evaluation suites yet"
            explanation="Suites hold the cases this agent must survive — including adversarial scenarios like prompt injection and tool failure."
            primaryAction={
              <Link href="/evaluations" className="inline-flex h-9 items-center gap-2 rounded-md bg-accent px-4 type-body-small font-medium text-background hover:brightness-110">
                Open the Evaluation Arena
              </Link>
            }
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {(suites.data?.data ?? []).map((suite) => (
              <li key={suite.id} className="flex items-center gap-3 rounded-md border border-border bg-surface-raised px-3.5 py-2.5">
                <Glyph name="governance/policy" size={14} className="text-accent" />
                <span className="type-body-small text-text-primary">{suite.name}</span>
                <Badge glyph="governance/audit">{suite.caseIds.length} cases</Badge>
                <Link href="/evaluations" className="ml-auto type-caption uppercase text-accent underline underline-offset-2">
                  Run in Arena
                </Link>
              </li>
            ))}
          </ul>
        )}
        {agentVersionId && (
          <p className="mt-3 font-mono type-diagnostic text-text-tertiary">
            evaluated version: {agentVersionId}
          </p>
        )}
      </section>
    </div>
  );
}

function MetricTile({ label, value, glyph }: { label: string; value: string; glyph: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <p className="mb-1 flex items-center gap-1.5 type-micro-label uppercase text-text-tertiary">
        <Glyph name={glyph} size={12} />
        {label}
      </p>
      <p className="font-display type-heading-3 text-text-primary">{value}</p>
    </div>
  );
}
