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
import { useWorkflows } from '@/lib/api/queries';
import { useListControls } from '@/lib/use-list-controls';
import { formatRelativeTime } from '@/lib/format';

export default function WorkflowsPage() {
  const { data, isPending, isError, error } = useWorkflows();
  const list = useListControls(data?.data, {
    searchFields: [(w) => w.name, (w) => w.description],
    initialSortKey: 'updated',
    initialSortDir: 'desc',
    sorts: [
      { key: 'name', label: 'Name', accessor: (w) => w.name },
      { key: 'updated', label: 'Updated', accessor: (w) => w.updatedAt },
      { key: 'version', label: 'Version', accessor: (w) => w.version },
    ],
    filters: [
      {
        key: 'status',
        label: 'Status',
        options: [
          { value: 'all', label: 'All statuses' },
          { value: 'published', label: 'Published' },
          { value: 'draft', label: 'Draft' },
          { value: 'deprecated', label: 'Deprecated' },
        ],
        predicate: (w, value) => w.status === value,
      },
    ],
  });

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display type-heading-1 text-text-primary">Workflows</h1>
          <p className="type-body text-text-secondary">
            Typed graphs. Incompatible connections are refused with a reason — validation happens as you edit.
          </p>
        </div>
        <Button variant="primary" glyph="workflow/sequence" disabled>
          New workflow
        </Button>
      </header>

      <Toolbar
        search={<SearchInput label="workflows" value={list.search} onChange={list.setSearch} placeholder="Search workflows…" />}
        filters={
          <label className="flex flex-col gap-1.5">
            <span className="type-caption uppercase text-text-secondary">Status</span>
            <select
              aria-label="Status"
              value={list.filterValues.status ?? 'all'}
              onChange={(e) => list.setFilter('status', e.target.value)}
              className="h-9 rounded-md border border-border bg-surface-raised px-2.5 type-body-small text-text-primary"
            >
              {['all', 'published', 'draft', 'deprecated'].map((value) => (
                <option key={value} value={value}>
                  {value === 'all' ? 'All statuses' : value}
                </option>
              ))}
            </select>
          </label>
        }
        meta={`${list.total} workflow${list.total === 1 ? '' : 's'}`}
      />

      <DataBoundary
        sectionName="Workflows"
        state={queryState({ isPending, isError, error, data }, (page) => page.data.length === 0)}
        empty={
          list.hasData ? (
            <EmptyState
              glyph="states/dormant"
              title="No workflows match"
              explanation="Nothing matches the current search and status filter."
              primaryAction={<Button variant="secondary" onClick={() => { list.setSearch(''); list.clearFilters(); }}>Clear filters</Button>}
            />
          ) : (
            <EmptyState
              glyph="workflow/sequence"
              title="No workflows yet"
              explanation="A workflow is a typed graph of agents, tools and gates. Missions can generate a proposal; you can also draw one from scratch."
              primaryAction={
                <Link href="/missions" className="inline-flex h-9 items-center gap-2 rounded-md bg-accent px-4 type-body-small font-medium text-background hover:brightness-110">
                  <Glyph name="navigation/loom" size={14} /> Generate from a mission
                </Link>
              }
            />
          )
        }
      >
        <Table
          ariaLabel="Workflows"
          rowKey={(w) => w.id}
          rows={list.rows}
          columns={[
            {
              key: 'name',
              header: 'Workflow',
              cell: (w) => (
                <Link href={`/workflows/${w.id}`} className="inline-flex items-center gap-2 text-accent underline-offset-2 hover:underline">
                  <Glyph name="workflow/sequence" size={14} />
                  {w.name}
                </Link>
              ),
            },
            { key: 'description', header: 'Purpose', cell: (w) => <span className="line-clamp-2 type-body-small text-text-secondary">{w.description}</span> },
            { key: 'status', header: 'Status', cell: (w) => <StatusPill kind="lifecycle" state={w.status === 'published' ? 'published' : w.status === 'draft' ? 'draft' : 'archived'} /> },
            { key: 'version', header: 'Version', numeric: true, cell: (w) => <span className="font-mono type-body-small">v{w.version}</span> },
            { key: 'updated', header: 'Updated', cell: (w) => formatRelativeTime(w.updatedAt) },
          ]}
          emptyRow={<TableEmpty colSpan={5} message="No workflows match." />}
        />
        <div className="mt-3">
          <Pagination label="workflows" page={list.page} pageCount={list.pageCount} setPage={list.setPage} total={list.total} pageSize={list.pageSize} />
        </div>
      </DataBoundary>
    </div>
  );
}
