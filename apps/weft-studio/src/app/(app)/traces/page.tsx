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
import { useTraces } from '@/lib/api/queries';
import { useListControls } from '@/lib/use-list-controls';
import { formatDurationMs, formatRelativeTime, formatUsd } from '@/lib/format';

export default function TracesPage() {
  const { data, isPending, isError, error } = useTraces();
  const list = useListControls(data?.data, {
    searchFields: [(t) => t.id, (t) => t.runId, (t) => t.status],
    initialSortKey: 'started',
    initialSortDir: 'desc',
    sorts: [
      { key: 'started', label: 'Started', accessor: (t) => t.startedAt },
      { key: 'status', label: 'Status', accessor: (t) => t.status },
      { key: 'cost', label: 'Cost', accessor: (t) => t.cost.totalCostUsd },
    ],
    filters: [
      {
        key: 'status',
        label: 'Outcome',
        options: [
          { value: 'all', label: 'All outcomes' },
          { value: 'completed', label: 'Completed' },
          { value: 'failed', label: 'Failed' },
          { value: 'running', label: 'Running' },
        ],
        predicate: (t, value) => t.status === value,
      },
    ],
  });

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="font-display type-heading-1 text-text-primary">Trace Explorer</h1>
        <p className="type-body text-text-secondary">
          Every run leaves a trace: sequenced events over swim lanes, with redacted payloads.
        </p>
      </header>

      <Toolbar
        search={<SearchInput label="traces" value={list.search} onChange={list.setSearch} placeholder="Search trace or run id…" />}
        filters={
          <label className="flex flex-col gap-1.5">
            <span className="type-caption uppercase text-text-secondary">Outcome</span>
            <select
              aria-label="Outcome"
              value={list.filterValues.status ?? 'all'}
              onChange={(e) => list.setFilter('status', e.target.value)}
              className="h-9 rounded-md border border-border bg-surface-raised px-2.5 type-body-small text-text-primary"
            >
              {['all', 'completed', 'failed', 'running'].map((value) => (
                <option key={value} value={value}>
                  {value === 'all' ? 'All outcomes' : value}
                </option>
              ))}
            </select>
          </label>
        }
        meta={`${list.total} trace${list.total === 1 ? '' : 's'}`}
      />

      <DataBoundary
        sectionName="Traces"
        state={queryState({ isPending, isError, error, data }, (page) => page.data.length === 0)}
        empty={
          list.hasData ? (
            <EmptyState
              glyph="states/dormant"
              title="No traces match"
              explanation="No trace matches the current filters."
              primaryAction={<Button variant="secondary" onClick={() => { list.setSearch(''); list.clearFilters(); }}>Clear filters</Button>}
            />
          ) : (
            <EmptyState
              glyph="workflow/transform"
              title="No traces recorded"
              explanation="Traces appear once runs execute. Each trace keeps the sequenced event history and cost summary of its run."
              alternative={
                <Link href="/runs" className="type-body-small text-accent underline underline-offset-2">
                  Check the run list
                </Link>
              }
            />
          )
        }
      >
        <Table
          ariaLabel="Traces"
          rowKey={(t) => t.id}
          rows={list.rows}
          columns={[
            {
              key: 'id',
              header: 'Trace',
              cell: (t) => (
                <Link href={`/traces/${t.id}`} className="inline-flex items-center gap-2 font-mono type-diagnostic text-accent underline-offset-2 hover:underline">
                  <Glyph name="workflow/transform" size={13} />
                  {t.id}
                </Link>
              ),
            },
            { key: 'run', header: 'Run', cell: (t) => <span className="font-mono type-diagnostic">{t.runId}</span> },
            { key: 'status', header: 'Outcome', cell: (t) => <StatusPill kind="run" state={t.status} /> },
            { key: 'events', header: 'Events', numeric: true, cell: (t) => t.events.length },
            { key: 'duration', header: 'Duration', numeric: true, cell: (t) => formatDurationMs(t.endedAt ? new Date(t.endedAt).getTime() - new Date(t.startedAt).getTime() : undefined) },
            { key: 'cost', header: 'Cost', numeric: true, cell: (t) => formatUsd(t.cost.totalCostUsd) },
            { key: 'started', header: 'Started', cell: (t) => formatRelativeTime(t.startedAt) },
          ]}
          emptyRow={<TableEmpty colSpan={7} message="No traces match." />}
        />
        <div className="mt-3">
          <Pagination label="traces" page={list.page} pageCount={list.pageCount} setPage={list.setPage} total={list.total} pageSize={list.pageSize} />
        </div>
      </DataBoundary>
    </div>
  );
}
