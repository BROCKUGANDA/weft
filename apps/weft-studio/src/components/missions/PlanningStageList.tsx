import { Glyph } from '@/components/glyph/Glyph';
import { Badge } from '@/components/ui/Badge';
import type { MissionPlanStage } from '@weft/shared-types';

const STAGE_META: Array<{ id: MissionPlanStage; label: string; glyph: string; description: string }> = [
  { id: 'interpreting_objective', label: 'Interpreting the objective', glyph: 'agents/planning', description: 'Objective, outputs and constraints are parsed into structured intent.' },
  { id: 'identifying_capabilities', label: 'Identifying capabilities', glyph: 'agents/research', description: 'Which agent roles and skills the objective actually needs.' },
  { id: 'resolving_tools', label: 'Resolving tools', glyph: 'systems/tool', description: 'Tools are matched to capability needs against the allow-list.' },
  { id: 'planning_agent_roles', label: 'Planning agent roles', glyph: 'agents/analysis', description: 'A role per step: research, verification, extraction, reporting.' },
  { id: 'establishing_dependencies', label: 'Establishing dependencies', glyph: 'workflow/sequence', description: 'Ordering and data flow between the planned nodes.' },
  { id: 'applying_governance', label: 'Applying governance', glyph: 'governance/policy', description: 'Execution levels, approvals and budget ceilings are attached.' },
  { id: 'validating_proposal', label: 'Validating the proposal', glyph: 'agents/verification', description: 'The resulting graph is checked before anything runs.' },
];

export type StageStatus = 'pending' | 'active' | 'done';

/**
 * The planning sequence renders NAMED STAGES with their status — explicitly no
 * progress percentages (repo rule 6: percentages must be grounded in real
 * processing; stage order is the honest signal).
 */
export function PlanningStageList({
  currentStage,
  currentIndex,
  stageCount,
  message,
}: {
  currentStage: MissionPlanStage | string | undefined;
  currentIndex: number | undefined;
  stageCount: number | undefined;
  message?: string;
}) {
  return (
    <div>
      <ol className="flex flex-col" aria-label="Mission planning stages">
        {STAGE_META.map((stage, index) => {
          const status: StageStatus =
            currentIndex === undefined
              ? 'pending'
              : index < currentIndex
                ? 'done'
                : index === currentIndex
                  ? 'active'
                  : 'pending';
          const active = status === 'active';
          return (
            <li
              key={stage.id}
              aria-current={active ? 'step' : undefined}
              className={`flex items-start gap-3 border-l-2 py-3 pl-4 ${
                status === 'done'
                  ? 'border-success'
                  : active
                    ? 'border-accent'
                    : 'border-border'
              }`}
            >
              <span
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  status === 'done'
                    ? 'bg-success/10 text-success'
                    : active
                      ? 'bg-accent/10 text-accent'
                      : 'bg-surface-raised text-text-tertiary'
                }`}
              >
                <Glyph
                  name={status === 'done' ? 'states/success' : active ? 'states/processing' : stage.glyph}
                  size={16}
                />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className={`type-heading-3 ${status === 'pending' ? 'text-text-tertiary' : 'text-text-primary'}`}>
                    {stage.label}
                  </h3>
                  <Badge tone={status === 'done' ? 'success' : active ? 'accent' : 'neutral'}>
                    {status === 'done' ? 'Complete' : active ? 'In progress' : 'Pending'}
                  </Badge>
                </div>
                <p className="type-body-small text-text-secondary">{stage.description}</p>
                {active && message && (
                  <p className="type-diagnostic mt-1 text-accent">{message}</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {stageCount !== undefined && stageCount !== STAGE_META.length && (
        <p className="type-caption text-warning">
          The server reported {stageCount} stages; this build expects {STAGE_META.length}.
        </p>
      )}
    </div>
  );
}
