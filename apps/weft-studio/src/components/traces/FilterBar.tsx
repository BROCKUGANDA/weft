'use client';

import { Glyph } from '@/components/glyph/Glyph';
import type { Lane } from './SwimLaneTimeline';

/** Filter controls for the trace timeline: event family, lane, free text. */
export function FilterBar({
  typeValue,
  laneValue,
  lanes,
  text,
  onChange,
}: {
  typeValue: string;
  laneValue: string;
  lanes: Lane[];
  text: string;
  onChange: (patch: { type?: string; lane?: string; text?: string }) => void;
}) {
  const families = ['all', 'run', 'agent', 'tool', 'node', 'approval', 'budget', 'policy'];
  return (
    <div className="flex flex-wrap items-end gap-2.5" data-testid="trace-filter">
      <label className="flex flex-col gap-1.5">
        <span className="type-caption uppercase text-text-secondary">Event family</span>
        <select
          value={typeValue}
          onChange={(e) => onChange({ type: e.target.value })}
          aria-label="Filter by event family"
          className="h-9 rounded-md border border-border bg-surface-raised px-2.5 type-body-small text-text-primary"
        >
          {families.map((family) => (
            <option key={family} value={family}>
              {family === 'all' ? 'All families' : family}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="type-caption uppercase text-text-secondary">Lane</span>
        <select
          value={laneValue}
          onChange={(e) => onChange({ lane: e.target.value })}
          aria-label="Filter by lane"
          className="h-9 max-w-56 rounded-md border border-border bg-surface-raised px-2.5 type-body-small text-text-primary"
        >
          <option value="all">All lanes</option>
          {lanes.map((lane) => (
            <option key={lane.id} value={lane.id}>
              {lane.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="type-caption uppercase text-text-secondary">Search</span>
        <div className="flex items-center gap-2">
          <Glyph name="workflow/condition" size={13} className="text-text-tertiary" />
          <input
            type="search"
            value={text}
            onChange={(e) => onChange({ text: e.target.value })}
            placeholder="e.g. tool.completed"
            aria-label="Search event types"
            className="h-9 w-52 rounded-md border border-border bg-surface-raised px-3 type-body-small text-text-primary placeholder:text-text-tertiary focus:border-accent"
          />
        </div>
      </label>
    </div>
  );
}
