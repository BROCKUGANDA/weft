import { Inject, Injectable } from '@nestjs/common';
import type { AgentRun, RunState, ToolRun, WorkflowRun } from '@weft/shared-types';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import type { ListQuery } from '../../repositories/store';
import type { PageRequest, PageResult } from '../../common/pagination';
import { decodeCursor, encodeCursor } from '../../common/pagination';

export interface WorkflowRunRecord extends WorkflowRun {
  id: string;
  organizationId: string;
  inputs: Record<string, unknown>;
  checkpoints: CheckpointRecord[];
  branchedFromRunId?: string;
  branchedFromCheckpointId?: string;
}

export interface CheckpointRecord {
  eventId: string;
  sequence: number;
  nodeId?: string;
  state: RunState;
  createdAt: string;
  reason?: string;
  inputsSnapshot: Record<string, unknown>;
}

export interface AgentRunRecord extends AgentRun {
  organizationId: string;
}

export interface ToolRunRecord extends ToolRun {
  organizationId: string;
}

export interface PayloadRecord {
  id: string;
  organizationId: string;
  runId?: string;
  storageKey: string;
  contentType: string;
  byteSize: number;
  redacted: boolean;
  sha256: string;
  createdAt: string;
  retentionExpiresAt?: string;
  content?: unknown;
}

export interface TraceRecordRecord {
  id: string;
  organizationId: string;
  runId: string;
  workflowVersionId: string;
  startedAt: string;
  endedAt?: string;
  status: RunState;
  eventCount: number;
  cost: WorkflowRun['cost'];
  error?: WorkflowRun['error'];
}

@Injectable()
export class RunsRepository {
  constructor(@Inject(STORE) private readonly store: TenantStore) {}

  // ---------------------------------------------------------------- runs

  async insertRun(record: WorkflowRunRecord): Promise<WorkflowRunRecord> {
    await this.store.put('workflow_runs', record);
    return record;
  }

  async findRun(id: string, organizationId: string): Promise<WorkflowRunRecord | null> {
    return this.store.get<WorkflowRunRecord>('workflow_runs', id, organizationId);
  }

  async findAnyRun(id: string): Promise<WorkflowRunRecord | null> {
    return this.store.getAny<WorkflowRunRecord>('workflow_runs', id);
  }

  async patchRun(id: string, organizationId: string, patch: Partial<WorkflowRunRecord>): Promise<WorkflowRunRecord | null> {
    const updated = await this.store.patch('workflow_runs', id, organizationId, patch as Record<string, unknown>);
    return updated ? this.findRun(id, organizationId) : null;
  }

  async listRuns(organizationId: string, request: PageRequest & { filters?: ListQuery['filters'] }): Promise<PageResult<WorkflowRunRecord>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<WorkflowRunRecord>('workflow_runs', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: request.filters,
      order: 'desc',
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }

  // -------------------------------------------------------------- agent runs

  async insertAgentRun(record: AgentRunRecord): Promise<AgentRunRecord> {
    await this.store.put('agent_runs', record);
    return record;
  }

  async listAgentRunsByRun(organizationId: string, runId: string, request: PageRequest): Promise<PageResult<AgentRunRecord>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<AgentRunRecord>('agent_runs', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: { runId },
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }

  async listAgentRunsByAgent(organizationId: string, agentId: string, request: PageRequest): Promise<PageResult<AgentRunRecord>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<AgentRunRecord>('agent_runs', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: { agentId },
      order: 'desc',
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }

  // --------------------------------------------------------------- tool runs

  async insertToolRun(record: ToolRunRecord): Promise<ToolRunRecord> {
    await this.store.put('tool_runs', record);
    return record;
  }

  async listToolRunsByRun(organizationId: string, runId: string, request: PageRequest): Promise<PageResult<ToolRunRecord>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<ToolRunRecord>('tool_runs', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: { runId },
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }

  // ---------------------------------------------------------------- payloads

  async insertPayload(record: PayloadRecord): Promise<PayloadRecord> {
    await this.store.put('payload_references', record);
    return record;
  }

  async findPayload(id: string, organizationId: string): Promise<PayloadRecord | null> {
    return this.store.get<PayloadRecord>('payload_references', id, organizationId);
  }

  // ------------------------------------------------------------------ traces

  async insertTrace(record: TraceRecordRecord): Promise<TraceRecordRecord> {
    await this.store.put('trace_records', record);
    return record;
  }

  async findTrace(id: string, organizationId: string): Promise<TraceRecordRecord | null> {
    return this.store.get<TraceRecordRecord>('trace_records', id, organizationId);
  }

  async findAnyTrace(id: string): Promise<TraceRecordRecord | null> {
    return this.store.getAny<TraceRecordRecord>('trace_records', id);
  }

  async findTraceByRun(organizationId: string, runId: string): Promise<TraceRecordRecord | null> {
    const rows = await this.store.list<TraceRecordRecord>('trace_records', {
      organizationId,
      filters: { runId },
      limit: 1,
      order: 'desc',
    });
    return rows[0] ?? null;
  }

  async patchTrace(id: string, organizationId: string, patch: Partial<TraceRecordRecord>): Promise<TraceRecordRecord | null> {
    const updated = await this.store.patch('trace_records', id, organizationId, patch as Record<string, unknown>);
    return updated ? this.findTrace(id, organizationId) : null;
  }

  async listTraces(organizationId: string, request: PageRequest & { filters?: ListQuery['filters'] }): Promise<PageResult<TraceRecordRecord>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<TraceRecordRecord>('trace_records', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: request.filters,
      order: 'desc',
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }
}
