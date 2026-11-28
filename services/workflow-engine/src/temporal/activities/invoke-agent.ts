/**
 * "Invoke agent" activity — the only place model work may happen relative to a
 * run. The orchestration layer (workflow definition) never calls a model; it
 * calls this activity, which forwards to the agent runtime over HTTP.
 */

import type { AgentInvocationResult, AgentRuntimeClientLike } from './common.ts';

export function createInvokeAgentActivity(deps: { agentRuntimeClient: AgentRuntimeClientLike }) {
  return async (request: {
    agentVersionId: string;
    agentId?: string;
    nodeId: string;
    runId: string;
    input: unknown;
    timeoutMs?: number;
    signal?: AbortSignal;
  }): Promise<AgentInvocationResult> => {
    return deps.agentRuntimeClient.invokeAgent(request);
  };
}
