import { createHash } from 'node:crypto';
import { makeId } from '@weft/shared-types';
import type { PayloadReference } from '@weft/shared-types';
import type { EventEnvelope } from '@weft/event-protocol';
import { ulid } from '../../ids.ts';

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

export function classifyActivityError(error: unknown): ActivityFailure {
  if (error instanceof Error) {
    const message = error.message;
    if (/timeout|timed out/i.test(message)) {
      return { code: 'WEFT-TOOL-003', message, retryable: true, errorClass: 'provider_timeout' };
    }
    if (/rate limit/i.test(message)) {
      return { code: 'WEFT-CONN-001', message, retryable: true, errorClass: 'rate_limited' };
    }
    return { code: 'WEFT-TOOL-002', message, retryable: true, errorClass: 'tool_failure' };
  }
  return { code: 'WEFT-TOOL-002', message: String(error), retryable: true, errorClass: 'tool_failure' };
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
