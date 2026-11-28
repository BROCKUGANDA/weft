'use client';

import { Glyph } from '@/components/glyph/Glyph';
import { Input, NumberField, Checkbox } from '@/components/ui/Field';
import { Select } from '@/components/ui/Select';
import type { ModelSettings } from '@weft/shared-types';

const PROVIDERS = ['anthropic', 'openai', 'azure', 'google', 'local'];

/** Model settings pane of the agent editor; edits flow up through onPatch. */
export function ModelSettingsForm({
  model,
  onPatch,
  errors,
}: {
  model: ModelSettings;
  onPatch: (patch: Partial<ModelSettings>) => void;
  errors: Record<string, string>;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Select
        label="Provider"
        required
        options={PROVIDERS.map((p) => ({ value: p, label: p }))}
        value={model.provider}
        onChange={(e) => onPatch({ provider: e.target.value })}
        error={errors['model.provider']}
        hint="Only policy-allowed providers can actually run."
      />
      <Input
        label="Model"
        required
        value={model.model}
        onChange={(e) => onPatch({ model: e.target.value })}
        error={errors['model.model']}
        hint="Provider model identifier, e.g. claude-sonnet-4-5."
      />
      <NumberField
        label="Temperature (0–2)"
        min={0}
        max={2}
        step={0.1}
        value={model.temperature}
        onChange={(temperature) => onPatch({ temperature })}
        error={errors['model.temperature']}
      />
      <NumberField
        label="Top P (0–1)"
        min={0}
        max={1}
        step={0.05}
        value={model.topP}
        onChange={(topP) => onPatch({ topP })}
        error={errors['model.topP']}
      />
      <NumberField
        label="Max output tokens (64–200000)"
        min={64}
        max={200000}
        value={model.maxOutputTokens}
        onChange={(maxOutputTokens) => onPatch({ maxOutputTokens: maxOutputTokens ? Math.round(maxOutputTokens) : undefined })}
        error={errors['model.maxOutputTokens']}
      />
      <Select
        label="Reasoning effort"
        options={[
          { value: '', label: 'Provider default' },
          { value: 'low', label: 'Low' },
          { value: 'medium', label: 'Medium' },
          { value: 'high', label: 'High' },
        ]}
        value={model.reasoningEffort ?? ''}
        onChange={(e) => onPatch({ reasoningEffort: (e.target.value || undefined) as ModelSettings['reasoningEffort'] })}
      />
      <div className="flex items-end pb-1">
        <Checkbox
          label="Provider-native structured outputs"
          checked={model.structuredOutputs ?? false}
          onChange={(e) => onPatch({ structuredOutputs: e.target.checked })}
        />
      </div>
      <div className="flex items-end pb-1">
        <Checkbox
          label="Pin a seed (reproducible sampling)"
          checked={model.seed !== undefined}
          onChange={(e) => onPatch({ seed: e.target.checked ? (model.seed ?? 0) : undefined })}
        />
      </div>
      {model.seed !== undefined && (
        <NumberField
          label="Seed"
          value={model.seed}
          onChange={(seed) => onPatch({ seed: seed !== undefined ? Math.round(seed) : undefined })}
          error={errors['model.seed']}
        />
      )}
      <p className="type-body-small text-text-tertiary sm:col-span-2">
        <Glyph name="agents/monitoring" size={12} className="mr-1 inline" />
        These values are sent to the provider as-is; the runtime records them in the agent version
        config hash.
      </p>
    </div>
  );
}
