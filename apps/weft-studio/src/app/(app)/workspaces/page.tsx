'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Glyph } from '@/components/glyph/Glyph';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Dialog, DialogBody, DialogFooter, DialogHeader } from '@/components/ui/Dialog';
import { Input, Textarea } from '@/components/ui/Field';
import { Toolbar } from '@/components/ui/Toolbar';
import { SearchInput } from '@/components/ui/Pagination';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { useSession } from '@/lib/auth/session-context';
import { useCreateWorkspace, useWorkspaces } from '@/lib/api/queries';
import { useListControls } from '@/lib/use-list-controls';
import { formatRelativeTime } from '@/lib/format';
import { useToast } from '@/components/ui/Toast';
import { isApiError } from '@/lib/api/client';

export default function WorkspacesPage() {
  const { data, isPending, isError, error } = useWorkspaces();
  const list = useListControls(data?.data, {
    searchFields: [(w) => w.name, (w) => w.description],
    initialSortKey: 'name',
    sorts: [
      { key: 'name', label: 'Name', accessor: (w) => w.name },
      { key: 'created', label: 'Created', accessor: (w) => w.createdAt },
    ],
  });
  const { can, role } = useSession();
  const { showToast } = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const create = useCreateWorkspace();

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-display type-heading-1 text-text-primary">Workspaces</h1>
          <p className="type-body text-text-secondary">
            A workspace scopes missions, agents, workflows and budgets.
          </p>
        </div>
        <Button
          variant="primary"
          glyph="workflow/trigger"
          onClick={() => setCreateOpen(true)}
          disabled={!can('operator')}
          title={can('operator') ? undefined : `Requires operator role (you are ${role ?? 'signed out'})`}
        >
          New workspace
        </Button>
      </header>

      <Toolbar
        search={<SearchInput label="workspaces" value={list.search} onChange={list.setSearch} placeholder="Search by name or purpose…" />}
        meta={`${list.total} workspace${list.total === 1 ? '' : 's'}`}
        actions={
          list.sortKey && (
            <Button size="sm" variant="ghost" onClick={() => list.toggleSort(list.sortKey)}>
              Sort: {list.sortKey} {list.sortDir === 'asc' ? '↑' : '↓'}
            </Button>
          )
        }
      />

      <DataBoundary
        sectionName="Workspaces"
        state={queryState({ isPending, isError, error, data }, (page) => page.data.length === 0)}
        empty={
          list.hasData ? (
            <EmptyState
              glyph="states/dormant"
              title="No workspaces match"
              explanation="Nothing matches the current search. Clear the search to see every workspace."
              primaryAction={<Button variant="secondary" onClick={() => list.setSearch('')}>Clear search</Button>}
            />
          ) : (
            <EmptyState
              glyph="navigation/library"
              title="No workspaces yet"
              explanation="Create the first workspace to scope missions, agents and budgets for one team or product area."
              primaryAction={
                <Button variant="primary" glyph="workflow/trigger" onClick={() => setCreateOpen(true)}>
                  Create workspace
                </Button>
              }
              alternative={
                <Link href="/settings/organization" className="type-body-small text-accent underline underline-offset-2">
                  Manage organization instead
                </Link>
              }
            />
          )
        }
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.rows.map((workspace) => (
            <Link key={workspace.id} href={`/workspaces/${workspace.id}`} className="group">
              <Card className="h-full transition-colors dur-micro ease-standard group-hover:border-border-strong">
                <CardHeader
                  title={workspace.name}
                  glyph="navigation/library"
                  subtitle={`Created ${formatRelativeTime(workspace.createdAt)}`}
                />
                <CardBody>
                  <p className="type-body-small text-text-secondary">{workspace.description || 'No description yet.'}</p>
                </CardBody>
              </Card>
            </Link>
          ))}
        </div>
      </DataBoundary>

      <CreateWorkspaceDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSubmit={async (input) => {
          try {
            await create.mutateAsync(input);
            showToast({ title: 'Workspace created', tone: 'success' });
            setCreateOpen(false);
          } catch (err) {
            showToast({
              title: 'Could not create workspace',
              description: isApiError(err) ? err.message : undefined,
              correlationId: isApiError(err) ? err.correlationId : undefined,
              tone: 'error',
            });
          }
        }}
        busy={create.isPending}
      />
    </div>
  );
}

function CreateWorkspaceDialog({
  open,
  onClose,
  onSubmit,
  busy,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (input: { name: string; description: string }) => Promise<void>;
  busy: boolean;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | undefined>();

  return (
    <Dialog open={open} onClose={onClose} labelledBy="create-ws-title">
      <DialogHeader title="Create workspace" titleId="create-ws-title" onClose={onClose} />
      <DialogBody>
        <div className="flex flex-col gap-4">
          <Input
            label="Name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(e.target.value.trim().length < 2 ? 'Name needs at least 2 characters' : undefined);
            }}
            error={error}
            required
          />
          <Textarea label="Purpose" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          glyph="workflow/trigger"
          loading={busy}
          disabled={name.trim().length < 2}
          onClick={() => void onSubmit({ name: name.trim(), description })}
        >
          Create workspace
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
