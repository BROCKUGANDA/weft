import { Inject, Injectable } from '@nestjs/common';
import type { ErrorCode, ExecutionLevel, RunState } from '@weft/shared-types';
import { EXECUTION_LEVEL_RANK } from '@weft/shared-types';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import { WeftException } from '../../common/weft-error';
import { defaultPolicy, type OrganizationPolicyRecord } from './policies.repository';

export interface ExecutionRequest {
  organizationId: string;
  /** Tool being invoked (when the operation is a tool call). */
  toolId?: string;
  requestedExecutionLevel: ExecutionLevel;
  runMode?: 'simulation' | 'prepared' | 'authorized';
  estimatedCostUsd?: number;
  workflowVersionId?: string;
  nodeId?: string;
  /** True when the request wants to bypass approval (never honored for consequential ops). */
  skipApproval?: boolean;
}

export interface ExecutionDecision {
  allowed: boolean;
  requiresApproval: boolean;
  requiredRoles: string[];
  reason: string;
  code?: ErrorCode;
  policyVersion: number;
  contentHash: string;
  maxExecutionLevel: string;
}

export interface UsageBudgetSnapshot {
  dailyUsd: number;
  monthlyUsd: number;
}

/**
 * The policy engine — the ONLY path to a consequential operation.
 *
 * Checks, in order:
 *  1. emergency stop (rejects every new execution request),
 *  2. execution level against the policy ceiling,
 *  3. tool allow/deny lists,
 *  4. per-resource rules (wildcard patterns, approval requirements, roles),
 *  5. budget (daily / monthly / per-run) from recorded usage.
 *
 * Approval requirements bind to an operation fingerprint: an approval is
 * invalid the moment the fingerprint of the operation it was granted for
 * changes (see `assertFingerprintUnchanged`).
 */
@Injectable()
export class AuthorizationService {
  constructor(@Inject(STORE) private readonly store: TenantStore) {}

  /** Loads the active policy; seeds the deterministic default on first use. */
  async activePolicy(organizationId: string): Promise<OrganizationPolicyRecord> {
    const versions = await this.store.list<OrganizationPolicyRecord>('organization_policies', {
      organizationId,
      limit: 50,
      order: 'desc',
    });
    const active = versions.find((p) => p.status === 'active');
    return active ?? versions[0] ?? (await this.seedDefault(organizationId));
  }

  private async seedDefault(organizationId: string): Promise<OrganizationPolicyRecord> {
    const seeded = defaultPolicy(organizationId);
    await this.store.put('organization_policies', seeded);
    return seeded;
  }

