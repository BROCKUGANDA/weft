'use client';

import { Glyph } from '@/components/glyph/Glyph';

const LEVELS = [
  {
    id: 'observe',
    glyph: 'agents/monitoring',
    label: 'Observe',
    description: 'Read-only. The agent watches and reports; nothing changes.',
  },
  {
    id: 'prepare',
    glyph: 'agents/planning',
    label: 'Prepare',
    description: 'Drafts and stages operations for a human to trigger.',
  },
  {
    id: 'review',
    glyph: 'agents/verification',
    label: 'Review',
    description: 'May act after a reviewer approves the fingerprinted operation.',
  },
  {
    id: 'execute',
    glyph: 'states/active',
    label: 'Execute',
    description: 'May perform consequential operations within policy ceilings.',
  },
] as const;

/** Default execution level selector for the organization policy. */
export function ExecutionLevelSelector({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (level: 'observe' | 'prepare' | 'review' | 'execute') => void;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label="Default execution level" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      {LEVELS.map((level) => (
        <button
          key={level.id}
          type="button"
          role="radio"
          aria-checked={value === level.id}
          disabled={disabled}
          onClick={() => onChange(level.id)}
          className={`rounded-lg border px-3.5 py-3 text-left transition-colors dur-micro ease-standard disabled:cursor-not-allowed disabled:opacity-50 ${
            value === level.id ? 'border-accent bg-accent/10' : 'border-border hover:border-border-strong'
          }`}
        >
          <span className="mb-1 flex items-center gap-2 type-body-small font-medium text-text-primary">
            <Glyph name={level.glyph} size={14} />
            {level.label}
          </span>
          <span className="type-body-small text-text-secondary">{level.description}</span>
        </button>
      ))}
    </div>
  );
}
