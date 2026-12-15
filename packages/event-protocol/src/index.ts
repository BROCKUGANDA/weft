/**
 * WEFT execution event protocol.
 *
 * Every state change in the platform is expressed as an immutable, sequenced
 * event. The spatial client renders these events; it never invents activity.
 *
 * Rules enforced here:
 *  - every event carries `schemaVersion`, `sequence`, `correlationId`
 *  - sequences are strictly increasing per run
 *  - payloads are referenced by id, never inlined, except for small metadata
 *  - reconnection uses `lastAcknowledgedSequence`
 */

import { z } from 'zod';

export const EVENT_SCHEMA_VERSION = 1;

export const EVENT_TYPES = [
  'run.created',
  'run.started',
  'run.planning',
  'run.paused',
  'run.resumed',
  'run.completed',
  'run.failed',
  'run.cancelled',
  'run.expired',
  'agent.started',
  'agent.progress',
  'agent.completed',
  'agent.failed',
  'agent.cancelled',
  'tool.started',
  'tool.completed',
  'tool.failed',
  'tool.retry',
  'approval.requested',
  'approval.completed',
  'node.entered',
  'node.exited',
  'node.skipped',
  'edge.traversed',
  'payload.created',
  'trace.created',
  'budget.warning',
  'budget.exceeded',
  'policy.blocked',
  'connector.state_changed',
  'sync.conflict',
] as const;

export type WeftEventType = (typeof EVENT_TYPES)[number];

export const eventEnvelopeSchema = z.object({
  eventId: z.string().min(1),
  schemaVersion: z.literal(EVENT_SCHEMA_VERSION),
  type: z.enum(EVENT_TYPES),
  sequence: z.number().int().nonnegative(),
  occurredAt: z.string().datetime(),
  organizationId: z.string().min(1),
  workspaceId: z.string().optional(),
  workflowId: z.string().optional(),
  workflowVersionId: z.string().optional(),
  runId: z.string().optional(),
  agentRunId: z.string().optional(),
  toolRunId: z.string().optional(),
  nodeId: z.string().optional(),
  edgeId: z.string().optional(),
  correlationId: z.string().min(1),
  /** Reference to the payload store; the body is fetched separately. */
  payloadRef: z.string().optional(),
  /** Small, non-sensitive metadata that is safe to inline. */
  meta: z.record(z.unknown()).optional(),
});

export type EventEnvelope = z.infer<typeof eventEnvelopeSchema>;

export const clientFrameSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('subscribe'),
    runIds: z.array(z.string()).optional(),
    workspaceIds: z.array(z.string()).optional(),
    lastAcknowledgedSequence: z.number().int().nonnegative().optional(),
    resumeToken: z.string().optional(),
  }),
  z.object({ kind: z.literal('ack'), runId: z.string(), sequence: z.number().int().nonnegative() }),
  z.object({ kind: z.literal('ping'), at: z.string().datetime() }),
  z.object({ kind: z.literal('pong'), at: z.string().datetime() }),
]);

export type ClientFrame = z.infer<typeof clientFrameSchema>;

export const serverFrameSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('events'), events: z.array(eventEnvelopeSchema) }),
  z.object({ kind: z.literal('ack'), runId: z.string(), sequence: z.number().int().nonnegative() }),
  z.object({ kind: z.literal('error'), code: z.string(), message: z.string(), retryable: z.boolean() }),
  z.object({ kind: z.literal('ping'), at: z.string().datetime() }),
  z.object({ kind: z.literal('pong'), at: z.string().datetime() }),
]);

export type ServerFrame = z.infer<typeof serverFrameSchema>;

/**
 * Sequence ordering guard. Used by both the gateway and the client so that
 * out-of-order or duplicated frames are detected identically on both sides.
 */
export function isNextSequence(previous: number | undefined, next: number): boolean {
  return previous === undefined ? true : next === previous + 1;
}

export function findSequenceGap(
  received: number[],
): { missing: number[]; duplicates: number[] } {
  const sorted = [...received].sort((a, b) => a - b);
  const missing: number[] = [];
  const duplicates: number[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const previous = sorted[i - 1]!;
    const current = sorted[i]!;
    const delta = current - previous;
    if (delta === 0) duplicates.push(current);
    else if (delta > 1) {
      for (let s = previous + 1; s < current; s++) missing.push(s);
    }
  }
  return { missing, duplicates };
}

/** Event classes the spatial client uses to drive visual state changes. */
export const VISUAL_BINDINGS: Record<
  WeftEventType,
  { visualState?: string; filament?: 'control' | 'data' | 'approval' | 'error' | 'retry' | 'result' } | undefined
> = {
  'run.created': { filament: 'control' },
  'run.started': { filament: 'control' },
  'run.planning': { filament: 'control' },
  'run.paused': { filament: 'control' },
  'run.resumed': { filament: 'control' },
  'run.completed': { filament: 'result' },
  'run.failed': { filament: 'error' },
  'run.cancelled': { filament: 'control' },
  'run.expired': { filament: 'error' },
  'agent.started': { visualState: 'preparing' },
  'agent.progress': { visualState: 'thinking' },
  'agent.completed': { visualState: 'success' },
  'agent.failed': { visualState: 'failure' },
  'agent.cancelled': { visualState: 'cancelled' },
  'tool.started': { visualState: 'tool_execution' },
  'tool.completed': { visualState: 'success' },
  'tool.failed': { visualState: 'failure' },
  'tool.retry': { visualState: 'warning' },
  'approval.requested': { filament: 'approval' },
  'approval.completed': { filament: 'approval' },
  'node.entered': { visualState: 'thinking' },
  'node.exited': { visualState: 'success' },
  'node.skipped': undefined,
  'edge.traversed': { filament: 'data' },
  'payload.created': undefined,
  'trace.created': undefined,
  'budget.warning': { visualState: 'warning' },
  'budget.exceeded': { visualState: 'failure' },
  'policy.blocked': { filament: 'error' },
  'connector.state_changed': undefined,
  'sync.conflict': undefined,
};