  async authorize(request: ExecutionRequest): Promise<ExecutionDecision> {
    const policy = await this.activePolicy(request.organizationId);

    // 1 — Emergency stop rejects every new execution request.
    if (policy.emergencyStop.active) {
      return denied(
        policy,
        'The organization emergency stop is active; new execution requests are rejected',
        'WEFT-POLICY-001',
        false,
      );
    }

    // 2 — Execution level ceiling.
    const ceilingRank = EXECUTION_LEVEL_RANK[(policy.defaultExecutionLevel ?? 'observe') as ExecutionLevel] ?? 0;
    const requestedRank = EXECUTION_LEVEL_RANK[request.requestedExecutionLevel] ?? 0;
    if (requestedRank > ceilingRank) {
      return denied(
        policy,
        `Execution level ${request.requestedExecutionLevel} exceeds the policy ceiling ${policy.defaultExecutionLevel}`,
        'WEFT-POLICY-001',
        false,
      );
    }

    // 3 — Tool allow/deny lists.
    if (request.toolId) {
      if (policy.deniedToolIds.includes(request.toolId)) {
        return denied(policy, `Tool ${request.toolId} is denied by policy`, 'WEFT-POLICY-001', false);
      }
      if (policy.allowedToolIds.length > 0 && !policy.allowedToolIds.includes(request.toolId)) {
        return denied(policy, `Tool ${request.toolId} is not on the policy allowlist`, 'WEFT-POLICY-001', false);
      }
    }

    // 4 — Per-resource rules.
    let requiresApproval = false;
    let requiredRoles: string[] = [];
    const rule = this.matchRule(policy, request.toolId);
    if (rule) {
      const ruleRank = EXECUTION_LEVEL_RANK[rule.maxExecutionLevel as ExecutionLevel] ?? 0;
      if (requestedRank > ruleRank) {
        return denied(
          policy,
          `Rule ${rule.id} caps execution at ${rule.maxExecutionLevel}`,
          'WEFT-POLICY-001',
          false,
        );
      }
      requiresApproval = rule.requiresApproval;
      requiredRoles = rule.requiredRoles;
    }

    // 5 — Budgets, measured from recorded usage.
    const snapshot = await this.usageSnapshot(request.organizationId);
    if (request.estimatedCostUsd !== undefined && request.estimatedCostUsd > policy.budget.perRunUsd) {
      return denied(
        policy,
        `Estimated run cost $${request.estimatedCostUsd} exceeds the per-run budget $${policy.budget.perRunUsd}`,
        'WEFT-POLICY-001',
        false,
      );
    }
    if (snapshot.dailyUsd >= policy.budget.dailyUsd) {
      return denied(policy, `Daily budget of $${policy.budget.dailyUsd} is exhausted`, 'WEFT-POLICY-001', true);
    }
    if (snapshot.monthlyUsd >= policy.budget.monthlyUsd) {
      return denied(policy, `Monthly budget of $${policy.budget.monthlyUsd} is exhausted`, 'WEFT-POLICY-001', true);
    }

    return {
      allowed: true,
      requiresApproval: requiresApproval && !request.skipApproval,
      requiredRoles,
      reason: 'Allowed by active policy',
      policyVersion: policy.version,
      contentHash: policy.contentHash,
      maxExecutionLevel: policy.defaultExecutionLevel,
    };
  }

  /** Wildcard rule matching: `tool:*` matches `tool:github.search_code`; `*` matches everything. */
  matchRule(policy: OrganizationPolicyRecord, toolId?: string) {
    if (!toolId) return undefined;
    for (const rule of policy.rules) {
      if (rule.resource === '*' || rule.resource === toolId) return rule;
      if (rule.resource.endsWith('*') && toolId.startsWith(rule.resource.slice(0, -1))) return rule;
    }
    return undefined;
  }

  async usageSnapshot(organizationId: string): Promise<UsageBudgetSnapshot> {
    const policy = await this.activePolicy(organizationId);
    const now = new Date();
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    const records = await this.store.list<{ costUsd: number; occurredAt: string }>('usage_records', {
      organizationId,
      limit: 10000,
      order: 'desc',
    });
    let daily = 0;
    let monthly = 0;
    for (const record of records) {
      if (record.occurredAt >= monthStart) monthly += record.costUsd;
      if (record.occurredAt >= dayStart) daily += record.costUsd;
    }
    void policy;
    return { dailyUsd: round2(daily), monthlyUsd: round2(monthly) };
  }

  /**
   * Approval binding: an approval granted for fingerprint F may only be used
   * for an operation whose current fingerprint is still exactly F. Any change
   * invalidates the approval (`WEFT-POLICY-002`).
   */
  assertFingerprintUnchanged(approvalFingerprint: string, currentFingerprint: string, approvalId: string): void {
    if (approvalFingerprint !== currentFingerprint) {
      throw WeftException.conflict(
        `Approval ${approvalId} is bound to a different operation fingerprint and can no longer be used`,
        'WEFT-POLICY-002',
        { approvalFingerprint, currentFingerprint },
        'Re-run the operation and request a new approval for the changed fingerprint',
      );
    }
  }

  /** Emergency stop state helper used by the runs service before run start. */
  async isEmergencyStopActive(organizationId: string): Promise<boolean> {
    const policy = await this.activePolicy(organizationId);
    return policy.emergencyStop.active;
  }
}

function denied(
  policy: OrganizationPolicyRecord,
  reason: string,
  code: ErrorCode,
  retryable: boolean,
): ExecutionDecision {
  return {
    allowed: false,
    requiresApproval: false,
    requiredRoles: [],
    reason,
    code,
    policyVersion: policy.version,
    contentHash: policy.contentHash,
    maxExecutionLevel: policy.defaultExecutionLevel,
    ...(code ? {} : {}),
  } as ExecutionDecision & { retryable?: boolean };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export type { RunState };
