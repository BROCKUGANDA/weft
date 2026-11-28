/**
 * Identifier utilities for the workflow engine.
 *
 * The canonical `makeId` from `@weft/shared-types` is the only way identifiers
 * are minted; this module supplies the ULID-shaped suffixes and a deterministic
 * variant used inside Temporal workflows (workflow code must never consume
 * randomness, otherwise replay diverges).
 */

import { randomBytes } from 'node:crypto';
import { ID_PREFIXES } from '@weft/shared-types';
import type {
  ApprovalId,
  AgentRunId,
  CorrelationId,
  EventId,
  OrganizationId,
  PayloadReferenceId,
  ToolRunId,
  TraceRecordId,
  WorkflowRunId,
} from '@weft/shared-types';

const ULID_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/**
 * Mints a canonical id from the prefix map. The workspace's `makeId` uses the
 * enum *key* as the prefix, which does not match the documented `wfv_`-style
 * vocabulary, so the engine composes `ID_PREFIXES` itself; the shape and
 * source of truth remain the shared package.
 */
function mint<K extends keyof typeof ID_PREFIXES>(kind: K, suffix: string): string {
  return `${ID_PREFIXES[kind]}_${suffix}`;
}

function branded<K>(kind: keyof typeof ID_PREFIXES, suffix: string): K {
  return mint(kind, suffix) as unknown as K;
}

/** Time-prefixed, random-suffixed ULID (crockford base32, 26 chars). */
export function ulid(now: number = Date.now()): string {
  let remaining = Math.max(0, Math.floor(now));
  let timestampPart = '';
  for (let i = 0; i < 10; i += 1) {
    timestampPart = ULID_ALPHABET[remaining % 32]! + timestampPart;
    remaining = Math.floor(remaining / 32);
  }
  const bytes = randomBytes(16);
  let randomnessPart = '';
  for (let i = 0; i < 16; i += 1) {
    randomnessPart += ULID_ALPHABET[bytes[i]! & 31]!;
  }
  return timestampPart + randomnessPart;
}

/** FNV-1a over two lanes; stable across processes, no crypto needed. */
export function stableHash(input: string): string {
  let forward = 0x811c9dc5;
  let backward = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    forward ^= input.charCodeAt(i);
    forward = Math.imul(forward, 0x01000193) >>> 0;
  }
  for (let i = input.length - 1; i >= 0; i -= 1) {
    backward ^= input.charCodeAt(i);
    backward = Math.imul(backward, 0x01000193) >>> 0;
  }
  return (
    forward.toString(16).padStart(8, '0') + backward.toString(16).padStart(8, '0')
  );
}

/** Deterministic ULID derived purely from `seed` — safe inside workflows. */export function deterministicUlid(seed: string): string {
  let hashInput = seed;
  let output = '';
  while (output.length < 26) {
    const digest = stableHash(hashInput);
    for (const character of digest) {
      const value = parseInt(character, 16);
      output += ULID_ALPHABET[value % 32]!;
      if (output.length === 26) break;
    }
    hashInput = `${seed}:${digest}`;
  }
  return output;
}

/** Deterministic id factory handed to the executor inside Temporal workflows. */
export interface DeterministicIds {
  agentRunId(seed: string): AgentRunId;
  toolRunId(seed: string): ToolRunId;
  approvalId(seed: string): ApprovalId;
  payloadRef(seed: string): PayloadReferenceId;
  checkpointId(seed: string): string;
  traceId(seed: string): TraceRecordId;
}

export const deterministicIdFactory: DeterministicIds = {
  agentRunId: (seed) => branded<AgentRunId>('agentRun', deterministicUlid(`agentRun:${seed}`)),
  toolRunId: (seed) => branded<ToolRunId>('toolRun', deterministicUlid(`toolRun:${seed}`)),
  approvalId: (seed) => branded<ApprovalId>('approval', deterministicUlid(`approval:${seed}`)),
  payloadRef: (seed) => branded<PayloadReferenceId>('payloadReference', deterministicUlid(`payload:${seed}`)),
  checkpointId: (seed) => `cp_${deterministicUlid(`checkpoint:${seed}`)}`,
  traceId: (seed) => branded<TraceRecordId>('traceRecord', deterministicUlid(`trace:${seed}`)),
};

/** Random id factory for the in-memory runner (and every other non-workflow context). */
export const randomIdFactory: DeterministicIds = {
  agentRunId: () => branded<AgentRunId>('agentRun', ulid()),
  toolRunId: () => branded<ToolRunId>('toolRun', ulid()),
  approvalId: () => branded<ApprovalId>('approval', ulid()),
  payloadRef: () => branded<PayloadReferenceId>('payloadReference', ulid()),
  checkpointId: () => `cp_${ulid()}`,
  traceId: () => branded<TraceRecordId>('traceRecord', ulid()),
};

export function newWorkflowRunId(): WorkflowRunId {
  return branded<WorkflowRunId>('workflowRun', ulid());
}

export function newEventId(): EventId {
  return branded<EventId>('event', ulid());
}

export function newCorrelationId(): CorrelationId {
  return branded<CorrelationId>('request', ulid());
}

export function newOrganizationId(): OrganizationId {
  return branded<OrganizationId>('organization', ulid());
}
