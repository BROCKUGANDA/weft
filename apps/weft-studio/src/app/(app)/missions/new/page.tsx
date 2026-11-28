'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { missionSpecSchema } from '@weft/validation-schemas';
import { Glyph } from '@/components/glyph/Glyph';
import { Button } from '@/components/ui/Button';
import { Input, Textarea, NumberField } from '@/components/ui/Field';
import { Select } from '@/components/ui/Select';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  BudgetPicker,
  ApprovalConfigForm,
  ConstraintList,
  RiskPicker,
} from '@/components/missions/MissionComposer';
import { useCreateMission, useMissionTemplates, useWorkspaces } from '@/lib/api/queries';
import { useUnsavedGuard } from '@/lib/sync/unsaved-changes';
import { useToast } from '@/components/ui/Toast';
import { issuesByPath } from '@/lib/sync/revision';
import { isApiError } from '@/lib/api/client';
import type { z } from 'zod';

/** Mission spec draft — mirrors missionSpecSchema input types via zod inference. */
type MissionDraft = {
  objective: string;
  desiredOutputs: string[];
  constraints: string[];
  availableSources: string[];
  allowedToolIds: string[];
  budget: { amountUsd: number; currency: 'USD'; deadlineMinutes?: number };
  riskProfile: 'low' | 'medium' | 'high';
  approvalRequirements: { required: boolean; requiredApprovals: number; roles: string[] };
  executionMode: 'simulation' | 'prepared' | 'authorized';
  workspaceId: string;
};

const initialDraft: MissionDraft = {
  objective: '',
  desiredOutputs: [],
  constraints: [],
  availableSources: [],
  allowedToolIds: [],
  budget: { amountUsd: 5, currency: 'USD' },
  riskProfile: 'medium',
  approvalRequirements: { required: false, requiredApprovals: 1, roles: [] },
  executionMode: 'simulation',
  workspaceId: '',
};

