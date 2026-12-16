'use client';

import { useState } from 'react';
import { Glyph } from '@/components/glyph/Glyph';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Toolbar } from '@/components/ui/Toolbar';
import { SearchInput, Pagination } from '@/components/ui/Pagination';
import { Table, TableEmpty } from '@/components/ui/Table';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { useContextDocuments, useContextSources } from '@/lib/api/queries';
import { useListControls } from '@/lib/use-list-controls';
import { formatRelativeTime } from '@/lib/format';

const SOURCE_STATES = ['pending', 'validating', 'indexing', 'ready', 'error'] as const;
const SOURCE_KINDS = ['upload', 'url', 'database', 'repository', 'knowledge_base'] as const;

export default function ContextPage() {
  const { data, isPending, isError, error } = useContextSources();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const documents = useContextDocuments(expandedId ?? undefined);

  const list = useListControls(data?.data, {
    searchFields: [(s) => s.id, (s) => s.name, (s) => s.kind],
    initialSortKey: 'created',
    initialSortDir: 'desc',
    sorts: [
      { key: 'created', label: 'Created', accessor: (s) => s.createdAt },
      { key: 'name', label: 'Name', accessor: (s) => s.name },
    ],
    filters: [
      {
        key: 'state',
        label: 'State',
        options: [
          { value: 'all', label: 'All states' },
          ...SOURCE_STATES.map((s) => ({ value: s, label: s })),
        ],
        predicate: (s, value) => s.state === value,
      },
      {
        key: 'kind',
        label: 'Kind',
        options: [
          { value: 'all', label: 'All kinds' },
          ...SOURCE_KINDS.map((k) => ({ value: k, label: k.replace(/_/g, ' ') })),
        ],
        predicate: (s, value) => s.kind === value,
      },
    ],
  });

  const expanded = list.rows.find((s) => s.id === expandedId);

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="font-display type-heading-1 text-text-primary">Context Library</h1>
        <p className="type-body text-text-secondary">
          Sources agents may retrieve from. Retrieval is tenant-scoped — documents outside the
          organization or workspace are never returned.
        </p>
      </header>

      <Toolbar
        search={<SearchInput label="context sources" value={list.search} onChange={list.setSearch} placeholder="Search source name, kind…" />}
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
                {['all', ...SOURCE_STATES].map((value) => (
                  <option key={value} value={value}>
                    {value === 'all' ? 'All states' : value}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="type-caption uppercase text-text-secondary">Kind</span>
              <select
                aria-label="Kind"
                value={list.filterValues.kind ?? 'all'}
                onChange={(e) => list.setFilter('kind', e.target.value)}
                className="h-9 rounded-md border border-border bg-surface-raised px-2.5 type-body-small text-text-primary"
              >
                {['all', ...SOURCE_KINDS].map((value) => (
                  <option key={value} value={value}>
                    {value === 'all' ? 'All kinds' : value.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </label>
          </>
        }
        meta={`${list.total} source${list.total === 1 ? '' : 's'}`}
      />

      <DataBoundary
        sectionName="Context sources"
        state={queryState({ isPending, isError, error, data }, (page) => page.data.length === 0)}
        empty={
          list.hasData ? (
            <EmptyState
              glyph="systems/context"
              title="No sources match"
              explanation="Nothing matches the current search and filters."
              primaryAction={<Button variant="secondary" onClick={() => { list.setSearch(''); list.clearFilters(); }}>Clear filters</Button>}
            />
          ) : (
            <EmptyState
              glyph="systems/context"
              title="No context sources yet"
              explanation="Add a source from a workspace to let agents retrieve grounded evidence."
            />
          )
        }
      >
        <Table
          ariaLabel="Context sources"
          rowKey={(s) => s.id}
          rows={list.rows}
          columns={[
            {
              key: 'name',
              header: 'Source',
              cell: (s) => (
                <button
                  type="button"
                  onClick={() => setExpandedId(expandedId === s.id ? null : s.id)}
                  aria-expanded={expandedId === s.id}
                  className="inline-flex items-center gap-2 font-medium text-text-primary underline-offset-2 hover:underline"
                >
                  <Glyph name="systems/context" size={14} className="text-accent" />
                  {s.name}
                </button>
              ),
            },
            { key: 'kind', header: 'Kind', cell: (s) => s.kind.replace(/_/g, ' ') },
            { key: 'state', header: 'State', cell: (s) => <Badge>{s.state}</Badge> },
            { key: 'documents', header: 'Documents', numeric: true, cell: (s) => s.documentCount },
            { key: 'chunks', header: 'Chunks', numeric: true, cell: (s) => s.chunkCount },
            { key: 'created', header: 'Created', cell: (s) => formatRelativeTime(s.createdAt) },
            {
              key: 'actions',
              header: 'Actions',
              cell: (s) => (
                <Button size="sm" variant="ghost" onClick={() => setExpandedId(expandedId === s.id ? null : s.id)}>
                  {expandedId === s.id ? 'Hide' : 'Documents'}
                </Button>
              ),
            },
          ]}
          emptyRow={<TableEmpty colSpan={7} message="No context sources match." />}
        />
        <div className="mt-3">
          <Pagination label="context sources" page={list.page} pageCount={list.pageCount} setPage={list.setPage} total={list.total} pageSize={list.pageSize} />
        </div>

        {expanded && (
          <section aria-label={`Documents in ${expanded.name}`} className="mt-4 rounded-md border border-border bg-surface-raised p-4">
            <h2 className="type-heading-3 text-text-primary">{expanded.name} — documents</h2>
            <p className="mt-1 type-body-small text-text-tertiary">
              {expanded.kind.replace(/_/g, ' ')} · {expanded.documentCount} documents · {expanded.chunkCount} chunks
              {expanded.retentionDays ? ` · retention ${expanded.retentionDays}d` : ''}
            </p>
            {documents.isPending ? (
              <p className="mt-3 type-body-small text-text-tertiary">Loading documents…</p>
            ) : documents.isError ? (
              <p className="mt-3 type-body-small text-text-tertiary">
                Could not load documents{documents.error instanceof Error ? `: ${documents.error.message}` : ''}.
              </p>
            ) : (documents.data?.data?.length ?? 0) === 0 ? (
              <p className="mt-3 type-body-small text-text-tertiary">No documents indexed in this source yet.</p>
            ) : (
              <ul className="mt-3 flex flex-col gap-2">
                {(documents.data?.data ?? []).map((doc) => (
                  <li key={doc.id} className="type-body-small text-text-secondary">
                    <span className="font-medium text-text-primary">{doc.title}</span>
                    {' — '}
                    {doc.contentType} · {doc.state} · {doc.chunkCount} chunks
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </DataBoundary>
    </div>
  );
}
