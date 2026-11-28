'use client';

import { Glyph } from '@/components/glyph/Glyph';
import { Badge } from '@/components/ui/Badge';
import type { OrganizationPolicy } from '@weft/shared-types';

/** The active policy's permission matrix: resources × actions × level ceilings. */
export function PermissionMatrixTable({ policy }: { policy: OrganizationPolicy }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border" data-testid="permission-matrix">
      <table className="w-full border-collapse text-left">
        <caption className="px-3 py-2 type-caption text-text-tertiary [text-align:left]">
          Policy v{policy.version} · content hash <span className="font-mono">{policy.contentHash.slice(0, 10)}…</span>
        </caption>
        <thead>
          <tr className="border-b border-border bg-surface-raised">
            <th scope="col" className="px-3 py-2 type-micro-label uppercase text-text-secondary">Resource</th>
            <th scope="col" className="px-3 py-2 type-micro-label uppercase text-text-secondary">Actions</th>
            <th scope="col" className="px-3 py-2 type-micro-label uppercase text-text-secondary">Max execution level</th>
            <th scope="col" className="px-3 py-2 type-micro-label uppercase text-text-secondary">Approval</th>
            <th scope="col" className="px-3 py-2 type-micro-label uppercase text-text-secondary">Required roles</th>
            <th scope="col" className="px-3 py-2 type-micro-label uppercase text-text-secondary">Rate limit</th>
          </tr>
        </thead>
        <tbody>
          {policy.rules.map((rule) => (
            <tr key={rule.id} className="border-b border-border/60 last:border-b-0">
              <td className="px-3 py-2.5 font-mono type-diagnostic text-text-primary">{rule.resource}</td>
              <td className="px-3 py-2.5">
                <span className="flex flex-wrap gap-1">
                  {rule.actions.map((action) => (
                    <Badge key={action} glyph="governance/permission">{action}</Badge>
                  ))}
                </span>
              </td>
              <td className="px-3 py-2.5">
                <span className="inline-flex items-center gap-1.5 type-body-small text-text-primary">
                  <Glyph name="governance/safety_boundary" size={12} className="text-accent" />
                  {rule.maxExecutionLevel}
                </span>
              </td>
              <td className="px-3 py-2.5 type-body-small">
                {rule.requiresApproval ? (
                  <span className="inline-flex items-center gap-1.5 text-blocked">
                    <Glyph name="governance/approval" size={12} /> required
                  </span>
                ) : (
                  <span className="text-text-tertiary">—</span>
                )}
              </td>
              <td className="px-3 py-2.5 type-caption text-text-secondary">
                {rule.requiredRoles.length > 0 ? rule.requiredRoles.join(', ') : 'any'}
              </td>
              <td className="px-3 py-2.5 font-mono type-diagnostic text-text-tertiary">
                {rule.rateLimit ? `${rule.rateLimit.requestsPerMinute}/min · burst ${rule.rateLimit.burst}` : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
