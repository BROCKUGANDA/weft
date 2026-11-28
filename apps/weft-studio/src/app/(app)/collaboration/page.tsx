'use client';

import { Glyph } from '@/components/glyph/Glyph';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Field';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { SyncConflict } from '@/lib/api/domain';
import { useSyncConflicts, useResolveConflict } from '@/lib/api/queries';
import { useSession } from '@/lib/auth/session-context';
import { useToast } from '@/components/ui/Toast';
import { useState } from 'react';
import { formatRelativeTime } from '@/lib/format';
import { isApiError } from '@/lib/api/client';

export default function CollaborationPage() {
  const { can } = useSession();
  const { showToast } = useToast();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [draftId, setDraftId] = useState('');
  const conflicts = useSyncConflicts(sessionId ?? undefined);
  const resolve = useResolveConflict(sessionId ?? '');

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="font-display type-heading-1 text-text-primary">Collaboration</h1>
        <p className="type-body text-text-secondary">
          A collaboration session carries presence, comments and annotations on a workflow. Conflicts
          surface here for deliberate resolution — never silent overwrites.
        </p>
      </header>

      <Card>
        <CardHeader title="Open a session" glyph="agents/synthesis" subtitle="Sessions are created per workflow review" />
        <CardBody>
          <div className="flex flex-wrap items-end gap-2">
            <Input
              label="Session id"
              value={draftId}
              onChange={(event) => setDraftId(event.target.value)}
              placeholder="collab_…"
              hint="Paste a session id a teammate shared, or open one from a workflow review."
            />
            <Button variant="secondary" glyph="workflow/merge" disabled={!draftId.trim()} onClick={() => setSessionId(draftId.trim())}>
              Track session
            </Button>
          </div>
        </CardBody>
      </Card>

      {sessionId && (
        <section aria-label="Synchronization conflicts">
          <h2 className="mb-2 flex items-center gap-2 type-heading-2 text-text-primary">
            <Glyph name="sync.conflict" size={17} />
            Synchronization conflicts
          </h2>
          <DataBoundary
            sectionName="Sync conflicts"
            state={queryState(conflicts, (list) => list.length === 0)}
            empty={
              <EmptyState
                glyph="states/synchronizing"
                title="No conflicts in this session"
                explanation="Conflicts appear when another editor saves a newer revision while you are still editing."
              />
            }
          >
            <ul className="flex flex-col gap-3">
              {(conflicts.data ?? []).map((conflict: SyncConflict) => (
                <li key={conflict.id} className="rounded-lg border border-warning/50 bg-warning/5 p-4">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2">
                    <Badge tone="warning" glyph="states/warning">
                      {conflict.kind} conflict
                    </Badge>
                    <span className="type-body-small text-text-primary">{conflict.subject}</span>
                    <span className="ml-auto type-caption text-text-tertiary">
                      detected {formatRelativeTime(conflict.detectedAt)}
                    </span>
                  </div>
                  <p className="type-body-small text-text-secondary">{conflict.description}</p>
                  <p className="mt-1 font-mono type-diagnostic text-text-tertiary">
                    server rev {conflict.serverRevision} · your base rev {conflict.clientRevision}
                  </p>
                  {conflict.resolvedAt ? (
                    <p className="mt-2 flex items-center gap-1.5 type-caption uppercase text-success">
                      <Glyph name="states/success" size={12} />
                      resolved by {conflict.resolvedBy}
                    </p>
                  ) : (
                    <div className="mt-2.5 flex gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={!can('operator')}
                        loading={resolve.isPending}
                        glyph="states/success"
                        onClick={async () => {
                          try {
                            await resolve.mutateAsync({ conflictId: conflict.id, resolution: 'server' });
                            showToast({ title: 'Conflict resolved — server version kept', tone: 'success' });
                          } catch (error) {
                            showToast({
                              title: 'Resolution failed',
                              correlationId: isApiError(error) ? error.correlationId : undefined,
                              tone: 'error',
                            });
                          }
                        }}
                      >
                        Keep server version
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </DataBoundary>
        </section>
      )}

      {!sessionId && (
        <EmptyState
          glyph="agents/synthesis"
          title="No session tracked"
          explanation="Collaboration is anchored to a session opened on a workflow. Track one above to see presence and conflicts."
        />
      )}
    </div>
  );
}
