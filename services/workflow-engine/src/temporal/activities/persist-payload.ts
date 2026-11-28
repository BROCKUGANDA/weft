/**
 * "Persist payload" activity — stores the (redacted) payload of a node or the
 * final run result and returns a payload reference id. Payloads are referenced
 * by id everywhere else; bodies are never inlined into events.
 */

import { createHash } from 'node:crypto';
import { makeId } from '@weft/shared-types';
import type { PayloadReference, PayloadReferenceId } from '@weft/shared-types';
import { ulid } from '../../ids.ts';

export interface PayloadStoreLike {
  put(reference: PayloadReference, value: unknown): Promise<void>;
}

/** Replaces every configured secret occurrence in a deep structure. */
export function redactValue(value: unknown, secrets: string[]): unknown {
  if (secrets.length === 0) return value;
  const redactString = (text: string): string => {
    let output = text;
    for (const secret of secrets) {
      if (secret.length === 0) continue;
      output = output.split(secret).join('[redacted]');
    }
    return output;
  };
  if (typeof value === 'string') return redactString(value);
  if (Array.isArray(value)) return value.map((entry) => redactValue(entry, secrets));
  if (value !== null && typeof value === 'object') {
    const clone: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      clone[key] = redactValue(entry, secrets);
    }
    return clone;
  }
  return value;
}

export function createPersistPayloadActivity(deps: {
  payloadStore?: PayloadStoreLike;
  secretKeys?: string[];
}) {
  return async (request: {
    organizationId: string;
    runId: string;
    nodeId: string;
    value: unknown;
  }): Promise<{ payloadRef: string }> => {
    const secrets = deps.secretKeys ?? [];
    const redacted = redactValue(request.value, secrets);
    const serialized = JSON.stringify(redacted);
    const reference: PayloadReference = {
      id: makeId('payloadReference', ulid()) as unknown as PayloadReferenceId,
      organizationId: request.organizationId as never,
      runId: request.runId as never,
      storageKey: `runs/${request.runId}/${request.nodeId}/${ulid()}`,
      contentType: 'application/json',
      byteSize: serialized.length,
      redacted: secrets.length > 0,
      sha256: createHash('sha256').update(serialized).digest('hex'),
      createdAt: new Date().toISOString(),
    };
    if (deps.payloadStore) {
      await deps.payloadStore.put(reference, redacted);
    }
    return { payloadRef: reference.id };
  };
}
