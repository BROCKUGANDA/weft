'use client';

import Link from 'next/link';
import { Glyph } from '@/components/glyph/Glyph';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Toolbar } from '@/components/ui/Toolbar';
import { SearchInput } from '@/components/ui/Pagination';
import { Pagination } from '@/components/ui/Pagination';
import { Table, TableEmpty } from '@/components/ui/Table';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { useMissions } from '@/lib/api/queries';
import { useListControls } from '@/lib/use-list-controls';
import { formatRelativeTime, formatUsd, titleCase } from '@/lib/format';

export default function MissionsPage() {
  const { data, isPending, isError, error } = useMissions();
  const list = useListControls(data?.data, {
    searchFields: [(m) => m.objective, (m) => m.workspaceId],
    initialSortKey: 'created',
    initialSortDir: 'desc',
    sorts: [
      { key: 'created', label: 'Created', accessor: (m) => m.createdAt },
      { key: 'objective', label: 'Objective', accessor: (m) => m.objective },
      { key: 'budget', label: 'Budget', accessor: (m) => m.budget.amountUsd },
      { key: 'risk', label: 'Risk', accessor: (m) => m.riskProfile },
    ],
    filters: [
      {
        key: 'risk',
        label: 'Risk profile',
        options: [
          { value: 'all', label: 'All risk levels' },
          { value: 'low', label: 'Low' },
          { value: 'medium', label: 'Medium' },
          { value: 'high', label: 'High' },
        ],
        predicate: (m, value) => m.riskProfile === value,
      },
      {
        key: 'mode',
        label: 'Execution mode',
        options: [
          { value: 'all', label: 'All modes' },
          { value: 'simulation', label: 'Simulation' },
          { value: 'prepared', label: 'Prepared' },
          { value: 'authorized', label: 'Authorized' },
        ],
        predicate: (m, value) => m.executionMode === value,
      },
    ],
  });

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display type-heading-1 text-text-primary">Mission Desk</h1>
          <p className="type-body text-text-secondary">
            Compose objectives and follow the seven-stage planning sequence — stage order, never invented percentages.
          </p>
        </div>
        <Link
          href="/missions/new"
          className="inline-flex h-9 items-center gap-2 rounded-md bg-accent px-4 type-body font-medium text-background transition-all dur-micro ease-standard hover:brightness-110"
        >
          <Glyph name="navigation/loom" size={15} />
          Compose a mission
        </Link>
      </header>

      <Toolbar
        search={<SearchInput label="missions" value={list.search} onChange={list.setSearch} placeholder="Search objectives…" />}
        filters={
          <>
            {list.filters.map((filter) => (
              <label key={filter.key} className="flex flex-col gap-1.5">
                <span className="type-caption uppercase text-text-secondary">{filter.label}</span>
                <select
                  aria-label={filter.label}
                  value={list.filterValues[filter.key] ?? 'all'}
                  onChange={(e) => list.setFilter(filter.key, e.target.value)}
                  className="h-9 rounded-md border border-border bg-surface-raised px-2.5 type-body-small text-text-primary"
                >
                  {filter.options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </>
        }
        meta={`${list.total} mission${list.total === 1 ? '' : 's'}`}
      />

      <DataBoundary
        sectionName="Missions"
        state={queryState({ isPending, isError, error, data }, (page) => page.data.length === 0)}
        empty={
          list.hasData ? (
            <EmptyState
              glyph="states/dormant"
              title="No missions match"
              explanation="No mission matches the current search and filters."
              primaryAction={<Button variant="secondary" onClick={() => { list.setSearch(''); list.clearFilters(); }}>Clear filters</Button>}
            />
          ) : (
            <EmptyState
              glyph="navigation/loom"
              title="No missions composed yet"
              explanation="A mission pins the objective, outputs, constraints, budget and risk profile before any planning begins."
              primaryAction={
                <Link href="/missions/new" className="inline-flex h-9 items-center gap-2 rounded-md bg-accent px-4 type-body-small font-medium text-background hover:brightness-110">
                  <Glyph name="navigation/loom" size={14} /> Compose a mission
                </Link>
              }
              alternative={
                <Link href="/missions" className="type-body-small text-accent underline underline-offset-2">
                  Browse mission templates
                </Link>
              }
            />
          )
        }
      >
        <Table
          ariaLabel="Missions"
          rowKey={(m) => m.missionId}
          rows={list.rows}
          rowHref={(m) => `/missions/${m.missionId}`}
          columns={[
            {
              key: 'objective',
              header: 'Objective',
              cell: (m) => (
                <Link href={`/missions/${m.missionId}`} className="line-clamp-2 text-accent underline-offset-2 hover:underline">
                  {m.objective}
                </Link>
              ),
            },
            {
              key: 'risk',
              header: 'Risk',
              cell: (m) => <Badge tone={m.riskProfile === 'high' ? 'critical' : m.riskProfile === 'low' ? 'success' : 'warning'} glyph="governance/safety_boundary">{titleCase(m.riskProfile)}</Badge>,
            },
            { key: 'mode', header: 'Mode', cell: (m) => <Badge glyph="workflow/trigger">{titleCase(m.executionMode)}</Badge> },
            { key: 'budget', header: 'Budget', numeric: true, cell: (m) => formatUsd(m.budget.amountUsd) },
            { key: 'created', header: 'Created', cell: (m) => formatRelativeTime(m.createdAt) },
            {
              key: 'open',
              header: '',
              cell: (m) => <Glyph name="navigation/theatre" size={14} className="text-text-tertiary" />,
            },
          ]}
          emptyRow={<TableEmpty colSpan={6} message="No missions match." />}
        />
        <div className="mt-3">
          <Pagination
            label="missions"
            page={list.page}
            pageCount={list.pageCount}
            setPage={list.setPage}
            total={list.total}
            pageSize={list.pageSize}
          />
        </div>
      </DataBoundary>
    </div>
  );
}
