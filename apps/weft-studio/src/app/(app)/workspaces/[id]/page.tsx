'use client';

import Link from 'next/link';
import { use } from 'react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { StatusPill } from '@/components/ui/StatusPill';
import { CostMeter } from '@/components/ui/CostMeter';
import { Glyph } from '@/components/glyph/Glyph';
import { useMissions, useRuns, useWorkspace, useAgents } from '@/lib/api/queries';
import { formatRelativeTime, formatUsd } from '@/lib/format';

export default function WorkspaceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const workspace = useWorkspace(id);
  const missions = useMissions();
  const runs = useRuns();
  const agents = useAgents();

  const scopedMissions = (missions.data?.data ?? []).filter((m) => m.workspaceId === id);
  const scopedRuns = (runs.data?.data ?? []).filter((r) => r.workspaceId === id);
  const scopedAgents = (agents.data?.data ?? []).filter((a) => a.workspaceId === id);
  const spend = scopedRuns.reduce((sum, run) => sum + run.cost.totalCostUsd, 0);

  return (
    <div className="flex flex-col gap-6">
      <header>
        <div className="flex items-center gap-3">
          <Glyph name="navigation/library" size={22} className="text-accent" />
          <h1 className="font-display type-heading-1 text-text-primary">
            {workspace.data?.name ?? 'Workspace'}
          </h1>
        </div>
        <p className="type-body text-text-secondary">
          {workspace.data?.description ?? 'Loading workspace…'}
        </p>
      </header>

      <section aria-label="Workspace figures" className="grid gap-4 sm:grid-cols-4">
        <FigureCard glyph="navigation/loom" label="Missions" value={String(scopedMissions.length)} />
        <FigureCard glyph="agents/research" label="Agents" value={String(scopedAgents.length)} />
        <FigureCard glyph="navigation/theatre" label="Runs" value={String(scopedRuns.length)} />
        <FigureCard glyph="systems/database" label="Spend (loaded runs)" value={formatUsd(spend)} />
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <section aria-label="Missions in this workspace">
          <DataBoundary
            sectionName="Missions"
            state={queryState(missions, (page) => scopedMissions.length === 0)}
            empty={
              <EmptyState
                glyph="navigation/loom"
                title="No missions in this workspace"
                explanation="Compose a mission to give the planning sequence its objective, constraints and budget."
                primaryAction={
                  <Link href="/missions" className="inline-flex h-9 items-center gap-2 rounded-md bg-accent px-4 type-body-small font-medium text-background hover:brightness-110">
                    <Glyph name="navigation/loom" size={14} /> Open Mission Desk
                  </Link>
                }
              />
            }
          >
            <ul className="flex flex-col gap-2">
              {scopedMissions.map((mission) => (
                <li key={mission.missionId}>
                  <Link
                    href={`/missions/${mission.missionId}`}
                    className="flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3 hover:border-border-strong"
                  >
                    <StatusPill kind="generic" state={mission.riskProfile} label={`risk: ${mission.riskProfile}`} />
                    <span className="min-w-0 flex-1 truncate type-body-small text-text-primary">
                      {mission.objective}
                    </span>
                    <span className="type-caption text-text-tertiary">{formatUsd(mission.budget.amountUsd)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </DataBoundary>
        </section>

        <section aria-label="Runs in this workspace">
          <DataBoundary
            sectionName="Runs"
            state={queryState(runs, (page) => scopedRuns.length === 0)}
            empty={
              <EmptyState
                glyph="navigation/theatre"
                title="No runs in this workspace"
                explanation="Runs land here as soon as a workflow in this workspace executes."
                alternative={
                  <Link href="/workflows" className="type-body-small text-accent underline underline-offset-2">
                    Open the workflow editor
                  </Link>
                }
              />
            }
          >
            <ul className="flex flex-col gap-2">
              {scopedRuns.slice(0, 8).map((run) => (
                <li key={run.id}>
                  <Link
                    href={`/runs/${run.id}`}
                    className="flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3 hover:border-border-strong"
                  >
                    <StatusPill kind="run" state={run.state} />
                    <span className="font-mono type-body-small text-text-secondary">{run.id}</span>
                    <span className="ml-auto">
                      <CostMeter costUsd={run.cost.totalCostUsd} compact label="cost" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </DataBoundary>
        </section>
      </div>
    </div>
  );
}

function FigureCard({ glyph, label, value }: { glyph: string; label: string; value: string }) {
  return (
    <Card>
      <CardBody>
        <div className="mb-1.5 flex items-center gap-2">
          <Glyph name={glyph} size={14} className="text-accent" />
          <span className="type-micro-label uppercase text-text-tertiary">{label}</span>
        </div>
        <p className="font-display type-heading-2 text-text-primary">{value}</p>
      </CardBody>
    </Card>
  );
}
