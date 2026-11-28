'use client';

import Link from 'next/link';
import { Glyph } from '@/components/glyph/Glyph';
import { Button } from '@/components/ui/Button';
import { Toolbar } from '@/components/ui/Toolbar';
import { SearchInput } from '@/components/ui/Pagination';
import { Pagination } from '@/components/ui/Pagination';
import { Table, TableEmpty } from '@/components/ui/Table';
import { StatusPill } from '@/components/ui/StatusPill';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { CostMeter } from '@/components/ui/CostMeter';
import { useRuns } from '@/lib/api/queries';
import { useListControls } from '@/lib/use-list-controls';
import { useSession } from '@/lib/auth/session-context';
import { useToast } from '@/components/ui/Toast';
import { isApiError } from '@/lib/api/client';
import { formatDurationMs, formatRelativeTime } from '@/lib/format';
import { useState } from 'react';

export default function RunsPage() {
  const { data, isPending, isError, error } = useRuns();
  const { can, role } = useSession();
  const { showToast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);

  const list = useListControls(data?.data, {
    searchFields: [(r) => r.id, (r) => r.mode, (r) => r.createdBy],
    initialSortKey: 'started',
    initialSortDir: 'desc',
    sorts: [
      { key: 'started', label: 'Started', accessor: (r) => r.startedAt ?? '' },
      { key: 'state', label: 'State', accessor: (r) => r.state },
      { key: 'cost', label: 'Cost', accessor: (r) => r.cost.totalCostUsd },
    ],
    filters: [
      {
        key: 'state',
        label: 'State',
        options: [
          { value: 'all', label: 'All states' },
          ...['running', 'queued', 'waiting_for_approval', 'paused', 'retrying', 'completed', 'failed', 'cancelled'].map(
            (s) => ({ value: s, label: s.replace(/_/g, ' ') }),
          ),
        ],
        predicate: (r, value) => r.state === value,
      },
      {
        key: 'mode',
        label: 'Mode',
        options: [
          { value: 'all', label: 'All modes' },
          { value: 'simulation', label: 'Simulation' },
          { value: 'prepared', label: 'Prepared' },
          { value: 'authorized', label: 'Authorized' },
        ],
        predicate: (r, value) => r.mode === value,
      },
    ],
  });

  const control = async (runId: string, action: 'pause' | 'resume' | 'cancel') => {
    setBusyId(runId);
    try {
      const { apiData } = await import('@/lib/api/client');
      const { routes } = await import('@/lib/api/routes');
      await apiData(routes.runs.control(runId), {
        action,
        reason: action === 'cancel' ? 'Cancelled from the run list' : undefined,
      });
      showToast({ title: `Run ${action}d`, tone: 'success' });
    } catch (err) {
      showToast({
        title: `Could not ${action} run`,
        description: err instanceof Error ? err.message : undefined,
        correlationId: isApiError(err) ? err.correlationId : undefined,
        tone: 'error',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="font-display type-heading-1 text-text-primary">Runs</h1>
        <p className="type-body text-text-secondary">
          Live and historical workflow runs. Control actions require operator role and are audited.
        </p>
      </header>

      <Toolbar
        search={<SearchInput label="runs" value={list.search} onChange={list.setSearch} placeholder="Search run id, mode…" />}
        filters={
          <>
            <label className="flex flex-col gap-1.5">
              <span className="type-caption uppercase text-text-secondary">State</span>
              <select
                aria-label="State"
                value={list.filterValues.state ?? 'all'}
                onChange={(e) => list.setFilter('state', e.target.value)}
                className="h-9 rounded-md border border-border bg-surface-raised px-2.5 type-body-small text-text-primary"
              >
                {['all', 'running', 'queued', 'waiting_for_approval', 'paused', 'retrying', 'completed', 'failed', 'cancelled'].map((value) => (
                  <option key={value} value={value}>
                    {value === 'all' ? 'All states' : value.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="type-caption uppercase text-text-secondary">Mode</span>
              <select
                aria-label="Mode"
                value={list.filterValues.mode ?? 'all'}
                onChange={(e) => list.setFilter('mode', e.target.value)}
                className="h-9 rounded-md border border-border bg-surface-raised px-2.5 type-body-small text-text-primary"
              >
                {['all', 'simulation', 'prepared', 'authorized'].map((value) => (
                  <option key={value} value={value}>
                    {value === 'all' ? 'All modes' : value}
                  </option>
                ))}
              </select>
            </label>
          </>
        }
        meta={`${list.total} run${list.total === 1 ? '' : 's'}`}
      />

      <DataBoundary
        sectionName="Runs"
        state={queryState({ isPending, isError, error, data }, (page) => page.data.length === 0)}
        empty={
          list.hasData ? (
            <EmptyState
              glyph="states/dormant"
              title="No runs match"
              explanation="Nothing matches the current search and filters."
              primaryAction={<Button variant="secondary" onClick={() => { list.setSearch(''); list.clearFilters(); }}>Clear filters</Button>}
            />
          ) : (
            <EmptyState
              glyph="navigation/theatre"
              title="No runs yet"
              explanation="Runs execute workflows. Start one from a mission, or run a published workflow version directly."
              primaryAction={
                <Link href="/missions" className="inline-flex h-9 items-center gap-2 rounded-md bg-accent px-4 type-body-small font-medium text-background hover:brightness-110">
                  <Glyph name="navigation/loom" size={14} /> Compose a mission
                </Link>
              }
            />
          )
        }
      >
        <Table
          ariaLabel="Runs"
          rowKey={(r) => r.id}
          rows={list.rows}
          columns={[
            {
              key: 'id',
              header: 'Run',
              cell: (r) => (
                <Link href={`/runs/${r.id}`} className="inline-flex items-center gap-2 font-mono type-diagnostic text-accent underline-offset-2 hover:underline">
                  <Glyph name="navigation/theatre" size={13} />
                  {r.id}
                </Link>
              ),
            },
            { key: 'state', header: 'State', cell: (r) => <StatusPill kind="run" state={r.state} /> },
            { key: 'mode', header: 'Mode', cell: (r) => <Badge2 mode={r.mode} /> },
            { key: 'cost', header: 'Cost', numeric: true, cell: (r) => <CostMeter costUsd={r.cost.totalCostUsd} compact label="" /> },
            { key: 'duration', header: 'Duration', numeric: true, cell: (r) => formatDurationMs(r.durationMs) },
            { key: 'started', header: 'Started', cell: (r) => formatRelativeTime(r.startedAt) },
            {
              key: 'actions',
              header: 'Control',
              cell: (r) =>
                can('operator') && ['running', 'paused', 'waiting_for_approval'].includes(r.state) ? (
                  <span className="flex justify-end gap-1.5">
                    {r.state === 'paused' ? (
                      <Button size="sm" variant="secondary" loading={busyId === r.id} onClick={() => void control(r.id, 'resume')}>
                        Resume
                      </Button>
                    ) : (
                      <Button size="sm" variant="secondary" loading={busyId === r.id} onClick={() => void control(r.id, 'pause')}>
                        Pause
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" disabled={busyId === r.id} onClick={() => void control(r.id, 'cancel')}>
                      Cancel
                    </Button>
                  </span>
                ) : (
                  <span className="type-caption text-text-tertiary">
                    {can('operator') ? '—' : `${role ?? 'viewer'} role`}
                  </span>
                ),
            },
          ]}
          emptyRow={<TableEmpty colSpan={7} message="No runs match." />}
        />
        <div className="mt-3">
          <Pagination label="runs" page={list.page} pageCount={list.pageCount} setPage={list.setPage} total={list.total} pageSize={list.pageSize} />
        </div>
      </DataBoundary>
    </div>
  );
}

function Badge2({ mode }: { mode: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-pill border border-border bg-surface-raised px-2 py-0.5 type-caption uppercase text-text-secondary">
      <Glyph name="workflow/trigger" size={11} />
      {mode}
    </span>
  );
}
