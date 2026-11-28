'use client';

import { Glyph } from '@/components/glyph/Glyph';
import { Checkbox } from '@/components/ui/Field';
import { NumberField, Input } from '@/components/ui/Field';
import type { OrganizationPolicy } from '@weft/shared-types';

/** Approval configuration for the policy: level gates + budget ceilings. */
export function ApprovalConfigForm({
  policy,
  onPatch,
}: {
  policy: OrganizationPolicy;
  onPatch: (patch: {
    requireApprovalForExecute?: boolean;
    requireApprovalForReview?: boolean;
    dailyUsd?: number;
    monthlyUsd?: number;
    perRunUsd?: number;
  }) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <fieldset className="rounded-lg border border-border bg-surface p-4">
        <legend className="flex items-center gap-1.5 px-1 type-caption uppercase text-text-secondary">
          <Glyph name="governance/approval" size={13} />
          Approval gates by execution level
        </legend>
        <div className="flex flex-col gap-2.5">
          <Checkbox
            label="Require approval for review-level operations"
            checked={policy.rules.some((r) => r.requiresApproval)}
            onChange={(e) => onPatch({ requireApprovalForReview: e.target.checked })}
          />
          <Checkbox
            label="Require approval for execute-level operations"
            checked={Boolean(policy.rules.find((r) => r.maxExecutionLevel === 'execute')?.requiresApproval)}
            onChange={(e) => onPatch({ requireApprovalForExecute: e.target.checked })}
          />
          <p className="type-body-small text-text-tertiary">
            Approvals bind to the exact operation fingerprint; any change to the arguments invalidates
            the approval.
          </p>
        </div>
      </fieldset>

      <fieldset className="rounded-lg border border-border bg-surface p-4">
        <legend className="flex items-center gap-1.5 px-1 type-caption uppercase text-text-secondary">
          <Glyph name="systems/database" size={13} />
          Budget ceilings (USD)
        </legend>
        <div className="grid gap-3 sm:grid-cols-3">
          <NumberField
            label="Daily"
            min={0}
            value={policy.budget.dailyUsd}
            onChange={(dailyUsd) => onPatch({ dailyUsd })}
          />
          <NumberField
            label="Monthly"
            min={0}
            value={policy.budget.monthlyUsd}
            onChange={(monthlyUsd) => onPatch({ monthlyUsd })}
          />
          <NumberField
            label="Per run"
            min={0}
            value={policy.budget.perRunUsd}
            onChange={(perRunUsd) => onPatch({ perRunUsd })}
          />
        </div>
        <p className="mt-2 type-body-small text-text-tertiary">
          Budget events surface on the run and in notifications; exceeding a ceiling stops work — the
          console reports it, it never hides overspend.
        </p>
      </fieldset>

      <fieldset className="rounded-lg border border-border bg-surface p-4">
        <legend className="flex items-center gap-1.5 px-1 type-caption uppercase text-text-secondary">
          <Glyph name="systems/model" size={13} />
          Provider allow-list
        </legend>
        <div className="flex flex-wrap gap-1.5">
          {policy.allowedProviders.map((provider) => (
            <span
              key={provider}
              className="inline-flex items-center gap-1.5 rounded-pill border border-border bg-surface-raised px-2.5 py-1 font-mono type-diagnostic text-text-primary"
            >
              <Glyph name="systems/model" size={11} />
              {provider}
            </span>
          ))}
          {policy.allowedProviders.length === 0 && (
            <p className="type-body-small text-text-tertiary">No providers allowed — agents cannot call models.</p>
          )}
        </div>
        <p className="mt-2 type-body-small text-text-tertiary">
          Editing the policy creates a new draft version; activation requires an owner and is audited.
        </p>
        <Input label="Notes for the new policy draft" value="" onChange={() => undefined} className="mt-3" />
      </fieldset>
    </div>
  );
}
