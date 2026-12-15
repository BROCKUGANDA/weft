import { Inject, Injectable } from '@nestjs/common';
import type { EvaluationCase, EvaluationResult, EvaluationRun, EvaluationSuite } from '@weft/shared-types';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import type { ListQuery } from '../../repositories/store';
import type { PageRequest, PageResult } from '../../common/pagination';
import { decodeCursor, encodeCursor } from '../../common/pagination';

export interface EvaluationSuiteRecord extends EvaluationSuite {
  id: string;
  organizationId: string;
}

export interface EvaluationCaseRecord extends EvaluationCase {
  id: string;
  organizationId: string;
}

export interface EvaluationRunRecord extends Omit<EvaluationRun, 'results' | 'summary'> {
  id: string;
  organizationId: string;
  dryRun: boolean;
  results: EvaluationResultRecord[];
  summary: Record<string, { passRate: number; avgLatencyMs: number | null; avgCostUsd: number | null }>;
}

export interface EvaluationResultRecord
  extends Omit<EvaluationResult, 'tokens' | 'costUsd' | 'latencyMs'> {
  id: string;
  organizationId: string;
  /** Null + `unmeasured` when the candidate runner could not measure the metric. */
  tokens: number | null;
  costUsd: number | null;
  latencyMs: number | null;
  unmeasured?: boolean;
}

@Injectable()
export class EvaluationsRepository {
  constructor(@Inject(STORE) private readonly store: TenantStore) {}

  // ------------------------------------------------------------------- suites

  async insertSuite(record: EvaluationSuiteRecord): Promise<EvaluationSuiteRecord> {
    await this.store.put('evaluation_suites', record);
    return record;
  }

  async findSuite(id: string, organizationId: string): Promise<EvaluationSuiteRecord | null> {
    return this.store.get<EvaluationSuiteRecord>('evaluation_suites', id, organizationId);
  }

  async findAnySuite(id: string): Promise<EvaluationSuiteRecord | null> {
    return this.store.getAny<EvaluationSuiteRecord>('evaluation_suites', id);
  }

  async listSuites(organizationId: string, request: PageRequest & { filters?: ListQuery['filters'] }): Promise<PageResult<EvaluationSuiteRecord>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<EvaluationSuiteRecord>('evaluation_suites', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: request.filters,
      search: request.search,
      searchField: 'name',
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }

  // -------------------------------------------------------------------- cases

  async insertCase(record: EvaluationCaseRecord): Promise<EvaluationCaseRecord> {
    await this.store.put('evaluation_cases', record);
    return record;
  }

  async listCases(suiteId: string, organizationId: string): Promise<EvaluationCaseRecord[]> {
    return this.store.list<EvaluationCaseRecord>('evaluation_cases', {
      organizationId,
      filters: { suiteId },
      limit: 1000,
    });
  }

  // --------------------------------------------------------------------- runs

  async insertRun(record: EvaluationRunRecord): Promise<EvaluationRunRecord> {
    await this.store.put('evaluation_runs', record);
    return record;
  }

  async findRun(id: string, organizationId: string): Promise<EvaluationRunRecord | null> {
    return this.store.get<EvaluationRunRecord>('evaluation_runs', id, organizationId);
  }

  async findAnyRun(id: string): Promise<EvaluationRunRecord | null> {
    return this.store.getAny<EvaluationRunRecord>('evaluation_runs', id);
  }

  async patchRun(id: string, organizationId: string, patch: Partial<EvaluationRunRecord>): Promise<EvaluationRunRecord | null> {
    const updated = await this.store.patch('evaluation_runs', id, organizationId, patch as Record<string, unknown>);
    return updated ? this.findRun(id, organizationId) : null;
  }

  // ------------------------------------------------------------------ results

  async insertResult(record: EvaluationResultRecord): Promise<EvaluationResultRecord> {
    await this.store.put('evaluation_results', record);
    return record;
  }

  async listResults(runId: string, organizationId: string): Promise<EvaluationResultRecord[]> {
    return this.store.list<EvaluationResultRecord>('evaluation_results', {
      organizationId,
      filters: { runId },
      limit: 10000,
    });
  }
}
