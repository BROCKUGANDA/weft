'use client';

import { Glyph } from '@/components/glyph/Glyph';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { CostMeter } from '@/components/ui/CostMeter';
import { Progress } from '@/components/ui/Progress';
import { Toolbar } from '@/components/ui/Toolbar';
import { SearchInput } from '@/components/ui/Pagination';
import { Pagination } from '@/components/ui/Pagination';
import { Table, TableEmpty } from '@/components/ui/Table';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { Badge } from '@/components/ui/Badge';
import { useUsageSummary, useUsageRecords, usePricing } from '@/lib/api/queries';
import { useListControls } from '@/lib/use-list-controls';
import { formatNumber, formatPercent, formatRelativeTime, formatTokens, formatUsd } from '@/lib/format';

export default function UsagePage() {
  const summary = useUsageSummary();
  const records = useUsageRecords();
  const pricing = usePricing();

  const list = useListControls(records.data?.data, {
    searchFields: [(r) => r.model, (r) => r.provider, (r) => r.runId ?? ''],
    initialSortKey: 'when',
    initialSortDir: 'desc',
    sorts: [
      { key: 'when', label: 'When', accessor: (r) => r.occurredAt },
      { key: 'cost', label: 'Cost', accessor: (r) => r.costUsd },
      { key: 'tokens', label: 'Tokens', accessor: (r) => r.totalTokens },
    ],
  });

  const daily = summary.data?.daily ?? [];
  const maxDaily = Math.max(...daily.map((d) => d.costUsd), 0.01);
  const monthCeiling = 600;

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="font-display type-heading-1 text-text-primary">Cost intelligence</h1>
        <p className="type-body text-text-secondary">
          Measured spend from usage records priced against the versioned pricing configuration.
        </p>
      </header>

      <DataBoundary
        sectionName="Usage summary"
        state={queryState(summary)}
        empty={
          <EmptyState
            glyph="systems/database"
            title="No usage recorded"
            explanation="Spend appears here as runs consume tokens."
          />
        }
      >
        {summary.data && (
          <>
            <section aria-label="Totals" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Card>
                <CardBody>
                  <p className="mb-1 flex items-center gap-1.5 type-micro-label uppercase text-text-tertiary">
                    <Glyph name="systems/database" size={12} />
                    Spend ({summary.data.windowDays}d)
                  </p>
                  <p className="font-display type-heading-2 text-text-primary">
                    {formatUsd(summary.data.totalCostUsd)}
                  </p>
                </CardBody>
              </Card>
              <Card>
                <CardBody>
                  <p className="mb-1 flex items-center gap-1.5 type-micro-label uppercase text-text-tertiary">
                    <Glyph name="systems/model" size={12} />
                    Tokens
                  </p>
                  <p className="font-display type-heading-2 text-text-primary">
                    {formatTokens(summary.data.totalTokens)}
                  </p>
                  <p className="type-caption text-text-tertiary">
                    {formatPercent(summary.data.promptTokens / summary.data.totalTokens)} prompt
                  </p>
                </CardBody>
              </Card>
              <Card>
                <CardBody>
                  <p className="mb-1 flex items-center gap-1.5 type-micro-label uppercase text-text-tertiary">
                    <Glyph name="navigation/theatre" size={12} />
                    Runs
                  </p>
                  <p className="font-display type-heading-2 text-text-primary">
                    {formatNumber(summary.data.runCount)}
                  </p>
                </CardBody>
              </Card>
              <Card>
                <CardBody>
                  <Progress
                    value={summary.data.totalCostUsd}
                    max={monthCeiling}
                    label="Monthly ceiling"
                    glyph="governance/policy"
                    formatValue={(v, max) => `${formatUsd(v)} of ${formatUsd(max)}`}
                  />
                  <p className="mt-1.5 type-caption text-text-tertiary">
                    Pricing config {summary.data.pricingConfigVersion}
                  </p>
                </CardBody>
              </Card>
            </section>

            <div className="grid gap-5 xl:grid-cols-2">
              <Card>
                <CardHeader title="Daily spend" glyph="systems/database" subtitle="Last 30 days" />
                <CardBody>
                  <div className="flex h-32 items-end gap-1" role="img" aria-label="Bar chart of daily spend for the last 30 days">
                    {daily.map((day) => (
                      <div key={day.date} className="group relative flex-1" title={`${day.date}: ${formatUsd(day.costUsd)}`}>
                        <div
                          className="w-full rounded-t-sm transition-colors dur-micro ease-standard group-hover:bg-accent"
                          style={{
                            height: `${Math.max(4, (day.costUsd / maxDaily) * 100)}px`,
                            backgroundColor: 'var(--weft-accent-secondary)',
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </CardBody>
              </Card>

              <Card>
                <CardHeader title="Top agents" glyph="agents/research" subtitle="By measured spend" />
                <CardBody className="flex flex-col gap-3">
                  {(summary.data.topAgents ?? []).map((agent) => (
                    <div key={agent.agentId} className="flex items-center gap-3">
                      <Glyph name="agents/analysis" size={13} className="text-accent" />
                      <span className="min-w-0 flex-1 truncate type-body-small text-text-primary">{agent.name}</span>
                      <span className="font-mono type-diagnostic text-text-secondary">{formatUsd(agent.costUsd)}</span>
                    </div>
                  ))}
                </CardBody>
              </Card>
            </div>
          </>
        )}
      </DataBoundary>

      <section aria-label="Usage records">
        <h2 className="mb-2 type-heading-2 text-text-primary">Records</h2>
        <Toolbar search={<SearchInput label="usage" value={list.search} onChange={list.setSearch} placeholder="Search model, run…" />} meta={`${list.total} records`} />
        <div className="mt-3">
          <DataBoundary
            sectionName="Usage records"
            state={queryState(records, (page) => page.data.length === 0)}
            empty={
              <EmptyState
                glyph="systems/database"
                title="No usage records"
                explanation="Each record prices one model call against the pricing config."
              />
            }
          >
            <Table
              ariaLabel="Usage records"
              rowKey={(r) => r.id}
              rows={list.rows}
              columns={[
                { key: 'when', header: 'When', cell: (r) => formatRelativeTime(r.occurredAt) },
                { key: 'model', header: 'Model', cell: (r) => (
                  <span className="inline-flex items-center gap-1.5">
                    <Badge glyph="systems/model">{r.provider}</Badge>
                    <span className="font-mono type-diagnostic">{r.model}</span>
                  </span>
                ) },
                { key: 'prompt', header: 'Prompt tok', numeric: true, cell: (r) => formatNumber(r.promptTokens) },
                { key: 'completion', header: 'Completion tok', numeric: true, cell: (r) => formatNumber(r.completionTokens) },
                { key: 'cost', header: 'Cost', numeric: true, cell: (r) => formatUsd(r.costUsd) },
                { key: 'run', header: 'Run', cell: (r) => <span className="font-mono type-diagnostic">{r.runId?.slice(-6) ?? '—'}</span> },
              ]}
              emptyRow={<TableEmpty colSpan={6} message="No records match." />}
            />
            <div className="mt-3">
              <Pagination label="usage records" page={list.page} pageCount={list.pageCount} setPage={list.setPage} total={list.total} pageSize={list.pageSize} />
            </div>
          </DataBoundary>
        </div>
      </section>

      <section aria-label="Pricing configuration">
        <h2 className="mb-2 flex items-center gap-2 type-heading-2 text-text-primary">
          <Glyph name="governance/policy" size={16} />
          Pricing configuration
        </h2>
        <DataBoundary
          sectionName="Pricing"
          state={queryState(pricing)}
          empty={<EmptyState glyph="governance/policy" title="No pricing config" explanation="Usage cannot be priced without a versioned pricing configuration." />}
        >
          {pricing.data && (
            <Table
              ariaLabel="Pricing entries"
              rowKey={(e) => `${e.provider}-${e.model}`}
              rows={pricing.data.entries}
              columns={[
                { key: 'provider', header: 'Provider', cell: (e) => <Badge glyph="systems/model">{e.provider}</Badge> },
                { key: 'model', header: 'Model', cell: (e) => <span className="font-mono type-diagnostic">{e.model}</span> },
                { key: 'prompt', header: 'Prompt $/1M', numeric: true, cell: (e) => formatUsd(e.promptUsdPer1M) },
                { key: 'completion', header: 'Completion $/1M', numeric: true, cell: (e) => formatUsd(e.completionUsdPer1M) },
                { key: 'source', header: 'Source', cell: (e) => <span className="type-caption text-text-tertiary">{e.source}</span> },
              ]}
            />
          )}
        </DataBoundary>
        <p className="mt-2 type-caption text-text-tertiary">
          <CostMeter costUsd={0} compact label="" /> — cost figures above are measured, not estimated.
        </p>
      </section>
    </div>
  );
}
