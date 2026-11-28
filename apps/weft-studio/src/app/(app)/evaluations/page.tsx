'use client';

import Link from 'next/link';
import { Glyph } from '@/components/glyph/Glyph';
import { Button } from '@/components/ui/Button';
import { Toolbar } from '@/components/ui/Toolbar';
import { SearchInput } from '@/components/ui/Pagination';
import { Table, TableEmpty } from '@/components/ui/Table';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { Badge } from '@/components/ui/Badge';
import { useEvaluationSuites } from '@/lib/api/queries';
import { useListControls } from '@/lib/use-list-controls';
import { formatRelativeTime } from '@/lib/format';

export default function EvaluationsPage() {
  const { data, isPending, isError, error } = useEvaluationSuites();
  const list = useListControls(data?.data, {
    searchFields: [(s) => s.name, (s) => s.description],
    initialSortKey: 'created',
    initialSortDir: 'desc',
    sorts: [
      { key: 'name', label: 'Name', accessor: (s) => s.name },
      { key: 'created', label: 'Created', accessor: (s) => s.createdAt },
      { key: 'cases', label: 'Cases', accessor: (s) => s.caseIds.length },
    ],
  });

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display type-heading-1 text-text-primary">Evaluation Arena</h1>
          <p className="type-body text-text-secondary">
            Adversarial scenario suites compare agent versions head to head — scores, evidence and cost.
          </p>
        </div>
        <Button variant="primary" glyph="navigation/arena" disabled>
          New suite
        </Button>
      </header>

      <Toolbar
        search={<SearchInput label="suites" value={list.search} onChange={list.setSearch} placeholder="Search suites…" />}
        meta={`${list.total} suite${list.total === 1 ? '' : 's'}`}
      />

      <DataBoundary
        sectionName="Evaluation suites"
        state={queryState({ isPending, isError, error, data }, (page) => page.data.length === 0)}
        empty={
          list.hasData ? (
            <EmptyState
              glyph="states/dormant"
              title="No suites match"
              explanation="No suite matches the current search."
              primaryAction={<Button variant="secondary" onClick={() => list.setSearch('')}>Clear search</Button>}
            />
          ) : (
            <EmptyState
              glyph="navigation/arena"
              title="No evaluation suites yet"
              explanation="A suite pins the cases an agent must survive: standard flows plus adversarial scenarios like prompt injection, tool failure and conflicting evidence."
              alternative={
                <Link href="/agents" className="type-body-small text-accent underline underline-offset-2">
                  Pick an agent to evaluate
                </Link>
              }
            />
          )
        }
      >
        <Table
          ariaLabel="Evaluation suites"
          rowKey={(s) => s.id}
          rows={list.rows}
          columns={[
            {
              key: 'name',
              header: 'Suite',
              cell: (s) => (
                <Link href={`/evaluations/${s.id}`} className="text-accent underline-offset-2 hover:underline">
                  {s.name}
                </Link>
              ),
            },
            { key: 'description', header: 'Covers', cell: (s) => <span className="type-body-small text-text-secondary">{s.description}</span> },
            { key: 'cases', header: 'Cases', numeric: true, cell: (s) => <Badge glyph="governance/policy">{s.caseIds.length}</Badge> },
            { key: 'created', header: 'Created', cell: (s) => formatRelativeTime(s.createdAt) },
            {
              key: 'open',
              header: '',
              cell: () => <Glyph name="navigation/arena" size={13} className="text-text-tertiary" />,
            },
          ]}
          emptyRow={<TableEmpty colSpan={5} message="No suites match." />}
        />
      </DataBoundary>
    </div>
  );
}
