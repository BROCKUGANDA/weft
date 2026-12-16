/**
 * Append-only, per-run event log with a monotonic sequence.
 *
 * Envelopes are created exactly in the shape `@weft/event-protocol` defines and
 * validated at emission time — an invalid envelope can never leave the engine.
 * Gap detection reuses the protocol's own `findSequenceGap` so the engine, the
 * gateway and the clients reason about sequence health identically.
 */

import {
  EVENT_SCHEMA_VERSION,
  eventEnvelopeSchema,
  findSequenceGap,
} from '@weft/event-protocol';
import type { EventEnvelope, WeftEventType } from '@weft/event-protocol';
import { newEventId, ulid } from '../ids.js';

export interface EventSink {
  append(envelope: EventEnvelope): Promise<void>;
}

export interface RunEventLogBase {
  organizationId: string;
  workspaceId?: string;
  workflowId?: string;
  workflowVersionId?: string;
  runId?: string;
  correlationId: string;
}

export interface EmitFields {
  nodeId?: string;
  edgeId?: string;
  agentRunId?: string;
  toolRunId?: string;
  payloadRef?: string;
  meta?: Record<string, unknown>;
}

export type EventIdFactory = (sequence: number) => string;

export class RunEventLog {
  private sequence = 0;
  private readonly events: EventEnvelope[] = [];
  private readonly base: RunEventLogBase;
  private readonly sink?: EventSink;
  private readonly eventIdFactory: EventIdFactory;

  constructor(
    base: RunEventLogBase,
    sink?: EventSink,
    eventIdFactory: EventIdFactory = () => newEventId(),
    initialSequence = 0,
  ) {
    this.base = base;
    this.sink = sink;
    this.eventIdFactory = eventIdFactory;
    // Rehydrated executions continue numbering from the checkpoint's last
    // sequence so (run_id, seq) uniqueness holds across restarts.
    this.sequence = initialSequence;
  }

  get lastSequence(): number {
    return this.sequence;
  }

  get size(): number {
    return this.events.length;
  }

  async emit(type: WeftEventType, fields: EmitFields = {}): Promise<EventEnvelope> {
    this.sequence += 1;
    const candidate: EventEnvelope = {
      eventId: this.eventIdFactory(this.sequence),
      schemaVersion: EVENT_SCHEMA_VERSION,
      type,
      sequence: this.sequence,
      occurredAt: new Date().toISOString(),
      organizationId: this.base.organizationId,
      workspaceId: this.base.workspaceId,
      workflowId: this.base.workflowId,
      workflowVersionId: this.base.workflowVersionId,
      runId: this.base.runId,
      correlationId: this.base.correlationId,
      nodeId: fields.nodeId,
      edgeId: fields.edgeId,
      agentRunId: fields.agentRunId,
      toolRunId: fields.toolRunId,
      payloadRef: fields.payloadRef,
      meta: fields.meta,
    };
    const envelope = eventEnvelopeSchema.parse(candidate) as EventEnvelope;
    this.events.push(envelope);
    if (this.sink) {
      await this.sink.append(envelope);
    }
    return envelope;
  }

  all(): readonly EventEnvelope[] {
    return this.events;
  }

  since(afterSequence: number): EventEnvelope[] {
    return this.events.filter((event) => event.sequence > afterSequence);
  }

  find(eventId: string): EventEnvelope | undefined {
    return this.events.find((event) => event.eventId === eventId);
  }

  /**
   * Proves this log is gap-free and duplicate-free. The engine only ever
   * appends locally-produced events, so a failure here is an engine bug, not
   * a client condition — still, the check reuses the protocol primitive so the
   * invariant is defined in exactly one place.
   */
  assertContinuous(): { missing: number[]; duplicates: number[] } {
    const { missing, duplicates } = findSequenceGap(this.events.map((event) => event.sequence));
    if (missing.length > 0 || duplicates.length > 0) {
      throw new Error(
        `Event log invariant violated: missing=${JSON.stringify(missing)} duplicates=${JSON.stringify(duplicates)}`,
      );
    }
    return { missing, duplicates };
  }

  /**
   * Ingest-side gap detection over externally received sequences (protocol
   * parity with the gateway and the clients).
   */
  static detectGaps(received: number[]): { missing: number[]; duplicates: number[] } {
    return findSequenceGap(received);
  }
}

/** Convenience helper for tests and hosts that need ad-hoc envelope ids. */
export function syntheticEventId(): string {
  return `evt_${ulid()}`;
}
