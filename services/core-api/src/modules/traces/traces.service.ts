import { Inject, Injectable } from '@nestjs/common';
import type { RunState, TraceEventSummary, TraceRecord } from '@weft/shared-types';
import { WeftException } from '../../common/weft-error';
import type { PageRequest, PageResult } from '../../common/pagination';
import { RunsRepository, TraceRecordRecord } from '../runs/runs.repository';
import { RunEventStore } from '../runs/run-event-store';

@Injectable()
export class TracesService {
  constructor(
    private readonly repository: RunsRepository,
    private readonly events: RunEventStore,
  ) {}

  async list(organizationId: string, page: PageRequest & { runId?: string; status?: string }): Promise<PageResult<TraceRecordRecord>> {
    return this.repository.listTraces(organizationId, {
      ...page,
      filters: {
        ...(page.runId ? { runId: page.runId } : {}),
        ...(page.status ? { status: page.status as RunState } : {}),
      },
    });
  }

  async get(organizationId: string, traceId: string): Promise<TraceRecord> {
    const anyTrace = await this.repository.findAnyTrace(traceId);
    if (!anyTrace) {
      throw WeftException.notFound(`Trace ${traceId} not found`);
    }
    if (anyTrace.organizationId !== organizationId) {
      throw WeftException.crossTenant();
    }
    return this.hydrate(anyTrace);
  }

  async export(organizationId: string, traceId: string): Promise<{
    format: 'weft.trace.export';
    version: 1;
    trace: TraceRecord;
    events: TraceEventSummary[];
    exportedAt: string;
  }> {
    const trace = await this.get(organizationId, traceId);
    return {
      format: 'weft.trace.export',
      version: 1,
      trace,
      events: trace.events,
      exportedAt: new Date().toISOString(),
    };
  }

  /** Hydrates a stored trace with its real event summaries (no synthesized events). */
  private async hydrate(record: TraceRecordRecord): Promise<TraceRecord> {
    const envelopes = await this.events.listAll(record.organizationId, record.runId);
    const summaries: TraceEventSummary[] = envelopes.map((envelope) => ({
      eventId: envelope.eventId,
      sequence: envelope.sequence,
      type: envelope.type,
      occurredAt: envelope.occurredAt,
      ...(envelope.nodeId ? { nodeId: envelope.nodeId } : {}),
      ...(envelope.agentRunId ? { agentRunId: envelope.agentRunId } : {}),
      ...(envelope.toolRunId ? { toolRunId: envelope.toolRunId } : {}),
      ...(envelope.payloadRef ? { payloadRef: envelope.payloadRef } : {}),
      ...(envelope.edgeId ? { edgeId: envelope.edgeId } : {}),
      ...(typeof (envelope.meta as { durationMs?: unknown } | undefined)?.durationMs === 'number'
        ? { durationMs: (envelope.meta as { durationMs: number }).durationMs }
        : {}),
      ...(typeof (envelope.meta as { errorClass?: unknown } | undefined)?.errorClass === 'string'
        ? { errorClass: (envelope.meta as { errorClass: string }).errorClass }
        : {}),
    }));
    return {
      id: record.id,
      runId: record.runId,
      organizationId: record.organizationId,
      workflowVersionId: record.workflowVersionId,
      startedAt: record.startedAt,
      endedAt: record.endedAt,
      status: record.status,
      events: summaries,
      cost: record.cost,
      ...(record.error ? { error: record.error } : {}),
    };
  }
}
