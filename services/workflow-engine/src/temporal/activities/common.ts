import { createHash } from 'node:crypto';
import { Context } from '@temporalio/activity';
import { makeId } from '@weft/shared-types';
import type { PayloadReference } from '@weft/shared-types';
import type { EventEnvelope } from '@weft/event-protocol';
import { ulid } from '../../ids.js';

// ---------------------------------------------------------------------------
// Shared structural interfaces (wired to connector-runtime / agent-runtime)
// ---------------------------------------------------------------------------

export interface ActivityFailure {
  code: string;
  message: string;
  retryable: boolean;
  errorClass?: string;
}

export interface AgentInvocationResult {
  output: unknown;
  agentRunId?: string;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
  error?: ActivityFailure;
}

export interface AgentRuntimeClientLike {
  invokeAgent(request: {
    agentVersionId: string;
    agentId?: string;
    nodeId: string;
    runId: string;
    input: unknown;
    timeoutMs?: number;
    signal?: AbortSignal;
  }): Promise<AgentInvocationResult>;
}

export interface ToolExecutionResult {
  output: unknown;
  toolRunId: string;
  durationMs: number;
  costUsd?: number;
  error?: ActivityFailure;
}

export interface ToolExecutorLike {
  execute(request: {
    toolId: string;
    connectorId?: string;
    input: unknown;
    runId: string;
    nodeId: string;
    organizationId: string;
    workspaceId: string;
    correlationId: string;
    timeoutMs?: number;
    signal?: AbortSignal;
  }): Promise<ToolExecutionResult>;
}

/** Temporal activity cancellation signal, or undefined outside an activity. */
export function activitySignal(): AbortSignal | undefined {
  try {
    return Context.current().cancellationSignal;
  } catch {
    return undefined;
  }
}

const ERROR_CLASS_BY_CODE: Record<string, string> = {
  'WEFT-TOOL-003': 'tool_failure',
  'WEFT-MODEL-001': 'provider_timeout',
  'WEFT-MODEL-002': 'rate_limited',
  'WEFT-PERM-001': 'permission_denied',
};

export function classifyActivityError(error: unknown): ActivityFailure {
  // Canonical code wins when the error carries one (connector-runtime and
  // core-api errors do); otherwise fall back to a narrow substring map.
  const coded = error as { code?: unknown; retryable?: unknown } | null;
  if (coded && typeof coded === 'object' && typeof coded.code === 'string' && coded.code.startsWith('WEFT-')) {
    const code = coded.code;
    return {
      code,
      message: error instanceof Error ? error.message : String(error),
      retryable: typeof coded.retryable === 'boolean' ? coded.retryable : true,
      errorClass: ERROR_CLASS_BY_CODE[code] ?? 'tool_failure',
    };
  }
  if (error instanceof Error) {
    const message = error.message;
    if (/timeout|timed out/i.test(message)) {
      return { code: 'WEFT-TOOL-003', message, retryable: true, errorClass: 'provider_timeout' };
    }
    if (/rate limit/i.test(message)) {
      return { code: 'WEFT-MODEL-002', message, retryable: true, errorClass: 'rate_limited' };
    }
    if (/permission|denied|not allowed/i.test(message)) {
      return { code: 'WEFT-PERM-001', message, retryable: false, errorClass: 'permission_denied' };
    }
    return { code: 'WEFT-TOOL-003', message, retryable: true, errorClass: 'tool_failure' };
  }
  return { code: 'WEFT-TOOL-003', message: String(error), retryable: true, errorClass: 'tool_failure' };
}

// ---------------------------------------------------------------------------
// Approval records (structural view over core-api's ApprovalRequest)
// ---------------------------------------------------------------------------

export interface ApprovalRecordLike {
  id: string;
  state: 'pending' | 'approved' | 'rejected' | 'expired' | 'cancelled';
  approvals: Array<{
    approverId: string;
    approverRole: string;
    decision: 'approved' | 'rejected';
    at: string;
    operationFingerprint: string;
  }>;
}

export interface ApprovalStoreLike {
  get(approvalId: string): Promise<ApprovalRecordLike | undefined>;
}

export interface ApprovalWaitOutcome {
  decision: 'approved' | 'rejected' | 'expired';
  approvals: ApprovalRecordLike['approvals'];
}
