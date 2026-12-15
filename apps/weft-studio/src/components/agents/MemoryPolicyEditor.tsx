'use client';

import { Glyph } from '@/components/glyph/Glyph';
import { Checkbox } from '@/components/ui/Field';
import { NumberField } from '@/components/ui/Field';
import type { MemoryPolicy } from '@weft/shared-types';

const SCOPES: Array<{ id: MemoryPolicy['scopes'][number]; label: string }> = [
  { id: 'mission', label: 'Mission' },
  { id: 'run', label: 'Run' },
  { id: 'agent', label: 'Agent' },
  { id: 'organization', label: 'Organization' },
  { id: 'approved_reusable', label: 'Approved reusable' },
];

/** Memory scope/write policy. Promotion to durable memory always needs validation. */
export function MemoryPolicyEditor({
  policy,
  onPatch,
}: {
  policy: MemoryPolicy;
  onPatch: (patch: Partial<MemoryPolicy>) => void;
}) {
  const toggleScope = (scope: MemoryPolicy['scopes'][number], checked: boolean) => {
    const set = new Set(policy.scopes);
    if (checked) set.add(scope);
    else set.delete(scope);
    onPatch({ scopes: [...set] });
  };

  return (
    <div className="flex flex-col gap-4">
      <fieldset>
        <legend className="mb-2 flex items-center gap-1.5 type-caption uppercase text-text-secondary">
          <Glyph name="systems/memory" size={13} />
          Memory scopes
        </legend>
        <div className="flex flex-wrap gap-3">
          {SCOPES.map((scope) => (
            <Checkbox
              key={scope.id}
              label={scope.label}
              checked={policy.scopes.includes(scope.id)}
              onChange={(e) => toggleScope(scope.id, e.target.checked)}
            />
          ))}
        </div>
        {policy.scopes.length === 0 && (
          <p role="alert" className="mt-2 type-body-small text-critical">
            At least one scope is required.
          </p>
        )}
      </fieldset>

      <fieldset>
        <legend className="mb-2 type-caption uppercase text-text-secondary">Write policy</legend>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Memory write policy">
          {(['none', 'on_success', 'always'] as const).map((writePolicy) => (
            <button
              key={writePolicy}
              type="button"
              role="radio"
              aria-label={`Memory write policy: ${writePolicy.replace(/_/g, ' ')}`}
              aria-checked={policy.writePolicy === writePolicy}
              onClick={() => onPatch({ writePolicy })}
              className={`rounded-md border px-3 py-2 type-body-small transition-colors dur-micro ease-standard ${
                policy.writePolicy === writePolicy
                  ? 'border-accent bg-accent/10 text-text-primary'
                  : 'border-border text-text-secondary hover:border-border-strong'
              }`}
            >
              {writePolicy === 'none' ? 'Never write' : writePolicy === 'on_success' ? 'Write on success' : 'Write always'}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField
          label="Max records (1–100000)"
          min={1}
          max={100000}
          value={policy.maxRecords}
          onChange={(v) => onPatch({ maxRecords: v ?? 1000 })}
        />
        <NumberField
          label="Retention days (optional)"
          min={1}
          max={3650}
          value={policy.retentionDays}
          onChange={(v) => onPatch({ retentionDays: v ? Math.round(v) : undefined })}
        />
      </div>

      <Checkbox
        label="Require validation before promotion to durable memory"
        checked={policy.requireValidationForPromotion}
        onChange={(e) => onPatch({ requireValidationForPromotion: e.target.checked })}
      />
      {!policy.requireValidationForPromotion && (
        <p className="flex items-center gap-1.5 type-body-small text-warning" role="alert">
          <Glyph name="governance/safety_boundary" size={12} />
          Agents may never promote private conversation content to durable memory without
          validation — keep this on.
        </p>
      )}
    </div>
  );
}
