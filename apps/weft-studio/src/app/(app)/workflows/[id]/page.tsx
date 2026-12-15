'use client';

import { use, useEffect, useState } from 'react';
import { Glyph } from '@/components/glyph/Glyph';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { WorkflowCanvas } from '@/components/graph/WorkflowCanvas';
import { useUnsavedGuard } from '@/lib/sync/unsaved-changes';
import { detectConflict, CONFLICT_MESSAGES } from '@/lib/sync/revision';
import {
  useWorkflow,
  useWorkflowVersions,
  useWorkflowVersion,
  useSaveWorkflowVersion,
} from '@/lib/api/queries';
import { useToast } from '@/components/ui/Toast';
import { useSession } from '@/lib/auth/session-context';
import { isApiError } from '@/lib/api/client';
import type { WorkflowGraph } from '@weft/shared-types';

export default function WorkflowDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const definition = useWorkflow(id);
  const versions = useWorkflowVersions(id);
  const latestVersion = versions.data?.data?.[0];
  const version = useWorkflowVersion(latestVersion?.id);
  const { showToast } = useToast();
  const { setDirty, dirty } = useUnsavedGuard();
  const { can, role } = useSession();
  const saveVersion = useSaveWorkflowVersion(id);

  const [graph, setGraph] = useState<WorkflowGraph | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | undefined>(undefined);
  const [baseRevision, setBaseRevision] = useState<number | undefined>(undefined);

  // Load the server graph once per version; conflict detection watches revisions.
  useEffect(() => {
    if (version.data?.graph) {
      setGraph(version.data.graph);
      setBaseRevision(version.data.version);
    }
  }, [version.data]);

  const conflictState = detectConflict({
    baseRevision,
    serverRevision: versions.data?.data?.[0]?.version,
    dirty: dirty === 'dirty',
  });

  const save = async () => {
    if (!graph) return;
    try {
      await saveVersion.mutateAsync({
        workspaceId: definition.data?.workspaceId,
        name: definition.data?.name,
        graph,
        notes: 'Saved from the workflow editor.',
      });
      setDirty('clean');
      showToast({ title: 'New draft version saved', tone: 'success' });
    } catch (error) {
      showToast({
        title: 'Save failed',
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
            <Glyph name="workflow/sequence" size={22} className="text-accent" />
            <h1 className="font-display type-heading-1 text-text-primary">
              {definition.data?.name ?? 'Workflow'}
            </h1>
            {definition.data && <Badge glyph="governance/audit">v{definition.data.version}</Badge>}
          </div>
          <p className="type-body-small text-text-secondary">{definition.data?.description}</p>
        </div>
        <div className="flex items-center gap-2">
          {conflictState === 'conflict' && (
            <Badge tone="critical" glyph="states/warning">
              {CONFLICT_MESSAGES.conflict}
            </Badge>
          )}
          <Button
            variant="primary"
            glyph="states/success"
            loading={saveVersion.isPending}
            disabled={!graph || !can('operator')}
            title={can('operator') ? undefined : `Saving requires operator (you are ${role ?? 'signed out'})`}
            onClick={() => void save()}
          >
            Save as new version
          </Button>
        </div>
      </header>

      <DataBoundary
        sectionName="Workflow"
        state={queryState(version)}
        empty={
          <EmptyState
            glyph="workflow/sequence"
            title="No versions yet"
            explanation="This workflow has no saved version. Generate a proposal from a mission or draw the first graph here."
          />
        }
      >
        {graph ? (
          <ErrorBoundary sectionName="Workflow editor">
            <WorkflowCanvas
              graph={graph}
              onChange={(next) => {
                setGraph(next);
                setDirty('dirty');
              }}
              selectedNodeId={selectedNodeId}
              onSelectNode={setSelectedNodeId}
            />
          </ErrorBoundary>
        ) : null}
      </DataBoundary>
    </div>
  );
}
