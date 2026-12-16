'use client';

import Link from 'next/link';
import { Glyph } from '@/components/glyph/Glyph';
import { Badge } from '@/components/ui/Badge';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { StatusPill } from '@/components/ui/StatusPill';
import { CostMeter } from '@/components/ui/CostMeter';
import { EmptyState } from '@/components/ui/EmptyState';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import {
  useApprovals,
  useMissions,
  useRunEvents,
  useRuns,
  useAgents,
} from '@/lib/api/queries';
import { useSession } from '@/lib/auth/session-context';
import { formatRelativeTime, formatUsd } from '@/lib/format';

export default function WorkspaceHomePage() {
  const { user } = useSession();
  const runs = useRuns();
  const missions = useMissions();
  const approvals = useApprovals();
  const agents = useAgents();

  const recentRuns = (runs.data?.data ?? []).slice(0, 5);
  const events = useRunEvents(recentRuns[0]?.id, false);
  const activeRuns = (runs.data?.data ?? []).filter((r) =>
    ['running', 'planning', 'queued', 'retrying'].includes(r.state),
  );
  const pendingApprovals = (approvals.data?.data ?? []).filter((a) => a.state === 'pending');
  const recentEvents = (events.data?.data ?? []).slice(-6).reverse();

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-display type-heading-1 text-text-primary">
          Good to see you{user ? `, ${user.displayName.split(' ')[0]}` : ''}.
        </h1>
        <p className="type-body text-text-secondary">
          Workspace overview — what is running, what needs a human, and what it costs.
        </p>
      </header>

      <section aria-label="Today at a glance" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          glyph="navigation/theatre"
          label="Active runs"
          value={String(activeRuns.length)}
          detail={recentRuns[0] ? `Latest: ${recentRuns[0].state.replace(/_/g, ' ')}` : 'No runs yet'}
          href="/runs"
        />
        <SummaryCard
          glyph="governance/approval"
          label="Pending approvals"
          value={String(pendingApprovals.length)}
          detail={pendingApprovals[0] ? `Expires ${formatRelativeTime(pendingApprovals[0].expiresAt)}` : 'Inbox clear'}
          href="/approvals"
        />
        <SummaryCard
          glyph="navigation/loom"
          label="Missions"
          value={String(missions.data?.data?.length ?? 0)}
          detail={missions.data?.data[0]?.objective ? `Latest: ${missions.data.data[0].objective.slice(0, 42)}…` : 'None composed'}
          href="/missions"
        />
        <SummaryCard
          glyph="agents/research"
          label="Agents"
          value={String(agents.data?.data?.length ?? 0)}
          detail={
            (agents.data?.data ?? []).filter((a) => a.lifecycleState === 'published').length +
            ' published'
          }
          href="/agents"
        />
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <section aria-label="Recent runs">
          <DataBoundary
            sectionName="Recent runs"
            state={queryState(runs, (page) => page.data.length === 0)}
            empty={
              <EmptyState
                glyph="navigation/theatre"
                title="No runs yet"
                explanation="Runs appear here the moment a workflow executes. Start one from a mission or a workflow version."
                primaryAction={
                  <Link href="/missions" className="inline-flex h-9 items-center gap-2 rounded-md bg-accent px-4 type-body-small font-medium text-background hover:brightness-110">
                    <Glyph name="navigation/loom" size={14} /> Compose a mission
                  </Link>
                }
                alternative={
                  <Link href="/workflows" className="type-body-small text-accent underline underline-offset-2">
                    Or open the workflow editor
                  </Link>
                }
              />
            }
          >
            <ul className="flex flex-col gap-2">
              {recentRuns.map((run) => (
                <li key={run.id}>
                  <Link
                    href={`/runs/${run.id}`}
                    className="flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3 transition-colors dur-micro ease-standard hover:border-border-strong"
                  >
                    <StatusPill kind="run" state={run.state} />
                    <span className="font-mono type-body-small text-text-secondary">{run.id}</span>
                    <span className="ml-auto flex items-center gap-3">
                      <CostMeter costUsd={run.cost.totalCostUsd} compact label="cost" />
                      <Glyph name="navigation/theatre" size={13} className="text-text-tertiary" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </DataBoundary>
        </section>

        <section aria-label="Latest events">
          <Card>
            <CardHeader
              title="Latest events"
              subtitle="Sequenced envelopes from the most recent run"
              glyph="workflow/transform"
              actions={
                recentRuns[0] && (
                  <Link href={`/runs/${recentRuns[0].id}`} className="type-caption uppercase text-accent underline underline-offset-2">
                    Open run
                  </Link>
                )
              }
            />
            <CardBody>
              {recentEvents.length === 0 ? (
                <EmptyState
                  glyph="states/synchronizing"
                  title="No events received"
                  explanation="The event stream is quiet. Events appear here as soon as a run executes a node."
                />
              ) : (
                <ol className="flex flex-col gap-2.5">
                  {recentEvents.map((event) => (
                    <li key={event.eventId} className="flex items-center gap-2.5">
                      <span className="font-mono type-diagnostic text-text-tertiary">
                        #{event.sequence}
                      </span>
                      <Badge tone="accent" glyph="workflow/sequence">
                        {event.type}
                      </Badge>
                      <span className="type-caption text-text-tertiary">
                        {formatRelativeTime(event.occurredAt)}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </CardBody>
          </Card>
        </section>
      </div>

      <section aria-label="Spend" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {activeRuns.slice(0, 4).map((run) => (
          <Card key={run.id}>
            <CardBody className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="font-mono type-diagnostic text-text-secondary">{run.id}</span>
                <StatusPill kind="run" state={run.state} />
              </div>
              <CostMeter costUsd={run.cost.totalCostUsd} budgetUsd={15} label="Run budget" />
              <p className="type-caption text-text-tertiary">
                {run.mode} mode · started {formatRelativeTime(run.startedAt)}
              </p>
            </CardBody>
          </Card>
        ))}
      </section>
    </div>
  );
}

function SummaryCard({
  glyph,
  label,
  value,
  detail,
  href,
}: {
  glyph: string;
  label: string;
  value: string;
  detail?: string;
  href: string;
}) {
  return (
    <Link href={href} className="group">
      <Card className="h-full transition-colors dur-micro ease-standard group-hover:border-border-strong">
        <CardBody>
          <div className="mb-2 flex items-center gap-2">
            <Glyph name={glyph} size={15} className="text-accent" />
            <span className="type-micro-label uppercase text-text-tertiary">{label}</span>
          </div>
          <p className="font-display type-heading-2 text-text-primary">{value}</p>
          {detail && <p className="type-caption text-text-tertiary">{detail}</p>}
        </CardBody>
      </Card>
    </Link>
  );
}
