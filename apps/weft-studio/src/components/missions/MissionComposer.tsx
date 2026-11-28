'use client';

import { useState } from 'react';
import { Glyph } from '@/components/glyph/Glyph';
import { Button } from '@/components/ui/Button';
import { Input, Checkbox } from '@/components/ui/Field';
import { Select } from '@/components/ui/Select';
import { Badge } from '@/components/ui/Badge';

export interface ConstraintListProps {
  label: string;
  hint?: string;
  items: string[];
  onChange: (items: string[]) => void;
  addLabel: string;
  max?: number;
  placeholder?: string;
}

/** Shared string-list editor used by constraints, outputs and sources. */
export function ConstraintList({ label, hint, items, onChange, addLabel, max = 25, placeholder }: ConstraintListProps) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | undefined>();

  const add = () => {
    const value = draft.trim();
    if (!value) return;
    if (items.length >= max) {
      setError(`At most ${max} entries`);
      return;
    }
    setError(undefined);
    onChange([...items, value]);
    setDraft('');
  };

  return (
    <div className="flex flex-col gap-1.5">
      <span className="type-caption uppercase text-text-secondary">{label}</span>
      {items.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {items.map((item, index) => (
            <li key={`${item}-${index}`}>
              <button
                type="button"
                onClick={() => onChange(items.filter((_, i) => i !== index))}
                className="inline-flex items-center gap-1.5 rounded-pill border border-border bg-surface-raised px-2.5 py-1 font-mono type-diagnostic text-text-primary hover:border-critical hover:text-critical"
                aria-label={`Remove ${item}`}
              >
                {item}
                <Glyph name="states/cancelled" size={10} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          placeholder={placeholder}
          aria-label={`Add ${label.toLowerCase()}`}
          className="h-9 flex-1 rounded-md border border-border bg-surface-raised px-3 type-body-small text-text-primary placeholder:text-text-tertiary focus:border-accent"
        />
        <Button type="button" size="sm" variant="secondary" glyph="workflow/merge" onClick={add}>
          {addLabel}
        </Button>
      </div>
      {(hint || error) && (
        <p className={`type-body-small ${error ? 'text-critical' : 'text-text-tertiary'}`}>{error ?? hint}</p>
      )}
    </div>
  );
}

export interface BudgetPickerProps {
  amountUsd: number | undefined;
  deadlineMinutes: number | undefined;
  onChange: (patch: { amountUsd?: number; deadlineMinutes?: number }) => void;
  error?: string;
}

export function BudgetPicker({ amountUsd, deadlineMinutes, onChange, error }: BudgetPickerProps) {
  return (
    <fieldset className="rounded-lg border border-border bg-surface p-4">
      <legend className="flex items-center gap-1.5 px-1 type-caption uppercase text-text-secondary">
        <Glyph name="systems/database" size={13} />
        Budget
      </legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label="Max spend (USD)"
          type="number"
          min={0.01}
          max={10000}
          step="0.5"
          value={amountUsd}
          onChange={(event) => onChange({ amountUsd: Number(event.target.value) })}
          error={error}
          required
        />
        <Input
          label="Deadline (minutes, optional)"
          type="number"
          min={1}
          max={10080}
          value={deadlineMinutes}
          onChange={(event) => {
            const raw = event.target.value;
            onChange({ deadlineMinutes: raw === '' ? undefined : Number(raw) });
          }}
          hint="Up to 7 days."
        />
      </div>
      <p className="mt-2 type-body-small text-text-tertiary">
        Runs stop with a budget event when the ceiling is reached — the console reports the event,
        it never hides overspend.
      </p>
    </fieldset>
  );
}

export interface RiskPickerProps {
  value: 'low' | 'medium' | 'high';
  onChange: (value: 'low' | 'medium' | 'high') => void;
}

const RISK_META: Record<RiskPickerProps['value'], { glyph: string; description: string }> = {
  low: { glyph: 'states/success', description: 'Read-mostly work against approved sources.' },
  medium: { glyph: 'states/warning', description: 'Standard operations with review-level ceilings.' },
  high: { glyph: 'states/failure', description: 'Consequential operations; approval required, cannot start authorized.' },
};

export function RiskPicker({ value, onChange }: RiskPickerProps) {
  return (
    <div role="radiogroup" aria-label="Risk profile" className="grid gap-2 sm:grid-cols-3">
      {(['low', 'medium', 'high'] as const).map((risk) => (
        <button
          key={risk}
          type="button"
          role="radio"
          aria-checked={value === risk}
          onClick={() => onChange(risk)}
          className={`rounded-lg border px-3.5 py-3 text-left transition-colors dur-micro ease-standard ${
            value === risk ? 'border-accent bg-accent/10' : 'border-border hover:border-border-strong'
          }`}
        >
          <span className="mb-1 flex items-center gap-2 type-body-small font-medium text-text-primary">
            <Glyph name={RISK_META[risk].glyph} size={14} />
            {risk} risk
          </span>
          <span className="type-body-small text-text-secondary">{RISK_META[risk].description}</span>
        </button>
      ))}
    </div>
  );
}

export interface ApprovalConfigProps {
  required: boolean;
  requiredApprovals: number;
  roles: string[];
  onChange: (patch: { required?: boolean; requiredApprovals?: number; roles?: string[] }) => void;
  error?: string;
}

const ROLES = ['owner', 'admin', 'operator', 'reviewer'];

export function ApprovalConfigForm({ required, requiredApprovals, roles, onChange, error }: ApprovalConfigProps) {
  return (
    <fieldset className="rounded-lg border border-border bg-surface p-4">
      <legend className="flex items-center gap-1.5 px-1 type-caption uppercase text-text-secondary">
        <Glyph name="governance/approval" size={13} />
        Approval requirements
      </legend>
      <div className="flex flex-col gap-3">
        <Checkbox
          label="Require human approval before consequential steps"
          checked={required}
          onChange={(e) => onChange({ required: e.target.checked })}
        />
        {required && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Approvals required"
                type="number"
                min={1}
                max={5}
                value={requiredApprovals}
                onChange={(event) => onChange({ requiredApprovals: Number(event.target.value) || 1 })}
              />
              <Select
                label="Add required role"
                options={[{ value: '', label: 'Select a role…' }, ...ROLES.map((r) => ({ value: r, label: r }))]}
                value=""
                onChange={(e) => {
                  if (e.target.value && !roles.includes(e.target.value)) {
                    onChange({ roles: [...roles, e.target.value] });
                  }
                }}
              />
            </div>
            {roles.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {roles.map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => onChange({ roles: roles.filter((r) => r !== role) })}
                    aria-label={`Remove role ${role}`}
                    className="inline-flex items-center gap-1.5 rounded-pill border border-border bg-surface-raised px-2.5 py-1 type-caption uppercase text-text-primary hover:border-critical hover:text-critical"
                  >
                    {role}
                    <Glyph name="states/cancelled" size={10} />
                  </button>
                ))}
              </div>
            )}
            {error && (
              <p role="alert" className="type-body-small text-critical">
                {error}
              </p>
            )}
          </>
        )}
        {!required && <Badge glyph="governance/policy">Mission runs without a human gate</Badge>}
      </div>
    </fieldset>
  );
}