export default function ComposeMissionPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const { setDirty } = useUnsavedGuard();
  const createMission = useCreateMission();
  const workspaces = useWorkspaces();
  const templates = useMissionTemplates();

  const [draft, setDraft] = useState<MissionDraft>(initialDraft);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const patch = (update: Partial<MissionDraft>) => {
    setDraft((prev) => ({ ...prev, ...update }));
    setDirty('dirty');
  };

  const validate = (): boolean => {
    const result = missionSpecSchema.safeParse(draft);
    if (result.success) {
      setErrors({});
      return true;
    }
    setErrors(issuesByPath(result.error.issues));
    return false;
  };

  const submit = async () => {
    if (!validate()) {
      showToast({
        title: 'The mission spec is not valid yet',
        description: 'Fix the highlighted fields before planning.',
        tone: 'warning',
      });
      return;
    }
    try {
      const created = await createMission.mutateAsync(draft);
      setDirty('clean');
      showToast({ title: 'Mission created', description: 'Open it to start planning.', tone: 'success' });
      router.push(`/missions/${created.missionId}`);
    } catch (error) {
      showToast({
        title: 'Could not create the mission',
        description: error instanceof Error ? error.message : undefined,
        correlationId: isApiError(error) ? error.correlationId : undefined,
        tone: 'error',
      });
    }
  };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <header>
        <h1 className="font-display type-heading-1 text-text-primary">Compose a mission</h1>
        <p className="type-body text-text-secondary">
          The spec is validated against the platform schema — the same one the API enforces.
        </p>
      </header>

      <section aria-label="Templates">
        <DataBoundary
          sectionName="Mission templates"
          state={queryState(templates, (page) => page.data.length === 0)}
          empty={<p className="type-body-small text-text-tertiary">No templates published yet.</p>}
        >
          <div className="flex flex-wrap gap-2">
            {(templates.data?.data ?? []).map((template) => (
              <button
                key={template.id}
                type="button"
                onClick={() =>
                  patch({
                    objective: template.objectiveSeed,
                    desiredOutputs: template.suggestedOutputs,
                    constraints: template.suggestedConstraints,
                  })
                }
                className="flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 type-body-small text-text-primary hover:border-border-strong"
              >
                <Glyph name="navigation/loom" size={13} className="text-accent" />
                {template.name}
              </button>
            ))}
          </div>
        </DataBoundary>
      </section>

      <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} className="flex flex-col gap-5">
        <Textarea
          label="Objective"
          required
          value={draft.objective}
          onChange={(e) => patch({ objective: e.target.value })}
          error={errors.objective}
          hint="At least 12 characters. Be concrete about the outcome you want."
        />

        <div className="rounded-lg border border-border bg-surface p-4">
          <ConstraintList
            label="Desired outputs"
            items={draft.desiredOutputs}
            onChange={(items) => patch({ desiredOutputs: items })}
            addLabel="Add output"
            max={10}
            placeholder="e.g. incident.report.md"
          />
          <div className="mt-3">
            <ConstraintList
              label="Constraints"
              items={draft.constraints}
              onChange={(items) => patch({ constraints: items })}
              addLabel="Add constraint"
              placeholder="e.g. Cite every claim from indexed sources"
            />
          </div>
          <div className="mt-3">
            <ConstraintList
              label="Available sources"
              items={draft.availableSources}
              onChange={(items) => patch({ availableSources: items })}
              addLabel="Add source"
              placeholder="e.g. Plant floor wiki"
            />
          </div>
        </div>

        <Select
          label="Workspace"
          required
          options={[
            { value: '', label: 'Select a workspace…' },
            ...(workspaces.data?.data ?? []).map((w) => ({ value: w.id, label: w.name })),
          ]}
          value={draft.workspaceId}
          onChange={(e) => patch({ workspaceId: e.target.value })}
          error={errors.workspaceId}
        />

        <BudgetPicker
          amountUsd={draft.budget?.amountUsd}
          deadlineMinutes={draft.budget?.deadlineMinutes}
          error={errors.budget}
          onChange={(p) =>
            patch({ budget: { ...(draft.budget ?? { amountUsd: 5, currency: 'USD' as const }), ...p } })
          }
        />

        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="mb-2 flex items-center gap-1.5 type-caption uppercase text-text-secondary">
            <Glyph name="governance/safety_boundary" size={13} />
            Risk profile
          </p>
          <RiskPicker value={draft.riskProfile} onChange={(riskProfile) => patch({ riskProfile })} />
          <p className="mt-2 type-body-small text-critical">{errors.riskProfile ?? errors.executionMode}</p>
        </div>

        <Select
          label="Execution mode"
          options={[
            { value: 'simulation', label: 'Simulation — no external effects' },
            { value: 'prepared', label: 'Prepared — staged, needs review to proceed' },
            { value: 'authorized', label: 'Authorized — may execute within policy' },
          ]}
          value={draft.executionMode}
          onChange={(e) => patch({ executionMode: e.target.value as MissionDraft['executionMode'] })}
          hint={draft.riskProfile === 'high' && draft.executionMode === 'authorized' ? 'High-risk missions may not start directly in authorized mode.' : undefined}
          error={errors.executionMode}
        />

        <ApprovalConfigForm
          required={draft.approvalRequirements.required}
          requiredApprovals={draft.approvalRequirements.requiredApprovals}
          roles={draft.approvalRequirements.roles}
          error={errors.approvalRequirements}
          onChange={(p) =>
            patch({ approvalRequirements: { ...draft.approvalRequirements, ...p } })
          }
        />

        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => { setDraft(initialDraft); setDirty('clean'); }}>
            Reset
          </Button>
          <Button type="submit" variant="primary" glyph="navigation/loom" loading={createMission.isPending}>
            Create mission
          </Button>
        </div>
      </form>
    </div>
  );
}
