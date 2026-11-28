'use client';

import Link from 'next/link';
import { use } from 'react';
import { Glyph } from '@/components/glyph/Glyph';
import { Badge } from '@/components/ui/Badge';
import { StatusPill } from '@/components/ui/StatusPill';
import { CostMeter } from '@/components/ui/CostMeter';
import { Button } from '@/components/ui/Button';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { SkeletonRows } from '@/components/ui/Skeleton';
import { useRun, useRunEvents, useRunAgentRuns, useRunToolRuns, useControlRun } from '@/lib/api/queries';
import { useSession } from '@/lib/auth/session-context';
import { useToast } from '@/components/ui/Toast';
import { formatDurationMs, formatRelativeTime, formatTime, formatUsd, formatTokens } from '@/lib/format';
import { isApiError } from '@/lib/api/client';

export default function RunDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const run = useRun(id);
  const events = useRunEvents(id, Boolean(run.data && !['completed', 'failed', 'cancelled', 'expired'].includes(run.data.state)));
  const agentRuns = useRunAgentRuns(id);
  const toolRuns = useRunToolRuns(id);
  const { can, role } = useSession();
  const { showToast } = useToast();
  const control = useControlRun(id);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <Glyph name="navigation/theatre" size={22} className="text-accent" />
            <h1 className="font-display type-heading-1 text-text-primary">Run</h1>
            {run.data && <StatusPill kind="run" state={run.data.state} />}
            {run.data && <Badge glyph="workflow/trigger">{run.data.mode}</Badge>}
          </div>
          <p className="font-mono type-diagnostic text-text-tertiary">{id}</p>
        </div>
        {run.data && can('operator') && (
          <div className="flex items-center gap-2">
            {run.data.state === 'paused' ? (
              <Button
                variant="secondary"
                glyph="states/active"
                loading={control.isPending}
                onClick={async () => {
                  try {
                    await control.mutateAsync({ action: 'resume' });
                  } catch (error) {
                    showToast({ title: 'Resume failed', correlationId: isApiError(error) ? error.correlationId : undefined, tone: 'error' });
                  }
                }}
              >
                Resume
              </Button>
            ) : (
              <Button
                variant="secondary"
                glyph="states/paused"
                loading={control.isPending}
                onClick={async () => {
                  try {
                    await control.mutateAsync({ action: 'pause', reason: 'Paused from run detail' });
                  } catch (error) {
                    showToast({ title: 'Pause failed', correlationId: isApiError(error) ? error.correlationId : undefined, tone: 'error' });
                  }
                }}
              >
                Pause
              </Button>
            )}
            <Button
              variant="ghost"
              glyph="states/cancelled"
              onClick={async () => {
                try {
                  await control.mutateAsync({ action: 'cancel', reason: 'Cancelled from run detail' });
                } catch (error) {
                  showToast({ title: 'Cancel failed', correlationId: isApiError(error) ? error.correlationId : undefined, tone: 'error' });
                }
              }}
            >
              Cancel run
            </Button>
          </div>
        )}
        {run.data && !can('operator') && (
          <span className="type-caption uppercase text-text-tertiary">
            Control requires operator role (you are {role ?? 'signed out'})
          </span>
        )}
      </header>

      <DataBoundary
        sectionName="Run"
        state={queryState(run)}
        empty={
          <EmptyState
            glyph="states/dormant"
            title="Run not found"
            explanation="This run id does not exist in the current workspace scope."
          />
        }
      >
        {run.data && (
          <div className="flex flex-col gap-5">
            <section aria-label="Run facts" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <FactCard label="Started" value={formatRelativeTime(run.data.startedAt)} glyph="workflow/trigger" />
              <FactCard
                label="Duration"
                value={run.data.durationMs !== undefined ? formatDurationMs(run.data.durationMs) : 'in flight'}
                glyph="workflow/delay"
              />
              <FactCard label="Correlation" value={run.data.correlationId} glyph="governance/audit" mono />
              <div className="rounded-lg border border-border bg-surface p-4">
                <CostMeter costUsd={run.data.cost.totalCostUsd} budgetUsd={15} label="Spend vs run budget" />
                <p className="mt-2 type-caption text-text-tertiary">
                  {formatTokens(run.data.cost.totalTokens)} tokens · pricing {run.data.cost.pricingConfigVersion}
                </p>
              </div>
            </section>

            {run.data.error && (
              <div className="flex items-start gap-2.5 rounded-lg border border-critical/50 bg-critical/10 px-4 py-3" role="alert">
                <Glyph name="states/failure" size={16} className="mt-0.5 text-critical" />
                <div>
                  <p className="type-body-small font-medium text-critical">
                    {run.data.error.code}
                  </p>
                  <p className="type-body-small text-text-primary">{run.data.error.message}</p>
                  <p className="font-mono type-diagnostic text-text-tertiary">node: {run.data.error.nodeId ?? '—'}</p>
                </div>
              </div>
            )}

            <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
              <EventStream
                events={events.data?.data ?? []}
                loading={events.isPending}
                live={events.isFetching}
              />

              <div className="flex flex-col gap-4">
                <section aria-label="Agent runs" className="rounded-lg border border-border bg-surface p-4">
                  <h2 className="mb-3 flex items-center gap-2 type-heading-3 text-text-primary">
                    <Glyph name="agents/research" size={15} />
                    Agent runs
                  </h2>
                  {(agentRuns.data?.data ?? []).length === 0 ? (
                    <p className="type-body-small text-text-tertiary">No agent runs recorded yet.</p>
                  ) : (
                    <ul className="flex flex-col gap-2.5">
                      {(agentRuns.data?.data ?? []).map((agentRun) => (
                        <li key={agentRun.id} className="flex flex-col gap-1 rounded-md border border-border bg-surface-raised px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <StatusPill kind="run" state={agentRun.state} />
                            <span className="ml-auto font-mono type-diagnostic text-text-tertiary">
                              {formatUsd(agentRun.costUsd)} · {formatTokens(agentRun.tokens)} tok
                            </span>
                          </div>
                          <p className="font-mono type-diagnostic text-text-secondary">
                            node {agentRun.nodeId} · agent {agentRun.agentId.slice(-6)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section aria-label="Tool runs" className="rounded-lg border border-border bg-surface p-4">
                  <h2 className="mb-3 flex items-center gap-2 type-heading-3 text-text-primary">
                    <Glyph name="systems/tool" size={15} />
                    Tool runs
                  </h2>
                  {(toolRuns.data?.data ?? []).length === 0 ? (
                    <p className="type-body-small text-text-tertiary">No tool calls recorded yet.</p>
                  ) : (
                    <ul className="flex flex-col gap-2.5">
                      {(toolRuns.data?.data ?? []).map((toolRun) => (
                        <li key={toolRun.id} className="flex flex-col gap-1 rounded-md border border-border bg-surface-raised px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <StatusPill kind="run" state={toolRun.state} />
                            <span className="font-mono type-diagnostic text-text-primary">{toolRun.toolId}</span>
                            <span className="ml-auto type-diagnostic text-text-tertiary">
                              {formatDurationMs(toolRun.durationMs)}
                            </span>
                          </div>
                          {toolRun.error && (
                            <p className="type-body-small text-critical">
                              {toolRun.error.code}: {toolRun.error.message}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <Link
                  href={`/replays/${id}`}
                  className="flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-3 type-body-small text-text-primary hover:border-border-strong"
                >
                  <Glyph name="navigation/replay" size={15} className="text-accent" />
                  Open replay scrubber
                </Link>
              </div>
            </div>
          </div>
        )}
      </DataBoundary>
    </div>
  );
}

function FactCard({ label, value, glyph, mono }: { label: string; value: string; glyph: string; mono?: boolean }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <p className="mb-1 flex items-center gap-1.5 type-micro-label uppercase text-text-tertiary">
        <Glyph name={glyph} size={12} />
        {label}
      </p>
      <p className={`${mono ? 'font-mono type-diagnostic' : 'type-body'} text-text-primary`}>{value}</p>
    </div>
  );
}

function EventStream({
  events,
  loading,
  live,
}: {
  events: Array<{ eventId: string; sequence: number; type: string; occurredAt: string; nodeId?: string }>;
  loading: boolean;
  live: boolean;
}) {
  return (
    <section aria-label="Event stream" className="rounded-lg border border-border bg-surface" data-testid="event-stream">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="flex items-center gap-2 type-heading-3 text-text-primary">
          <Glyph name="workflow/sequence" size={15} />
          Event stream
        </h2>
        {live && (
          <span className="flex items-center gap-1.5 type-caption uppercase text-accent">
            <Glyph name="states/synchronizing" size={12} />
            live
          </span>
        )}
      </div>
      {loading ? (
        <div className="px-4 py-4">
          <SkeletonRows rows={4} />
        </div>
      ) : events.length === 0 ? (
        <p className="px-4 py-6 type-body-small text-text-tertiary">
          No events recorded yet. Events appear as the runtime emits envelopes.
        </p>
      ) : (
        <ol className="max-h-[520px] overflow-y-auto">
          {events.map((event) => (
            <li key={event.eventId} className="flex items-center gap-3 border-b border-border/60 px-4 py-2.5 last:border-b-0">
              <span className="w-10 shrink-0 font-mono type-diagnostic text-text-tertiary">#{event.sequence}</span>
              <Glyph name="workflow/sequence" size={12} className="shrink-0 text-accent" />
              <span className="font-mono type-body-small text-text-primary">{event.type}</span>
              <span className="ml-auto shrink-0 type-caption text-text-tertiary">{formatTime(event.occurredAt)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
