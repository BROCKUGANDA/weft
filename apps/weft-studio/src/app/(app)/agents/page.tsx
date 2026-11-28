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
import { Badge } from '@/components/ui/Badge';
import { useAgents } from '@/lib/api/queries';
import { useListControls } from '@/lib/use-list-controls';
import { formatRelativeTime, formatId } from '@/lib/format';

export default function AgentsPage() {
  const { data, isPending, isError, error } = useAgents();
  const list = useListControls(data?.data, {
    searchFields: [(a) => a.name, (a) => a.role, (a) => a.tags.join(' ')],
    initialSortKey: 'name',
    sorts: [
      { key: 'name', label: 'Name', accessor: (a) => a.name },
      { key: 'role', label: 'Role', accessor: (a) => a.role },
      { key: 'updated', label: 'Updated', accessor: (a) => a.updatedAt },
    ],
    filters: [
      {
        key: 'lifecycle',
        label: 'Lifecycle',
        options: [
          { value: 'all', label: 'All lifecycle states' },
          ...['draft', 'configured', 'validated', 'approved', 'published', 'suspended', 'archived'].map(
            (s) => ({ value: s, label: s }),
          ),
        ],
        predicate: (a, value) => a.lifecycleState === value,
      },
      {
        key: 'role',
        label: 'Role',
        options: [
          { value: 'all', label: 'All roles' },
          ...['research', 'analysis', 'verification', 'extraction', 'planning', 'monitoring', 'security_investigation', 'reporting'].map(
            (r) => ({ value: r, label: r.replace(/_/g, ' ') }),
          ),
        ],
        predicate: (a, value) => a.role === value,
      },
    ],
  });

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display type-heading-1 text-text-primary">Agent Registry</h1>
          <p className="type-body text-text-secondary">
            Versioned agent identities with explicit model, tool and governance configuration.
          </p>
        </div>
        <Button variant="primary" glyph="agents/research" disabled>
          Register agent
        </Button>
      </header>

      <Toolbar
        search={<SearchInput label="agents" value={list.search} onChange={list.setSearch} placeholder="Search name, role, tags…" />}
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
        meta={`${list.total} agent${list.total === 1 ? '' : 's'} · registration opens from templates in the Marketplace`}
      />

      <DataBoundary
        sectionName="Agents"
        state={queryState({ isPending, isError, error, data }, (page) => page.data.length === 0)}
        empty={
          list.hasData ? (
            <EmptyState
              glyph="states/dormant"
              title="No agents match"
              explanation="No agent matches the current search and filters."
              primaryAction={<Button variant="secondary" onClick={() => { list.setSearch(''); list.clearFilters(); }}>Clear filters</Button>}
            />
          ) : (
            <EmptyState
              glyph="agents/research"
              title="No agents registered"
              explanation="Agents are the workers of the platform: each is a versioned identity with its own model settings, tool allow-list and governance limits."
              primaryAction={
                <Link href="/marketplace" className="inline-flex h-9 items-center gap-2 rounded-md bg-accent px-4 type-body-small font-medium text-background hover:brightness-110">
                  <Glyph name="systems/tool" size={14} /> Start from a template
                </Link>
              }
              alternative={
                <Link href="/docs" className="type-body-small text-accent underline underline-offset-2">
                  Read the agent guide
                </Link>
              }
            />
          )
        }
      >
        <Table
          ariaLabel="Agents"
          rowKey={(a) => a.id}
          rows={list.rows}
          columns={[
            {
              key: 'name',
              header: 'Agent',
              cell: (a) => (
                <Link href={`/agents/${a.id}`} className="inline-flex items-center gap-2 text-accent underline-offset-2 hover:underline">
                  <Glyph name="agents/research" size={14} />
                  {a.name}
                </Link>
              ),
            },
            { key: 'role', header: 'Role', cell: (a) => <Badge glyph="agents/analysis">{a.role.replace(/_/g, ' ')}</Badge> },
            { key: 'state', header: 'Lifecycle', cell: (a) => <StatusPill kind="lifecycle" state={a.lifecycleState} /> },
            { key: 'version', header: 'Version', cell: (a) => <span className="font-mono type-diagnostic">{formatId(a.currentVersionId)}</span> },
            { key: 'tags', header: 'Tags', cell: (a) => <span className="type-caption text-text-tertiary">{a.tags.join(', ') || '—'}</span> },
            { key: 'updated', header: 'Updated', cell: (a) => formatRelativeTime(a.updatedAt) },
          ]}
          emptyRow={<TableEmpty colSpan={6} message="No agents match." />}
        />
        <div className="mt-3">
          <Pagination label="agents" page={list.page} pageCount={list.pageCount} setPage={list.setPage} total={list.total} pageSize={list.pageSize} />
        </div>
      </DataBoundary>
    </div>
  );
}
