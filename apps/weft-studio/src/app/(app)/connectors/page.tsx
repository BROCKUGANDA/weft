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
import { useConnectors, useTestConnector } from '@/lib/api/queries';
import type { ConnectorTestResult } from '@/lib/api/domain';
import { useListControls } from '@/lib/use-list-controls';
import { useToast } from '@/components/ui/Toast';
import { isApiError } from '@/lib/api/client';
import { formatRelativeTime } from '@/lib/format';

const CONNECTOR_STATES = ['not_configured', 'configured', 'authorized', 'error', 'revoked'] as const;

export default function ConnectorsPage() {
  const { data, isPending, isError, error } = useConnectors();
  const testConnector = useTestConnector();
  const { showToast } = useToast();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, ConnectorTestResult>>({});

  const list = useListControls(data?.data, {
    searchFields: [
      (c) => c.id,
      (c) => c.provider,
      (c) => c.displayName,
      (c) => c.category,
    ],
    initialSortKey: 'created',
    initialSortDir: 'desc',
    sorts: [
      { key: 'created', label: 'Created', accessor: (c) => c.createdAt },
      { key: 'name', label: 'Name', accessor: (c) => c.displayName },
    ],
    filters: [
      {
        key: 'state',
        label: 'State',
        options: [
          { value: 'all', label: 'All states' },
          ...CONNECTOR_STATES.map((s) => ({ value: s, label: s.replace(/_/g, ' ') })),
        ],
        predicate: (c, value) => c.state === value,
      },
    ],
  });

  const expanded = list.rows.find((c) => c.id === expandedId);

  const runTest = async (connectorId: string) => {
    try {
      const result = await testConnector.mutateAsync(connectorId);
      setTestResults((prev) => ({ ...prev, [connectorId]: result }));
      showToast({
        title: result.checked
          ? result.reachable
            ? 'Provider reachable'
            : 'Provider unreachable'
          : 'Not probed',
        description: result.detail,
        tone: result.ok ? 'success' : 'error',
      });
    } catch (err) {
      showToast({
        title: 'Connector test failed',
        description: err instanceof Error ? err.message : undefined,
        correlationId: isApiError(err) ? err.correlationId : undefined,
        tone: 'error',
      });
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="font-display type-heading-1 text-text-primary">Connectors</h1>
        <p className="type-body text-text-secondary">
          Provider connections and their credentials. Secrets are never shown — only metadata and
          fingerprints.
        </p>
      </header>

      <Toolbar
        search={<SearchInput label="connectors" value={list.search} onChange={list.setSearch} placeholder="Search provider, connector…" />}
        filters={
          <label className="flex flex-col gap-1.5">
            <span className="type-caption uppercase text-text-secondary">State</span>
            <select
              aria-label="State"
              value={list.filterValues.state ?? 'all'}
              onChange={(e) => list.setFilter('state', e.target.value)}
              className="h-9 rounded-md border border-border bg-surface-raised px-2.5 type-body-small text-text-primary"
            >
              {['all', ...CONNECTOR_STATES].map((value) => (
                <option key={value} value={value}>
                  {value === 'all' ? 'All states' : value.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </label>
        }
        meta={`${list.total} connector${list.total === 1 ? '' : 's'}`}
      />

      <DataBoundary
        sectionName="Connectors"
        state={queryState({ isPending, isError, error, data }, (page) => page.data.length === 0)}
        empty={
          list.hasData ? (
            <EmptyState
              glyph="systems/connector"
              title="No connectors match"
              explanation="Nothing matches the current search and filters."
              primaryAction={<Button variant="secondary" onClick={() => { list.setSearch(''); list.clearFilters(); }}>Clear filters</Button>}
            />
          ) : (
            <EmptyState
              glyph="systems/connector"
              title="No connectors yet"
              explanation="Connect a provider to authorize tools against live credentials. Connectors appear here once connected."
            />
          )
        }
      >
        <Table
          ariaLabel="Connectors"
          rowKey={(c) => c.id}
          rows={list.rows}
          columns={[
            {
              key: 'name',
              header: 'Connector',
              cell: (c) => (
                <button
                  type="button"
                  onClick={() => setExpandedId(expandedId === c.id ? null : c.id)}
                  aria-expanded={expandedId === c.id}
                  className="inline-flex items-center gap-2 font-medium text-text-primary underline-offset-2 hover:underline"
                >
                  <Glyph name="systems/connector" size={14} className="text-accent" />
                  {c.displayName}
                </button>
              ),
            },
            { key: 'provider', header: 'Provider', cell: (c) => c.provider },
            { key: 'category', header: 'Category', cell: (c) => c.category.replace(/_/g, ' ') },
            { key: 'state', header: 'State', cell: (c) => <Badge>{c.state.replace(/_/g, ' ')}</Badge> },
            {
              key: 'probe',
              header: 'Probe',
              cell: (c) => {
                const result = testResults[c.id];
                if (!result) return <span className="type-caption text-text-tertiary">Not tested</span>;
                if (result.checked === false) return <Badge>Not probed</Badge>;
                return (
                  <Badge>
                    {result.reachable ? 'Reachable' : 'Unreachable'}
                  </Badge>
                );
              },
            },
            { key: 'created', header: 'Created', cell: (c) => formatRelativeTime(c.createdAt) },
            {
              key: 'actions',
              header: 'Actions',
              cell: (c) => (
                <span className="flex justify-end gap-1.5">
                  <Button size="sm" variant="secondary" loading={testConnector.isPending} onClick={() => void runTest(c.id)}>
                    Test
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setExpandedId(expandedId === c.id ? null : c.id)}>
                    {expandedId === c.id ? 'Hide' : 'Details'}
                  </Button>
                </span>
              ),
            },
          ]}
          emptyRow={<TableEmpty colSpan={7} message="No connectors match." />}
        />
        <div className="mt-3">
          <Pagination label="connectors" page={list.page} pageCount={list.pageCount} setPage={list.setPage} total={list.total} pageSize={list.pageSize} />
        </div>

        {expanded && (
          <section aria-label={`Connector details for ${expanded.displayName}`} className="mt-4 rounded-md border border-border bg-surface-raised p-4">
            <h2 className="type-heading-3 text-text-primary">{expanded.displayName}</h2>
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 type-body-small">
              <dt className="text-text-tertiary">Provider</dt>
              <dd className="text-text-primary">{expanded.provider}</dd>
              <dt className="text-text-tertiary">Workspace</dt>
              <dd className="font-mono type-diagnostic text-text-primary">{expanded.workspaceId}</dd>
              <dt className="text-text-tertiary">State</dt>
              <dd className="text-text-primary">{expanded.state.replace(/_/g, ' ')}</dd>
              {expanded.credentialMetadata && (
                <>
                  <dt className="text-text-tertiary">Credential</dt>
                  <dd className="text-text-primary">
                    {expanded.credentialMetadata.kind} · scopes {expanded.credentialMetadata.scopes.join(', ') || 'none'}
                  </dd>
                  <dt className="text-text-tertiary">Fingerprint</dt>
                  <dd className="font-mono type-diagnostic text-text-primary">{expanded.credentialMetadata.fingerprint}</dd>
                  {expanded.credentialMetadata.lastRotatedAt && (
                    <>
                      <dt className="text-text-tertiary">Last rotated</dt>
                      <dd className="text-text-primary">{formatRelativeTime(expanded.credentialMetadata.lastRotatedAt)}</dd>
                    </>
                  )}
                </>
              )}
              {expanded.rateLimit && (
                <>
                  <dt className="text-text-tertiary">Rate limit</dt>
                  <dd className="text-text-primary">
                    {expanded.rateLimit.requestsPerMinute}/min (burst {expanded.rateLimit.burst})
                  </dd>
                </>
              )}
              {testResults[expanded.id] && (
                <>
                  <dt className="text-text-tertiary">Last test</dt>
                  <dd className="text-text-primary">
                    {testResults[expanded.id]?.checked === false
                      ? `Not probed — ${testResults[expanded.id]?.detail}`
                      : testResults[expanded.id]?.detail}
                  </dd>
                </>
              )}
            </dl>
            <h3 className="mt-4 type-caption uppercase text-text-secondary">Capabilities</h3>
            {expanded.capabilities.length === 0 ? (
              <p className="mt-2 type-body-small text-text-tertiary">No capabilities declared.</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-2">
                {expanded.capabilities.map((capability) => (
                  <li key={capability.toolId} className="type-body-small text-text-secondary">
                    <span className="font-mono type-diagnostic text-text-primary">{capability.toolId}</span>
                    {' — '}
                    {capability.description}
                    <span className="text-text-tertiary">
                      {' '}
                      ({capability.requiredExecutionLevel}, {capability.risk} risk)
                    </span>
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
