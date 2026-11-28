'use client';

import { use, useState } from 'react';
import { Glyph } from '@/components/glyph/Glyph';
import { Badge } from '@/components/ui/Badge';
import { StatusPill } from '@/components/ui/StatusPill';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { SkeletonRows } from '@/components/ui/Skeleton';
import { CandidateCompareTable } from '@/components/evaluations/CandidateCompareTable';
import { ScoreMatrix } from '@/components/evaluations/ScoreMatrix';
import { EvidenceInspector } from '@/components/evaluations/EvidenceInspector';
import { CostCompare } from '@/components/evaluations/CostCompare';
import { useEvaluationRun, useEvaluationComparison } from '@/lib/api/queries';

export default function EvaluationRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const run = useEvaluationRun(id);
  const comparison = useEvaluationComparison(id);
  const [selected, setSelected] = useState<{ caseId: string; label: string } | undefined>(undefined);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <Glyph name="navigation/arena" size={22} className="text-accent" />
            <h1 className="font-display type-heading-1 text-text-primary">Evaluation run</h1>
            {run.data && <StatusPill kind="run" state={run.data.state} />}
          </div>
          <p className="font-mono type-diagnostic text-text-tertiary">{id}</p>
        </div>
        {run.data?.suiteId && (
          <Badge glyph="governance/policy">suite {run.data.suiteId.slice(-6)}</Badge>
        )}
      </header>

      <DataBoundary
        sectionName="Evaluation run"
        state={queryState(run)}
        empty={
          <EmptyState
            glyph="states/dormant"
            title="Evaluation run not found"
            explanation="This run id does not exist in the current workspace scope."
          />
        }
      >
        {run.data ? (
          comparison.data ? (
            <div className="flex flex-col gap-5">
              <section aria-label="Candidate comparison">
                <h2 className="mb-2 flex items-center gap-2 type-heading-2 text-text-primary">
                  <Glyph name="workflow/parallel" size={17} />
                  Candidates
                </h2>
                <CandidateCompareTable comparison={comparison.data} />
              </section>

              <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
                <section aria-label="Score matrix">
                  <h2 className="mb-2 flex items-center gap-2 type-heading-2 text-text-primary">
                    <Glyph name="governance/policy" size={17} />
                    Case matrix
                  </h2>
                  <ErrorBoundary sectionName="Score matrix">
                    <ScoreMatrix comparison={comparison.data} selected={selected} onSelect={setSelected} />
                  </ErrorBoundary>
                </section>
                <section aria-label="Evidence">
                  <EvidenceInspector comparison={comparison.data} selected={selected} />
                </section>
              </div>

              <section aria-label="Cost comparison">
                <h2 className="mb-2 flex items-center gap-2 type-heading-2 text-text-primary">
                  <Glyph name="systems/database" size={17} />
                  Cost per case
                </h2>
                <div className="rounded-lg border border-border bg-surface p-4">
                  <CostCompare comparison={comparison.data} />
                </div>
              </section>
            </div>
          ) : (
            <SkeletonRows rows={3} />
          )
        ) : null}
      </DataBoundary>
    </div>
  );
}
