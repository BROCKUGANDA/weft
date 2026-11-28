'use client';

import { Glyph } from '@/components/glyph/Glyph';
import type { TraceEventSummary } from '@weft/shared-types';
import { formatTime, formatDurationMs } from '@/lib/format';

/** Detail pane for a selected trace event: envelope fields + payload pointer. */
export function EventDetailPanel({
  event,
  payloadId,
  onOpenPayload,
}: {
  event: TraceEventSummary | undefined;
  payloadId?: string;
  onOpenPayload?: () => void;
}) {
  if (!event) {
    return (
      <div className="rounded-lg border border-border bg-surface p-4">
        <p className="flex items-center gap-2 type-body-small text-text-tertiary">
          <Glyph name="workflow/transform" size={13} />
          Select an event on the timeline to inspect its envelope.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-surface p-4" data-testid="event-detail">
      <div className="mb-2 flex items-center gap-2">
        <Glyph name="workflow/transform" size={15} className="text-accent" />
        <h3 className="font-mono type-body-small font-medium text-text-primary">{event.type}</h3>
        {event.errorClass && (
          <span className="rounded-pill border border-critical/40 bg-critical/10 px-2 py-0.5 type-caption uppercase text-critical">
            {event.errorClass}
          </span>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
        <Row label="Sequence" value={`#${event.sequence}`} mono />
        <Row label="Time" value={formatTime(event.occurredAt)} mono />
        <Row label="Duration" value={formatDurationMs(event.durationMs)} mono />
        <Row label="Node" value={event.nodeId ?? '—'} mono />
        <Row label="Agent run" value={event.agentRunId ?? '—'} mono />
        <Row label="Tool run" value={event.toolRunId ?? '—'} mono />
      </dl>
      {event.payloadRef && (
        <div className="mt-3 rounded-md border border-border bg-surface-raised px-3 py-2.5">
          <p className="mb-1 flex items-center gap-1.5 type-micro-label uppercase text-text-tertiary">
            <Glyph name="governance/lock" size={11} />
            Payload reference (redacted store)
          </p>
          <p className="font-mono type-diagnostic text-text-primary">{event.payloadRef}</p>
          {onOpenPayload && (
            <button
              onClick={onOpenPayload}
              className="mt-1.5 type-caption uppercase text-accent underline underline-offset-2"
            >
              {payloadId ? 'Refresh payload' : 'Load payload'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="type-micro-label uppercase text-text-tertiary">{label}</dt>
      <dd className={`${mono ? 'font-mono' : ''} type-diagnostic text-text-primary`}>{value}</dd>
    </div>
  );
}
