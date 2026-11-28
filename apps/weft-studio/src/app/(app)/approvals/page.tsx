'use client';

import { useState } from 'react';
import { approvalDecisionSchema } from '@weft/validation-schemas';
import { Glyph } from '@/components/glyph/Glyph';
import { Button } from '@/components/ui/Button';
import { Toolbar } from '@/components/ui/Toolbar';
import { SearchInput } from '@/components/ui/Pagination';
import { Pagination } from '@/components/ui/Pagination';
import { Table, TableEmpty } from '@/components/ui/Table';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { Badge } from '@/components/ui/Badge';
import { Dialog, DialogBody, DialogFooter, DialogHeader } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Field';
import { StatusPill } from '@/components/ui/StatusPill';
import { useApprovals, useDecideApproval } from '@/lib/api/queries';
import { useSession } from '@/lib/auth/session-context';
import { useToast } from '@/components/ui/Toast';
import { useListControls } from '@/lib/use-list-controls';
import { isApiError } from '@/lib/api/client';
import { formatRelativeTime } from '@/lib/format';
import type { ApprovalRequest } from '@weft/shared-types';

export default function ApprovalsPage() {
  const { data, isPending, isError, error } = useApprovals();
  const { can, role } = useSession();
  const { showToast } = useToast();
  const decide = useDecideApproval();
  const [deciding, setDeciding] = useState<ApprovalRequest | null>(null);

  const list = useListControls(data?.data, {
    searchFields: [(a) => a.operation.toolId, (a) => a.operation.summary, (a) => a.runId],
    initialSortKey: 'requested',
    initialSortDir: 'desc',
    sorts: [
      { key: 'requested', label: 'Requested', accessor: (a) => a.requestedAt },
      { key: 'expires', label: 'Expires', accessor: (a) => a.expiresAt },
      { key: 'tool', label: 'Tool', accessor: (a) => a.operation.toolId },
    ],
    filters: [
      {
        key: 'state',
        label: 'State',
        options: [
          { value: 'all', label: 'All states' },
          ...['pending', 'approved', 'rejected', 'expired', 'cancelled'].map((s) => ({ value: s, label: s })),
        ],
        predicate: (a, value) => a.state === value,
      },
    ],
  });

  const submitDecision = async (decision: 'approved' | 'rejected', note: string) => {
    if (!deciding) return;
    const parsed = approvalDecisionSchema.safeParse({
      decision,
      note: note || undefined,
      operationFingerprint: deciding.operation.fingerprint,
    });
    if (!parsed.success) {
      showToast({ title: 'Decision is invalid', description: parsed.error.issues[0]?.message, tone: 'warning' });
      return;
    }
    try {
      await decide.mutateAsync({ approvalId: deciding.id, body: parsed.data });
      showToast({ title: `Request ${decision}`, tone: decision === 'approved' ? 'success' : 'info' });
      setDeciding(null);
    } catch (err) {
      showToast({
        title: 'Decision failed',
        correlationId: isApiError(err) ? err.correlationId : undefined,
        tone: 'error',
      });
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="font-display type-heading-1 text-text-primary">Approval inbox</h1>
        <p className="type-body text-text-secondary">
          Human decisions bind to the exact operation fingerprint — changing the arguments invalidates
          the approval.
        </p>
      </header>

      <Toolbar
        search={<SearchInput label="approvals" value={list.search} onChange={list.setSearch} placeholder="Search tool, summary…" />}
        filters={
          <label className="flex flex-col gap-1.5">
            <span className="type-caption uppercase text-text-secondary">State</span>
            <select
              aria-label="State"
              value={list.filterValues.state ?? 'all'}
              onChange={(e) => list.setFilter('state', e.target.value)}
              className="h-9 rounded-md border border-border bg-surface-raised px-2.5 type-body-small text-text-primary"
            >
              {['all', 'pending', 'approved', 'rejected', 'expired', 'cancelled'].map((value) => (
                <option key={value} value={value}>
                  {value === 'all' ? 'All states' : value}
                </option>
              ))}
            </select>
          </label>
        }
        meta={`${list.total} request${list.total === 1 ? '' : 's'}`}
      />

      <DataBoundary
        sectionName="Approvals"
        state={queryState({ isPending, isError, error, data }, (page) => page.data.length === 0)}
        empty={
          list.hasData ? (
            <EmptyState
              glyph="states/dormant"
              title="No approvals match"
              explanation="Nothing matches the current filters."
              primaryAction={<Button variant="secondary" onClick={() => { list.setSearch(''); list.clearFilters(); }}>Clear filters</Button>}
            />
          ) : (
            <EmptyState
              glyph="governance/approval"
              title="The approval inbox is clear"
              explanation="When a run reaches an approval gate, the fingerprinted operation appears here for a reviewer decision."
            />
          )
        }
      >
        <Table
          ariaLabel="Approval requests"
          rowKey={(a) => a.id}
          rows={list.rows}
          columns={[
            {
              key: 'operation',
              header: 'Operation',
              cell: (a) => (
                <div className="min-w-0">
                  <p className="type-body-small text-text-primary">{a.operation.summary}</p>
                  <p className="font-mono type-diagnostic text-text-tertiary">
                    {a.operation.toolId} · run {a.runId.slice(-6)}
                  </p>
                </div>
              ),
            },
            { key: 'state', header: 'State', cell: (a) => <StatusPill kind="generic" state={a.state} /> },
            {
              key: 'approvals',
              header: 'Progress',
              cell: (a) => (
                <Badge glyph="governance/approval">
                  {a.approvals.filter((d) => d.decision === 'approved').length}/{a.requiredApprovals}
                </Badge>
              ),
            },
            { key: 'expires', header: 'Expires', cell: (a) => formatRelativeTime(a.expiresAt) },
            {
              key: 'actions',
              header: 'Decision',
              cell: (a) =>
                a.state === 'pending' ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    glyph="governance/approval"
                    disabled={!can('reviewer')}
                    title={can('reviewer') ? undefined : `Decisions require reviewer role (you are ${role ?? 'signed out'})`}
                    onClick={() => setDeciding(a)}
                  >
                    Review
                  </Button>
                ) : (
                  <span className="type-caption text-text-tertiary">—</span>
                ),
            },
          ]}
          emptyRow={<TableEmpty colSpan={5} message="No approvals match." />}
        />
        <div className="mt-3">
          <Pagination label="approvals" page={list.page} pageCount={list.pageCount} setPage={list.setPage} total={list.total} pageSize={list.pageSize} />
        </div>
      </DataBoundary>

      <Dialog open={deciding !== null} onClose={() => setDeciding(null)} labelledBy="approval-title">
        <DialogHeader title="Review operation" titleId="approval-title" onClose={() => setDeciding(null)} />
        <DialogBody>
          {deciding && (
            <DecisionForm
              request={deciding}
              busy={decide.isPending}
              onSubmit={submitDecision}
            />
          )}
        </DialogBody>
      </Dialog>
    </div>
  );
}

