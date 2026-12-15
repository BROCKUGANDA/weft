/**
 * "Verify output" activity — delegates verification to a verifier agent in the
 * agent runtime against the gate's explicit criteria list. A failed
 * verification is never silently converted into success.
 */

import { activitySignal, classifyActivityError } from './common.js';
import type { AgentRuntimeClientLike, ActivityFailure } from './common.js';

export interface VerificationResult {
  passed: boolean;
  findings: string[];
  costUsd?: number;
  tokens?: number;
  error?: ActivityFailure;
}

export function createVerifyOutputActivity(deps: { agentRuntimeClient: AgentRuntimeClientLike }) {
  return async (request: {
    verifierAgentVersionId?: string;
    criteria: string[];
    payload: unknown;
    runId: string;
    nodeId: string;
    timeoutMs?: number;
    signal?: AbortSignal;
  }): Promise<VerificationResult> => {
    try {
      const response = await deps.agentRuntimeClient.invokeAgent({
        agentVersionId: request.verifierAgentVersionId ?? '',
        nodeId: request.nodeId,
        runId: request.runId,
        input: { verify: true, criteria: request.criteria, payload: request.payload },
        timeoutMs: request.timeoutMs,
        signal: request.signal ?? activitySignal(),
      });
      if (response.error) {
        return { passed: false, findings: [response.error.message], error: response.error };
      }
      return {
        passed: response.output === true || response.output === 'passed',
        findings: [],
        costUsd: response.costUsd,
        tokens: response.promptTokens + response.completionTokens,
      };
    } catch (error) {
      const failure = classifyActivityError(error);
      return { passed: false, findings: [failure.message], error: failure };
    }
  };
}
