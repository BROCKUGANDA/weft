/**
 * Policy guard — the single gate in front of every consequential step.
 *
 * Checks, in order: emergency stop, tool allow/deny lists, execution level,
 * risk ceiling, and level-bound approval requirements. The guard never
 * approves anything itself; it either allows, requires a human approval
 * (which the executor then obtains through the approval flow), or throws.
 */

import {
  EXECUTION_LEVEL_RANK,
  EXECUTION_LEVELS,
  RISK_CLASSIFICATIONS,
  executionLevelAllows,
} from '@weft/shared-types';
import type { ErrorCode, ExecutionLevel, RiskClassification } from '@weft/shared-types';
import type { PolicyDecision, PolicySnapshot, StepRequest } from '../types.js';

export class PolicyViolationError extends Error {
  readonly code: ErrorCode;
  readonly retryable: boolean;
  readonly nodeId?: string;

  constructor(code: ErrorCode, message: string, options?: { retryable?: boolean; nodeId?: string }) {
    super(message);
    this.name = 'PolicyViolationError';
    this.code = code;
    this.retryable = options?.retryable ?? false;
    this.nodeId = options?.nodeId;
  }
}

export function riskWithinCeiling(granted: RiskClassification, requested: RiskClassification): boolean {
  return RISK_CLASSIFICATIONS.indexOf(requested) <= RISK_CLASSIFICATIONS.indexOf(granted);
}

function isExecutionLevel(value: unknown): value is ExecutionLevel {
  return typeof value === 'string' && (EXECUTION_LEVELS as readonly string[]).includes(value);
}

export class PolicyGuard {
  private readonly snapshot: (request: StepRequest) => PolicySnapshot | Promise<PolicySnapshot>;

  constructor(snapshot: (request: StepRequest) => PolicySnapshot | Promise<PolicySnapshot>) {
    this.snapshot = snapshot;
  }

  async authorize(request: StepRequest): Promise<PolicyDecision> {
    const policy = await this.snapshot(request);

    if (policy.emergencyStop.active) {
      throw new PolicyViolationError(
        'WEFT-POLICY-002',
        `Emergency stop is active${policy.emergencyStop.reason ? `: ${policy.emergencyStop.reason}` : ''}`,
        { nodeId: request.nodeId },
      );
    }

    if (request.toolId) {
      if (policy.deniedToolIds.includes(request.toolId)) {
        throw new PolicyViolationError('WEFT-PERM-001', `Tool ${request.toolId} is denied by policy`, {
          nodeId: request.nodeId,
        });
      }
      // Empty allowlist denies TOOL nodes (agent/thinking nodes unaffected):
      // tools execute only when policy explicitly names them.
      if (!policy.allowedToolIds.includes(request.toolId)) {
        throw new PolicyViolationError(
          'WEFT-PERM-001',
          `Tool ${request.toolId} is not in the policy allow list`,
          { nodeId: request.nodeId },
        );
      }
    }

    const requestedLevel: ExecutionLevel = isExecutionLevel(request.requestedLevel)
      ? request.requestedLevel
      : 'observe';
    if (!executionLevelAllows(policy.defaultExecutionLevel, requestedLevel)) {
      throw new PolicyViolationError(
        'WEFT-PERM-002',
        `Execution level ${requestedLevel} exceeds granted level ${policy.defaultExecutionLevel}`,
        { nodeId: request.nodeId },
      );
    }

    if (request.risk && policy.maxRisk && !riskWithinCeiling(policy.maxRisk, request.risk)) {
      throw new PolicyViolationError(
        'WEFT-POLICY-001',
        `Risk ${request.risk} exceeds the policy ceiling ${policy.maxRisk}`,
        { nodeId: request.nodeId },
      );
    }

    if (policy.requireApprovalForLevel[requestedLevel] === true) {
      return {
        allowed: true,
        requiresApproval: true,
        reason: `Execution level ${requestedLevel} requires human approval`,
      };
    }

    return { allowed: true, requiresApproval: false };
  }
}

export function defaultPolicySnapshot(overrides: Partial<PolicySnapshot> = {}): PolicySnapshot {
  return {
    emergencyStop: { active: false },
    defaultExecutionLevel: 'observe',
    allowedToolIds: [],
    deniedToolIds: [],
    requireApprovalForLevel: {},
    budget: { perRunUsd: 100, dailyUsd: 1000, monthlyUsd: 10000 },
    ...overrides,
  };
}

export function executionLevelRank(level: ExecutionLevel): number {
  return EXECUTION_LEVEL_RANK[level];
}
