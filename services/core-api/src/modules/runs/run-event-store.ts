import { Inject, Injectable } from '@nestjs/common';
import type { EventEnvelope, WeftEventType } from '@weft/event-protocol';
import { EVENT_SCHEMA_VERSION } from '@weft/event-protocol';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import type { ListQuery } from '../../repositories/store';
import type { PageRequest, PageResult } from '../../common/pagination';
import { decodeCursor, encodeCursor } from '../../common/pagination';
import { ulid } from '../../common/ulid';

export interface StoredEvent extends EventEnvelope {
  id: string;
  organizationId: string;
  seq: number;
}

/**
 * Persists the canonical `EventEnvelope`s from `@weft/event-protocol` with
 * strictly monotonic per-run sequence numbers. The spatial client replays
 * these; nothing else may fabricate activity.
 */
@Injectable()
export class RunEventStore {
  constructor(@Inject(STORE) private readonly store: TenantStore) {}

  async append(input: {
    organizationId: string;
    workspaceId?: string;
    runId: string;
    workflowVersionId?: string;
    correlationId: string;
    type: WeftEventType;
    nodeId?: string;
    edgeId?: string;
    agentRunId?: string;
    toolRunId?: string;
    payloadRef?: string;
    meta?: Record<string, unknown>;
  }): Promise<EventEnvelope> {
    const sequence = await this.store.nextSequence(input.organizationId, input.runId);
    const envelope: EventEnvelope = {
      eventId: `evt_${ulid()}`,
      schemaVersion: EVENT_SCHEMA_VERSION,
      type: input.type,
      sequence,
      occurredAt: new Date().toISOString(),
      organizationId: input.organizationId,
      ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
      ...(input.workflowVersionId ? { workflowVersionId: input.workflowVersionId } : {}),
      runId: input.runId,
      ...(input.nodeId ? { nodeId: input.nodeId } : {}),
      ...(input.edgeId ? { edgeId: input.edgeId } : {}),
      ...(input.agentRunId ? { agentRunId: input.agentRunId } : {}),
      ...(input.toolRunId ? { toolRunId: input.toolRunId } : {}),
      ...(input.payloadRef ? { payloadRef: input.payloadRef } : {}),
      correlationId: input.correlationId,
      ...(input.meta ? { meta: input.meta } : {}),
    };
    await this.store.put('workflow_events', {
      ...envelope,
      id: envelope.eventId,
      organizationId: input.organizationId,
      seq: sequence,
    });
    return envelope;
  }

  /**
   * Persists an already-sequenced envelope as-is (the workflow executor owns
   * per-run sequencing for runner-driven runs; this store must not re-sequence
   * or seq collisions/duplicates with the executor's log would occur).
   */
  async appendEnvelope(envelope: EventEnvelope): Promise<EventEnvelope> {
    await this.store.put('workflow_events', {
      ...envelope,
      id: envelope.eventId,
      organizationId: envelope.organizationId,
      seq: envelope.sequence,
    });
    return envelope;
  }

  async list(
    organizationId: string,
    runId: string,
    request: PageRequest & { afterSequence?: number },
  ): Promise<PageResult<EventEnvelope>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<StoredEvent>('workflow_events', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: { runId },
    });
    const filtered = request.afterSequence !== undefined ? rows.filter((e) => e.sequence > request.afterSequence!) : rows;
    const hasMore = filtered.length > request.limit;
    const items = (hasMore ? filtered.slice(0, request.limit) : filtered).map(
      (row): EventEnvelope => ({
        eventId: row.eventId,
        schemaVersion: row.schemaVersion,
        type: row.type,
        sequence: row.sequence,
        occurredAt: row.occurredAt,
        organizationId: row.organizationId,
        workspaceId: row.workspaceId,
        workflowVersionId: row.workflowVersionId,
        runId: row.runId,
        nodeId: row.nodeId,
        edgeId: row.edgeId,
        agentRunId: row.agentRunId,
        toolRunId: row.toolRunId,
        payloadRef: row.payloadRef,
        correlationId: row.correlationId,
        meta: row.meta,
      }),
    );
    const last = items.length > 0 ? items[items.length - 1]!.eventId : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }

  async listAll(organizationId: string, runId: string, limit = 10000): Promise<EventEnvelope[]> {
    const rows = await this.store.list<StoredEvent>('workflow_events', {
      organizationId,
      filters: { runId },
      limit,
    });
    return rows.map((row) => ({ ...row, id: undefined }) as unknown as EventEnvelope);
  }

  async latestSequence(organizationId: string, runId: string): Promise<number> {
    const events = await this.store.list<StoredEvent>('workflow_events', {
      organizationId,
      filters: { runId },
      limit: 10000,
    });
    return events.reduce((max, event) => Math.max(max, event.sequence), 0);
  }
}

export type { ListQuery };
