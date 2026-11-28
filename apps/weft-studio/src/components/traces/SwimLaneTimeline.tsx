'use client';

import { useState } from 'react';
import { Glyph } from '@/components/glyph/Glyph';
import { FilterBar } from './FilterBar';
import type { TraceRecord, TraceEventSummary } from '@weft/shared-types';
import { formatTime, formatDurationMs } from '@/lib/format';

export interface Lane {
  id: string;
  label: string;
  kind: 'node' | 'agent' | 'tool' | 'system';
}

/**
 * Swim-lane timeline: one lane per node/agent/tool, events positioned by their
 * real timestamps (never fabricated spacing). Click an event to inspect it.
 */
export function SwimLaneTimeline({
  trace,
  lanes,
  events,
  selectedEventId,
  onSelect,
}: {
  trace: TraceRecord;
  lanes: Lane[];
  events: TraceEventSummary[];
  selectedEventId: string | undefined;
  onSelect: (event: TraceEventSummary) => void;
}) {
  const [filter, setFilter] = useState({ type: 'all', text: '', lane: 'all' });

  const filtered = events.filter((event) => {
    if (filter.type !== 'all') {
      const prefix = event.type.split('.')[0];
      if (prefix !== filter.type) return false;
    }
    if (filter.lane !== 'all') {
      const laneId = event.nodeId ?? event.agentRunId ?? event.toolRunId ?? 'system';
      if (laneId !== filter.lane) return false;
    }
    if (filter.text && !event.type.includes(filter.text.toLowerCase())) return false;
    return true;
  });

  const start = new Date(trace.startedAt).getTime();
  const end = new Date(trace.endedAt ?? new Date().toISOString()).getTime();
  const span = Math.max(1, end - start);

  const LANE_LABEL_WIDTH = 190;
  const HEIGHT = 64 + lanes.length * 44;

  const eventX = (event: TraceEventSummary) =>
    LANE_LABEL_WIDTH + 20 + ((new Date(event.occurredAt).getTime() - start) / span) * 86;

  return (
    <div className="flex flex-col gap-3">
      <FilterBar
        typeValue={filter.type}
        laneValue={filter.lane}
        lanes={lanes}
        text={filter.text}
        onChange={(patch) => setFilter((prev) => ({ ...prev, ...patch }))}
      />
      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <svg
          width="100%"
          height={HEIGHT}
          style={{ minWidth: 820 }}
          role="img"
          aria-label="Trace swim-lane timeline"
        >
          {/* time ruler */}
          <line x1={LANE_LABEL_WIDTH + 10} y1={40} x2="97%" y2={40} stroke="var(--weft-border)" strokeWidth={1} />
          <text x={LANE_LABEL_WIDTH + 10} y={24} fill="var(--weft-text-tertiary)" fontSize={10} fontFamily="var(--weft-font-mono)">
            {formatTime(trace.startedAt)}
          </text>
          <text x="97%" y={24} fill="var(--weft-text-tertiary)" fontSize={10} textAnchor="end" fontFamily="var(--weft-font-mono)">
            {formatTime(trace.endedAt)} · {formatDurationMs(span)}
          </text>

          {lanes.map((lane, index) => {
            const y = 64 + index * 44;
            const laneEvents = filtered.filter((event) => {
              const laneId = event.nodeId ?? event.agentRunId ?? event.toolRunId ?? 'system';
              return laneId === lane.id;
            });
            return (
              <g key={lane.id}>
                <rect x={0} y={y - 16} width="100%" height={40} fill={index % 2 === 0 ? 'transparent' : 'var(--weft-surface-raised)'} opacity={0.5} />
                <text x={12} y={y + 4} fill="var(--weft-text-secondary)" fontSize={11}>
                  {lane.label.length > 24 ? `${lane.label.slice(0, 23)}…` : lane.label}
                </text>
                <text x={12} y={y + 18} fill="var(--weft-text-tertiary)" fontSize={9} fontFamily="var(--weft-font-mono)">
                  {lane.kind}
                </text>
                <line x1={LANE_LABEL_WIDTH + 10} y1={y} x2="97%" y2={y} stroke="var(--weft-border)" strokeWidth={0.75} strokeDasharray="2 4" />
                {laneEvents.map((event) => {
                  const x = eventX(event);
                  const selected = event.eventId === selectedEventId;
                  const isFailure = Boolean(event.errorClass);
                  const color = isFailure
                    ? 'var(--weft-critical)'
                    : event.type.startsWith('tool')
                      ? 'var(--weft-warning)'
                      : event.type.startsWith('agent')
                        ? 'var(--weft-accent-secondary)'
                        : 'var(--weft-accent)';
                  return (
                    <g
                      key={event.eventId}
                      role="button"
                      tabIndex={0}
                      aria-label={`${event.type} at ${formatTime(event.occurredAt)}`}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') onSelect(event);
                      }}
                      onClick={() => onSelect(event)}
                      style={{ cursor: 'pointer' }}
                    >
                      <circle
                        cx={x}
                        cy={y}
                        r={selected ? 7 : 5}
                        fill={color}
                        stroke={selected ? 'var(--weft-text-primary)' : 'none'}
                        strokeWidth={2}
                      />
                      <title>{`${event.type} · seq ${event.sequence}${event.durationMs ? ` · ${formatDurationMs(event.durationMs)}` : ''}`}</title>
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>
      {filtered.length === 0 && (
        <p className="flex items-center gap-2 type-body-small text-text-tertiary">
          <Glyph name="states/dormant" size={13} />
          No events match the current filters.
        </p>
      )}
    </div>
  );
}
