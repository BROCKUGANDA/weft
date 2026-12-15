/**
 * Frame codec — parses client frames and serializes server frames with the
 * exact zod schemas from `@weft/event-protocol`. Invalid frames never reach
 * the subscription layer; they produce an error envelope instead.
 */

import { clientFrameSchema, serverFrameSchema } from '@weft/event-protocol';
import type { ClientFrame, ServerFrame } from '@weft/event-protocol';

export function parseClientFrame(raw: unknown): ClientFrame | undefined {
  const result = clientFrameSchema.safeParse(raw);
  return result.success ? result.data : undefined;
}

export function serializeServerFrame(frame: ServerFrame): string {
  // Validate on the way out too: a malformed frame must never reach a client.
  return JSON.stringify(serverFrameSchema.parse(frame));
}

export function errorFrame(code: string, message: string, retryable: boolean): ServerFrame {
  return { kind: 'error', code, message, retryable };
}

export function eventsFrame(events: import('@weft/event-protocol').EventEnvelope[]): ServerFrame {
  return { kind: 'events', events };
}

export function ackFrame(runId: string, sequence: number): ServerFrame {
  return { kind: 'ack', runId, sequence };
}

export function pingFrame(at: string = new Date().toISOString()): ServerFrame {
  return { kind: 'ping', at };
}

export function pongFrame(at: string = new Date().toISOString()): ServerFrame {
  return { kind: 'pong', at };
}
