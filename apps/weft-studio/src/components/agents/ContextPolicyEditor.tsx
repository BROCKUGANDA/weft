'use client';

import { Glyph } from '@/components/glyph/Glyph';
import { Checkbox } from '@/components/ui/Field';
import { NumberField } from '@/components/ui/Field';
import type { ContextPolicy } from '@weft/shared-types';
import { ConstraintList } from '../missions/MissionComposer';

/** Context retrieval policy: sources, budgets, access-scope enforcement, citations. */
export function ContextPolicyEditor({
  policy,
  onPatch,
  suggestedSources = [],
}: {
  policy: ContextPolicy;
  onPatch: (patch: Partial<ContextPolicy>) => void;
  suggestedSources?: string[];
}) {
  return (
    <div className="flex flex-col gap-4">
      <ConstraintList
        label="Context sources"
        items={policy.sources}
        onChange={(sources) => onPatch({ sources })}
        addLabel="Add source"
        placeholder="e.g. Plant floor wiki"
      />
      {suggestedSources.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {suggestedSources.map((source) => (
            <button
              key={source}
              type="button"
              aria-label={`Add context source ${source}`}
              onClick={() => {
                if (!policy.sources.includes(source)) onPatch({ sources: [...policy.sources, source] });
              }}
              className="inline-flex items-center gap-1.5 rounded-pill border border-border bg-surface-raised px-2.5 py-1 type-caption text-text-secondary hover:text-text-primary"
            >
              <Glyph name="systems/context" size={11} />
              {source}
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField
          label="Max chunks per retrieval (1–200)"
          min={1}
          max={200}
          value={policy.maxChunksPerRetrieval}
          onChange={(v) => onPatch({ maxChunksPerRetrieval: v ?? 12 })}
        />
        <NumberField
          label="Max context tokens (256–1,000,000)"
          min={256}
          max={1000000}
          value={policy.maxContextTokens}
          onChange={(v) => onPatch({ maxContextTokens: v ?? 32000 })}
        />
        <NumberField
          label="Minimum source quality (0–1, optional)"
          min={0}
          max={1}
          step={0.05}
          value={policy.minimumSourceQuality}
          onChange={(v) => onPatch({ minimumSourceQuality: v })}
        />
        <NumberField
          label="Max source age (days, optional)"
          min={1}
          value={policy.maxAgeDays}
          onChange={(v) => onPatch({ maxAgeDays: v ? Math.round(v) : undefined })}
        />
      </div>
      <div className="flex flex-col gap-2.5">
        <Checkbox
          label="Enforce access scope at retrieval time (tenant + role constraints)"
          checked={policy.enforceAccessScope}
          onChange={(e) => onPatch({ enforceAccessScope: e.target.checked })}
        />
        {!policy.enforceAccessScope && (
          <p className="flex items-center gap-1.5 type-body-small text-warning" role="alert">
            <Glyph name="governance/safety_boundary" size={12} />
            Retrieval without scope enforcement can leak across tenancy boundaries — leave this on
            unless you know why.
          </p>
        )}
        <Checkbox
          label="Require citations for retrieved content"
          checked={policy.requireCitations}
          onChange={(e) => onPatch({ requireCitations: e.target.checked })}
        />
      </div>
    </div>
  );
}
