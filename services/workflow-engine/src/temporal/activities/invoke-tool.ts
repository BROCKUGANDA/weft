/**
 * "Invoke tool" activity — forwards to the connector runtime's typed tool
 * executor, which enforces permissions, risk, sandbox egress, timeouts, rate
 * limits and output validation. Errors are normalized into the platform error
 * taxonomy with a retryable flag and an error class.
 */

import { makeId } from '@weft/shared-types';
import { ulid } from '../../ids.ts';
import { classifyActivityError } from './common.ts';
import type { ToolExecutionResult, ToolExecutorLike } from './common.ts';

export function createInvokeToolActivity(deps: { toolExecutor: ToolExecutorLike }) {
  return async (request: {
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
  }): Promise<ToolExecutionResult> => {
    try {
      return await deps.toolExecutor.execute(request);
    } catch (error) {
      return {
        output: undefined,
        toolRunId: makeId('toolRun', ulid()),
        durationMs: 0,
        error: classifyActivityError(error),
      };
    }
  };
}
