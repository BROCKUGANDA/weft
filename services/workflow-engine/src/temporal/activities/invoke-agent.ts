/**
 * "Invoke agent" activity — the only place model work may happen relative to a
 * run. The orchestration layer (workflow definition) never calls a model; it
 * calls this activity, which forwards to the agent runtime over HTTP.
 */

import { activitySignal, type AgentInvocationResult, type AgentRuntimeClientLike } from './common.js';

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
    // AbortSignal never crosses the activity boundary from the workflow;
    // derive it from the Temporal activity context instead.
    return deps.agentRuntimeClient.invokeAgent({
      ...request,
      signal: request.signal ?? activitySignal(),
    });
  };
}
