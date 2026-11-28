'use client';

import { Glyph } from '@/components/glyph/Glyph';
import { Badge } from '@/components/ui/Badge';
import type { MissionSpec } from '@weft/shared-types';
import { formatUsd } from '@/lib/format';

/** Read-only summary of a mission specification with provenance metadata. */
export function MissionSpecSummary({ spec }: { spec: MissionSpec }) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="mb-1.5 type-micro-label uppercase text-text-tertiary">Objective</h2>
        <p className="type-body text-text-primary">{spec.objective}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <SpecList label="Desired outputs" items={spec.desiredOutputs} glyph="systems/file" empty="None specified" />
        <SpecList label="Constraints" items={spec.constraints} glyph="governance/safety_boundary" empty="No constraints" />
        <SpecList label="Available sources" items={spec.availableSources} glyph="systems/context" empty="No sources" />
        <SpecList label="Allowed tools" items={spec.allowedToolIds} glyph="systems/tool" empty="No tools" />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border border-border bg-surface-raised px-3 py-2.5">
          <p className="type-micro-label uppercase text-text-tertiary">Budget</p>
          <p className="font-mono type-body text-text-primary">
            {formatUsd(spec.budget.amountUsd)}
            {spec.budget.deadlineMinutes ? ` · ${spec.budget.deadlineMinutes} min deadline` : ''}
          </p>
        </div>
        <div className="rounded-md border border-border bg-surface-raised px-3 py-2.5">
          <p className="type-micro-label uppercase text-text-tertiary">Risk / mode</p>
          <p className="type-body-small text-text-primary">
            {spec.riskProfile} risk · {spec.executionMode} mode
          </p>
        </div>
        <div className="rounded-md border border-border bg-surface-raised px-3 py-2.5">
          <p className="type-micro-label uppercase text-text-tertiary">Approvals</p>
          <p className="type-body-small text-text-primary">
            {spec.approvalRequirements.required
              ? `${spec.approvalRequirements.requiredApprovals} × ${spec.approvalRequirements.roles.join(', ') || 'any role'}`
              : 'Not required'}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge glyph="governance/audit">version {spec.version}</Badge>
        <Badge glyph="agents/monitoring">owner {spec.ownerId}</Badge>
      </div>
    </div>
  );
}

function SpecList({
  label,
  items,
  glyph,
  empty,
}: {
  label: string;
  items: string[];
  glyph: string;
  empty: string;
}) {
  return (
    <div className="rounded-md border border-border bg-surface-raised px-3 py-2.5">
      <p className="mb-1.5 flex items-center gap-1.5 type-micro-label uppercase text-text-tertiary">
        <Glyph name={glyph} size={12} />
        {label}
      </p>
      {items.length === 0 ? (
        <p className="type-body-small text-text-tertiary">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {items.map((item) => (
            <li key={item} className="font-mono type-diagnostic text-text-primary">
              {item}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
