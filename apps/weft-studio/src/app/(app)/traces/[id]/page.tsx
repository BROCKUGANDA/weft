'use client';

import { use, useMemo, useState } from 'react';
import { Glyph } from '@/components/glyph/Glyph';
import { Badge } from '@/components/ui/Badge';
import { StatusPill } from '@/components/ui/StatusPill';
import { CostMeter } from '@/components/ui/CostMeter';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { SkeletonRows } from '@/components/ui/Skeleton';
import { SwimLaneTimeline, type Lane } from '@/components/traces/SwimLaneTimeline';
import { EventDetailPanel } from '@/components/traces/EventDetailPanel';
import { PayloadInspector } from '@/components/traces/PayloadInspector';
import { useTrace, useRunPayload } from '@/lib/api/queries';
import type { TraceEventSummary } from '@weft/shared-types';

export default function TraceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const trace = useTrace(id);
  const [selected, setSelected] = useState<TraceEventSummary | undefined>(undefined);
  const [payloadId, setPayloadId] = useState<string | undefined>(undefined);
  const payload = useRunPayload(trace.data?.runId, payloadId);

  const lanes: Lane[] = useMemo(() => {
    const events = trace.data?.events ?? [];
    const laneMap = new Map<string, Lane>();
    for (const event of events) {
      const laneId = event.nodeId ?? event.agentRunId ?? event.toolRunId ?? 'system';
      if (!laneMap.has(laneId)) {
        laneMap.set(laneId, {
          id: laneId,
          label: event.nodeId ? `node ${event.nodeId.slice(-6)}` : laneId === 'system' ? 'workflow' : laneId,
          kind: event.nodeId ? 'node' : event.agentRunId ? 'agent' : event.toolRunId ? 'tool' : 'system',
        });
      }
    }
    return [...laneMap.values()];
  }, [trace.data]);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <Glyph name="workflow/transform" size={22} className="text-accent" />
            <h1 className="font-display type-heading-1 text-text-primary">Trace</h1>
            {trace.data && <StatusPill kind="run" state={trace.data.status} />}
          </div>
          <p className="font-mono type-diagnostic text-text-tertiary">{id}</p>
        </div>
        {trace.data && (
          <div className="flex items-center gap-3">
            <CostMeter costUsd={trace.data.cost.totalCostUsd} label="Trace cost" />
            {trace.data.runId && (
              <Badge glyph="navigation/theatre">
                run {trace.data.runId.slice(-6)}
              </Badge>
            )}
          </div>
        )}
      </header>

      <DataBoundary
        sectionName="Trace"
        state={queryState(trace)}
        empty={
          <EmptyState
            glyph="states/dormant"
            title="Trace not found"
            explanation="This trace id does not exist in the current workspace scope."
          />
        }
      >
        {trace.data ? (
          <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
            <ErrorBoundary sectionName="Swim lanes">
              <SwimLaneTimeline
                trace={trace.data}
                lanes={lanes}
                events={trace.data.events}
                selectedEventId={selected?.eventId}
                onSelect={(event) => {
                  setSelected(event);
                  if (event.payloadRef) setPayloadId(event.payloadRef);
                }}
              />
            </ErrorBoundary>
            <div className="flex flex-col gap-4">
              <EventDetailPanel
                event={selected}
                payloadId={payloadId}
                onOpenPayload={() => selected?.payloadRef && setPayloadId(selected.payloadRef)}
              />
              <PayloadInspector payload={payload.data} />
            </div>
          </div>
        ) : (
          <SkeletonRows />
        )}
      </DataBoundary>
    </div>
  );
}
