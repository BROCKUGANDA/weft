'use client';

import { use } from 'react';
import { Glyph } from '@/components/glyph/Glyph';
import { Badge } from '@/components/ui/Badge';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { SkeletonRows } from '@/components/ui/Skeleton';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { AgentEditorTabs } from '@/components/agents/AgentEditorTabs';
import { useAgent, useAgentVersions } from '@/lib/api/queries';

export default function AgentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const agent = useAgent(id);
  const versions = useAgentVersions(id);

  return (
    <div className="flex flex-col gap-5">
      <header>
        <div className="flex flex-wrap items-center gap-3">
          <Glyph name="agents/research" size={22} className="text-accent" />
          <h1 className="font-display type-heading-1 text-text-primary">
            {agent.data?.name ?? 'Agent'}
          </h1>
          {agent.data?.tags.map((tag) => (
            <Badge key={tag} glyph="agents/analysis">
              {tag}
            </Badge>
          ))}
        </div>
        <p className="font-mono type-diagnostic text-text-tertiary">{id}</p>
      </header>

      <DataBoundary
        sectionName="Agent"
        state={queryState(agent)}
        empty={
          <EmptyState
            glyph="states/dormant"
            title="Agent not found"
            explanation="This agent id does not exist in the current workspace scope."
          />
        }
      >
        {agent.data && versions.data ? (
          <ErrorBoundary sectionName="Agent editor">
            <AgentEditorTabs agent={agent.data} versions={versions.data.data} />
          </ErrorBoundary>
        ) : (
          // Wait for BOTH queries: mounting the editor with versions still
          // loading seeded it from defaultConfig and crashed on parse.
          <SkeletonRows />
        )}
      </DataBoundary>
    </div>
  );
}
