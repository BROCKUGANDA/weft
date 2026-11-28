'use client';

import { use, useEffect, useState } from 'react';
import { Glyph } from '@/components/glyph/Glyph';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { EventDetailPanel } from '@/components/traces/EventDetailPanel';
import { useReplayTimeline, useCheckpoints, useBranchRun } from '@/lib/api/queries';
import { useSession } from '@/lib/auth/session-context';
import { useToast } from '@/components/ui/Toast';
import { formatTime } from '@/lib/format';
import { isApiError } from '@/lib/api/client';
import { useRouter } from 'next/navigation';

/** Replay scrubber over the sequenced event timeline; branch from checkpoints. */
export default function ReplayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const timeline = useReplayTimeline(id);
  const checkpoints = useCheckpoints(id);
  const branch = useBranchRun(id);
  const { can } = useSession();
  const { showToast } = useToast();
  const router = useRouter();

  const events = timeline.data?.events ?? [];
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);

  // Play advances through recorded events only — never generated ones.
  useEffect(() => {
    if (!playing || events.length === 0) return;
    const timer = window.setInterval(() => {
      setPosition((p) => {
        if (p >= events.length - 1) {
          setPlaying(false);
          return p;
        }
        return p + 1;
      });
    }, 800);
    return () => window.clearInterval(timer);
  }, [playing, events.length]);

  const current = events[Math.min(position, Math.max(0, events.length - 1))];

  const step = (delta: 1 | -1) => {
    setPosition((p) => Math.min(events.length - 1, Math.max(0, p + delta)));
  };

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <Glyph name="navigation/replay" size={22} className="text-accent" />
            <h1 className="font-display type-heading-1 text-text-primary">Replay</h1>
            <Badge glyph="navigation/theatre">run {id.slice(-6)}</Badge>
          </div>
          <p className="type-body-small text-text-secondary">
            Scrub the exact event timeline the runtime recorded — nothing is simulated here.
          </p>
        </div>
      </header>

      <DataBoundary
        sectionName="Replay timeline"
        state={queryState(timeline, (t) => t.events.length === 0)}
        empty={
          <EmptyState
            glyph="navigation/replay"
            title="No replayable events"
            explanation="This run has no recorded event envelopes yet, so there is nothing to replay."
          />
        }
      >
        <div className="flex flex-col gap-4">
          <section aria-label="Replay scrubber" className="rounded-lg border border-border bg-surface p-4" data-testid="replay-scrubber">
            <div className="mb-3 flex items-center gap-3">
              <Button
                size="sm"
                variant="secondary"
                glyph={playing ? 'states/paused' : 'states/active'}
                onClick={() => setPlaying(!playing)}
                aria-label={playing ? 'Pause replay' : 'Play replay'}
              >
                {playing ? 'Pause' : 'Play'}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => step(-1)} aria-label="Previous event">
                ◀
              </Button>
              <Button size="sm" variant="ghost" onClick={() => step(1)} aria-label="Next event">
                ▶
              </Button>
              <input
                type="range"
                min={0}
                max={Math.max(0, events.length - 1)}
                value={position}
                onChange={(e) => setPosition(Number(e.target.value))}
                aria-label="Replay position"
                aria-valuetext={current ? `sequence ${current.sequence}: ${current.type}` : undefined}
                className="h-1.5 flex-1 accent-[var(--weft-accent)]"
              />
              <span className="font-mono type-diagnostic text-text-secondary">
                {events.length === 0 ? '0 / 0' : `${position + 1} / ${events.length}`}
              </span>
            </div>
            {current && (
              <div className="grid gap-3 lg:grid-cols-2">
                <div className="rounded-md border border-border bg-surface-raised px-3 py-2.5">
                  <p className="type-micro-label uppercase text-text-tertiary">Event at playhead</p>
                  <p className="font-mono type-body-small text-text-primary">
                    #{current.sequence} · {current.type}
                  </p>
                  <p className="type-caption text-text-tertiary">
                    {formatTime(current.occurredAt)}
                    {current.nodeId ? ` · node ${current.nodeId.slice(-6)}` : ''}
                  </p>
                </div>
                <EventDetailPanel
                  event={{
                    eventId: current.eventId,
                    sequence: current.sequence,
                    type: current.type,
                    occurredAt: current.occurredAt,
                    nodeId: current.nodeId,
                    agentRunId: current.agentRunId,
                    toolRunId: current.toolRunId,
                    payloadRef: current.payloadRef,
                  }}
                />
              </div>
            )}
          </section>

          <section aria-label="Retryable checkpoints" className="rounded-lg border border-border bg-surface p-4">
            <h2 className="mb-3 flex items-center gap-2 type-heading-3 text-text-primary">
              <Glyph name="workflow/retry" size={15} />
              Retryable checkpoints
            </h2>
            {(checkpoints.data ?? []).length === 0 ? (
              <p className="type-body-small text-text-tertiary">No checkpoints recorded for this run.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {(checkpoints.data ?? []).map((checkpoint) => (
                  <li key={checkpoint.id} className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface-raised px-3 py-2.5">
                    <Badge tone="accent" glyph="workflow/retry">
                      seq #{checkpoint.sequence}
                    </Badge>
                    <span className="font-mono type-diagnostic text-text-primary">node {checkpoint.nodeId.slice(-6)}</span>
                    <span className="type-caption text-text-tertiary">{checkpoint.note ?? formatTime(checkpoint.createdAt)}</span>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="ml-auto"
                      disabled={!checkpoint.retryable || !can('operator')}
                      loading={branch.isPending}
                      onClick={async () => {
                        try {
                          const created = await branch.mutateAsync({ checkpointId: checkpoint.id });
                          showToast({ title: 'Branch run created', description: created.id, tone: 'success' });
                          router.push(`/runs/${created.id}`);
                        } catch (error) {
                          showToast({
                            title: 'Could not branch',
                            correlationId: isApiError(error) ? error.correlationId : undefined,
                            tone: 'error',
                          });
                        }
                      }}
                    >
                      Branch from here
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </DataBoundary>
    </div>
  );
}
