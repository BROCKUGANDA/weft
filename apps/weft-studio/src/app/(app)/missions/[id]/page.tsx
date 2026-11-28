'use client';

import { use } from 'react';
import { Glyph } from '@/components/glyph/Glyph';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { MissionSpecSummary } from '@/components/missions/MissionSpecSummary';
import { PlanningStageList } from '@/components/missions/PlanningStageList';
import { useMission, useMissionPlanProgress } from '@/lib/api/queries';
import { apiData } from '@/lib/api/client';
import { routes } from '@/lib/api/routes';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui/Toast';
import { formatRelativeTime } from '@/lib/format';
import { isApiError } from '@/lib/api/client';

export default function MissionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const mission = useMission(id);
  // Planning progress polls only while the final stage has not completed
  // (the hook stops its interval once stageIndex reaches the last stage).
  const plan = useMissionPlanProgress(id, true);
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const startPlanning = async () => {
    try {
      await apiData(routes.missions.plan(id));
      await queryClient.invalidateQueries({ queryKey: ['missions', id, 'plan'] });
      showToast({ title: 'Planning started', description: 'Stage progress appears as the server reports it.', tone: 'success' });
    } catch (error) {
      showToast({
        title: 'Could not start planning',
        description: error instanceof Error ? error.message : undefined,
        correlationId: isApiError(error) ? error.correlationId : undefined,
        tone: 'error',
      });
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <Glyph name="navigation/loom" size={22} className="text-accent" />
            <h1 className="font-display type-heading-1 text-text-primary">Mission</h1>
            {mission.data && (
              <Badge glyph="governance/audit">v{mission.data.version}</Badge>
            )}
          </div>
          <p className="font-mono type-diagnostic text-text-tertiary">{id}</p>
        </div>
        <Button
          variant="primary"
          glyph="agents/planning"
          onClick={() => void startPlanning()}
          disabled={plan.isFetching}
        >
          {plan.data ? 'Regenerate plan' : 'Generate workflow proposal'}
        </Button>
      </header>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Specification" glyph="navigation/loom" subtitle="What the mission pins down" />
          <CardBody>
            <DataBoundary
              sectionName="Mission"
              state={queryState(mission)}
              empty={
                <EmptyState
                  glyph="states/dormant"
                  title="Mission not found"
                  explanation="This mission id does not exist in the current workspace scope."
                />
              }
            >
              {mission.data && <MissionSpecSummary spec={mission.data} />}
            </DataBoundary>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Planning sequence"
            glyph="agents/planning"
            subtitle="Server-reported stage order — no fabricated progress"
            actions={
              plan.data && (
                <span className="type-caption text-text-tertiary">
                  updated {formatRelativeTime(plan.data.updatedAt)}
                </span>
              )
            }
          />
          <CardBody>
            {plan.data ? (
              <PlanningStageList
                currentStage={plan.data.stage}
                currentIndex={plan.data.stageIndex}
                stageCount={plan.data.stageCount}
                message={plan.data.message}
              />
            ) : (
              <PlanningStageList currentStage={undefined} currentIndex={undefined} stageCount={7} />
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
