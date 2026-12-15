'use client';

import { Glyph } from '@/components/glyph/Glyph';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Input } from '@/components/ui/Field';
import type { DataPermission } from '@weft/shared-types';

const ACTIONS = ['read', 'write', 'delete', 'execute'] as const;
const LEVELS = ['observe', 'prepare', 'review', 'execute'] as const;

/**
 * Data-permission matrix for one agent: resource patterns × actions with an
 * execution-level ceiling and optional expiry. The policy engine enforces the
 * ceiling at request time; this editor only drafts it.
 */
export function PermissionMatrix({
  permissions,
  onChange,
}: {
  permissions: DataPermission[];
  onChange: (permissions: DataPermission[]) => void;
}) {
  const patch = (index: number, update: Partial<DataPermission>) => {
    onChange(permissions.map((p, i) => (i === index ? { ...p, ...update } : p)));
  };

  return (
    <div className="flex flex-col gap-3">
      {permissions.length === 0 && (
        <p className="type-body-small text-text-tertiary">
          No data permissions granted — the agent can run with context access only.
        </p>
      )}
      {permissions.map((permission, index) => (
        <div key={index} className="rounded-lg border border-border bg-surface p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 type-heading-3 text-text-primary">
              <Glyph name="governance/permission" size={14} className="text-accent" />
              Grant {index + 1}
            </span>
            <Button
              size="sm"
              variant="ghost"
              glyph="governance/revocation"
              onClick={() => onChange(permissions.filter((_, i) => i !== index))}
            >
              Revoke
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Resource pattern"
              value={permission.resource}
              onChange={(e) => patch(index, { resource: e.target.value })}
              hint="e.g. context:cdoc_* or connector:cnx_gitlab"
            />
            <Select
              label="Max execution level"
              options={LEVELS.map((level) => ({ value: level, label: level }))}
              value={permission.maxExecutionLevel}
              onChange={(e) => patch(index, { maxExecutionLevel: e.target.value as DataPermission['maxExecutionLevel'] })}
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-3">
            {ACTIONS.map((action) => (
              <label key={action} className="inline-flex items-center gap-2 type-body-small text-text-primary">
                <input
                  type="checkbox"
                  aria-label={`Permission ${action} on ${permission.resource || 'resource'}`}
                  className="h-4 w-4 accent-[var(--weft-accent)]"
                  checked={permission.actions.includes(action)}
                  onChange={(e) =>
                    patch(index, {
                      actions: e.target.checked
                        ? [...permission.actions, action]
                        : permission.actions.filter((a) => a !== action),
                    })
                  }
                />
                {action}
              </label>
            ))}
          </div>
          {permission.actions.length === 0 && (
            <p role="alert" className="mt-2 type-body-small text-critical">
              At least one action is required for a grant.
            </p>
          )}
        </div>
      ))}
      <Button
        variant="secondary"
        glyph="governance/permission"
        onClick={() =>
          onChange([...permissions, { resource: '', actions: ['read'], maxExecutionLevel: 'prepare' }])
        }
      >
        Add grant
      </Button>
    </div>
  );
}
