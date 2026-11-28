'use client';

import { Glyph } from '@/components/glyph/Glyph';
import type { AuditEvent } from '@weft/shared-types';
import { formatDateTime } from '@/lib/format';

/** Vertical audit timeline. Outcome uses glyph + text, never color alone. */
export function AuditTimeline({ events }: { events: AuditEvent[] }) {
  if (events.length === 0) {
    return (
      <p className="flex items-center gap-2 type-body-small text-text-tertiary">
        <Glyph name="governance/audit" size={13} />
        No audit events match.
      </p>
    );
  }
  return (
    <ol className="flex flex-col" aria-label="Audit timeline">
      {events.map((event, index) => (
        <li
          key={event.id}
          className={`flex items-start gap-3 border-l-2 border-border py-2.5 pl-4 ${
            index === 0 ? 'border-accent' : ''
          }`}
        >
          <span
            className={`-ml-[27px] mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
              event.outcome === 'success'
                ? 'bg-success/10 text-success'
                : event.outcome === 'denied'
                  ? 'bg-blocked/10 text-blocked'
                  : 'bg-critical/10 text-critical'
            }`}
          >
            <Glyph
              name={
                event.outcome === 'success'
                  ? 'states/success'
                  : event.outcome === 'denied'
                    ? 'governance/restricted'
                    : 'states/failure'
              }
              size={12}
            />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono type-body-small text-text-primary">{event.action}</span>
              <span className="rounded-pill border border-border px-2 py-0.5 type-caption uppercase text-text-secondary">
                {event.actorType}: {event.actorId}
              </span>
              <span
                className={`type-caption uppercase ${
                  event.outcome === 'success'
                    ? 'text-success'
                    : event.outcome === 'denied'
                      ? 'text-blocked'
                      : 'text-critical'
                }`}
              >
                {event.outcome}
              </span>
            </div>
            <p className="font-mono type-diagnostic text-text-tertiary">
              {event.targetType} · {event.targetId}
              {event.correlationId ? ` · ${event.correlationId}` : ''}
            </p>
          </div>
          <time className="shrink-0 type-caption text-text-tertiary">{formatDateTime(event.occurredAt)}</time>
        </li>
      ))}
    </ol>
  );
}