function DecisionForm({
  request,
  busy,
  onSubmit,
}: {
  request: ApprovalRequest;
  busy: boolean;
  onSubmit: (decision: 'approved' | 'rejected', note: string) => Promise<void>;
}) {
  const [note, setNote] = useState('');
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-md border border-border bg-surface-raised px-3 py-2.5">
        <p className="type-micro-label uppercase text-text-tertiary">What will run</p>
        <p className="type-body-small text-text-primary">{request.operation.summary}</p>
        <p className="mt-1.5 font-mono type-diagnostic text-text-secondary">
          tool: {request.operation.toolId}
        </p>
        <pre className="mt-2 max-h-40 overflow-auto rounded-md bg-surface p-2.5 font-mono type-diagnostic text-text-secondary">
          {JSON.stringify(request.operation.arguments, null, 2)}
        </pre>
      </div>
      <div className="rounded-md border border-accent/40 bg-accent/5 px-3 py-2.5">
        <p className="flex items-center gap-1.5 type-micro-label uppercase text-text-tertiary">
          <Glyph name="governance/lock" size={11} />
          Operation fingerprint — your decision binds to this exact content
        </p>
        <p className="font-mono type-body-small text-text-primary">{request.operation.fingerprint}</p>
      </div>
      <Input label="Decision note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      <DialogFooter>
        <Button variant="ghost" onClick={() => void onSubmit('rejected', note)} loading={busy} glyph="states/cancelled">
          Reject
        </Button>
        <Button variant="primary" onClick={() => void onSubmit('approved', note)} loading={busy} glyph="governance/approval">
          Approve
        </Button>
      </DialogFooter>
    </div>
  );
}
