import { Inject, Injectable } from '@nestjs/common';
import type { UsageRecord } from '@weft/shared-types';
import { ulid } from '../../common/ulid';
import { WeftException } from '../../common/weft-error';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import type { ListQuery } from '../../repositories/store';
import type { PageRequest, PageResult } from '../../common/pagination';
import { decodeCursor, encodeCursor } from '../../common/pagination';
import { RunsService } from '../runs/runs.service';
import { PricingService } from './pricing.service';

export interface UsageRecordRecord extends UsageRecord {
  id: string;
  organizationId: string;
}

export interface UsageSummary {
  organizationId: string;
  period: { from?: string; to?: string };
  totals: { promptTokens: number; completionTokens: number; totalTokens: number; costUsd: number; records: number };
  byWorkspace: Record<string, { costUsd: number; tokens: number }>;
  byProvider: Record<string, { costUsd: number; tokens: number }>;
  pricingConfigVersion: string;
}

@Injectable()
export class UsageService {
  constructor(
    @Inject(STORE) private readonly store: TenantStore,
    private readonly pricing: PricingService,
    private readonly runs: RunsService,
  ) {}

  /** Records a token consumption event with config-driven cost. */
  async record(
    organizationId: string,
    input: {
      workspaceId: string;
      runId?: string;
      agentRunId?: string;
      provider: string;
      model: string;
      promptTokens: number;
      completionTokens: number;
      occurredAt?: string;
    },
  ): Promise<UsageRecordRecord> {
    const { costUsd, pricingConfigVersion } = this.pricing.computeCost(
      input.provider,
      input.model,
      input.promptTokens,
      input.completionTokens,
    );
    const record: UsageRecordRecord = {
      id: `usg_${ulid()}`,
      organizationId,
      workspaceId: input.workspaceId,
      runId: input.runId,
      agentRunId: input.agentRunId,
      provider: input.provider,
      model: input.model,
      promptTokens: input.promptTokens,
      completionTokens: input.completionTokens,
      totalTokens: input.promptTokens + input.completionTokens,
      costUsd,
      pricingConfigVersion,
      occurredAt: input.occurredAt ?? new Date().toISOString(),
    };
    await this.store.put('usage_records', record);
    if (input.runId) {
      await this.runs.recordUsage(organizationId, { ...input, costUsd, pricingConfigVersion });
    }
    return record;
  }

  async list(organizationId: string, page: PageRequest & { filters?: ListQuery['filters'] }): Promise<PageResult<UsageRecordRecord>> {
    const afterId = decodeCursor(page.cursor);
    const rows = await this.store.list<UsageRecordRecord>('usage_records', {
      organizationId,
      afterId,
      limit: page.limit + 1,
      filters: page.filters,
      order: 'desc',
    });
    const hasMore = rows.length > page.limit;
    const items = hasMore ? rows.slice(0, page.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }

  async summary(organizationId: string, period: { from?: string; to?: string; workspaceId?: string }): Promise<UsageSummary> {
    const all = await this.store.list<UsageRecordRecord>('usage_records', {
      organizationId,
      limit: 20000,
      order: 'desc',
    });
    const filtered = all.filter((record) => {
      if (period.from && record.occurredAt < period.from) return false;
      if (period.to && record.occurredAt > period.to) return false;
      if (period.workspaceId && record.workspaceId !== period.workspaceId) return false;
      return true;
    });
    const totals = { promptTokens: 0, completionTokens: 0, totalTokens: 0, costUsd: 0, records: filtered.length };
    const byWorkspace: UsageSummary['byWorkspace'] = {};
    const byProvider: UsageSummary['byProvider'] = {};
    for (const record of filtered) {
      totals.promptTokens += record.promptTokens;
      totals.completionTokens += record.completionTokens;
      totals.totalTokens += record.totalTokens;
      totals.costUsd += record.costUsd;
      const workspace = (byWorkspace[record.workspaceId] ??= { costUsd: 0, tokens: 0 });
      workspace.costUsd = round2(workspace.costUsd + record.costUsd);
      workspace.tokens += record.totalTokens;
      const key = `${record.provider}/${record.model}`;
      const provider = (byProvider[key] ??= { costUsd: 0, tokens: 0 });
      provider.costUsd = round2(provider.costUsd + record.costUsd);
      provider.tokens += record.totalTokens;
    }
    totals.costUsd = round2(totals.costUsd);
    return {
      organizationId,
      period: { ...(period.from ? { from: period.from } : {}), ...(period.to ? { to: period.to } : {}) },
      totals,
      byWorkspace,
      byProvider,
      pricingConfigVersion: this.pricing.version(),
    };
  }

  async requireRunUsage(organizationId: string, runId: string): Promise<UsageRecordRecord[]> {
    const rows = await this.store.list<UsageRecordRecord>('usage_records', {
      organizationId,
      filters: { runId },
      limit: 1000,
    });
    if (rows.length === 0) {
      throw WeftException.notFound(`No usage recorded for run ${runId}`);
    }
    return rows;
  }
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
