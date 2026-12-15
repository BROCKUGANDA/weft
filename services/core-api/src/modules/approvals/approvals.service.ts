import { Inject, Injectable } from '@nestjs/common';
import type { z } from 'zod';
import type { approvalDecisionSchema } from '@weft/validation-schemas';
import { ulid } from '../../common/ulid';
import { WeftException } from '../../common/weft-error';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import type { PageRequest, PageResult } from '../../common/pagination';
import { AuditService } from '../audit/audit.service';
import { ApprovalsRepository, ApprovalRequestRecord } from './approvals.repository';

type DecisionInput = z.infer<typeof approvalDecisionSchema>;

export interface ApprovalCreateInput {
  organizationId: string;
  runId: string;
  nodeId: string;
  operation: {
    toolId: string;
    summary: string;
    arguments: Record<string, unknown>;
    fingerprint: string;
  };
  requestedBy: string;
  requiredApprovals?: number;
  policyVersion?: number;
  requiredRoles?: string[];
  expiryMinutes?: number;
}

/**
 * Approval requests bind to an operation fingerprint. A decision whose
 * fingerprint does not match the recorded one is rejected, the approval is
 * invalidated (`cancelled`), and the mismatch is audited — approvals can
 * never be reused across changed operations.
 */
@Injectable()
export class ApprovalsService {
  constructor(
    private readonly repository: ApprovalsRepository,
    private readonly audit: AuditService,
    @Inject(STORE) private readonly store: TenantStore,
  ) {}

  async create(input: ApprovalCreateInput, correlationId?: string): Promise<ApprovalRequestRecord> {
    const now = new Date().toISOString();
    const expiryMinutes = input.expiryMinutes ?? 60;
    const record: ApprovalRequestRecord = {
      id: `apr_${ulid()}`,
      organizationId: input.organizationId,
      runId: input.runId,
      nodeId: input.nodeId,
      operation: {
        toolId: input.operation.toolId,
        summary: input.operation.summary,
        arguments: input.operation.arguments,
        fingerprint: input.operation.fingerprint,
      },
      requestedBy: input.requestedBy,
      requestedAt: now,
      expiresAt: new Date(Date.now() + expiryMinutes * 60_000).toISOString(),
      state: 'pending',
      policyVersion: input.policyVersion ?? 1,
      requiredApprovals: input.requiredApprovals ?? 1,
      approvals: [],
    };
    const saved = await this.repository.insert(record);
    await this.notify(input.organizationId, input.requestedBy, 'approval', 'Approval requested', input.operation.summary, saved.id);
    await this.audit.append(input.organizationId, {
      actorId: input.requestedBy,
      actorType: 'user',
      action: 'approval.requested',
      targetType: 'approval',
      targetId: saved.id,
      outcome: 'success',
      metadata: { fingerprint: input.operation.fingerprint, toolId: input.operation.toolId, runId: input.runId },
    }, correlationId);
    return saved;
  }

  async list(organizationId: string, page: PageRequest & { state?: string }): Promise<PageResult<ApprovalRequestRecord>> {
    return this.repository.list(organizationId, { ...page, ...(page.state ? { filters: { state: page.state } } : {}) });
  }

  async get(organizationId: string, approvalId: string): Promise<ApprovalRequestRecord> {
    const anyApproval = await this.repository.findAny(approvalId);
    if (!anyApproval) {
      throw WeftException.notFound(`Approval ${approvalId} not found`);
    }
    if (anyApproval.organizationId !== organizationId) {
      throw WeftException.crossTenant();
    }
    return anyApproval;
  }

  async decide(
    tenant: { organizationId: string; userId: string; role: string },
    approvalId: string,
    input: DecisionInput,
    correlationId?: string,
  ): Promise<ApprovalRequestRecord> {
    const approval = await this.get(tenant.organizationId, approvalId);

    if (approval.state !== 'pending') {
      throw WeftException.conflict(`Approval ${approvalId} is already ${approval.state}`, 'WEFT-POLICY-002');
    }
    if (approval.expiresAt < new Date().toISOString()) {
      await this.repository.patch(approvalId, tenant.organizationId, { state: 'expired' });
      throw WeftException.conflict(`Approval ${approvalId} has expired`, 'WEFT-POLICY-002', undefined, 'Request a new approval');
    }

    // Fingerprint binding: the presented fingerprint must match exactly.
    if (input.operationFingerprint !== approval.operation.fingerprint) {
      await this.repository.patch(approvalId, tenant.organizationId, {
        state: 'cancelled',
        decisionNote: 'Invalidated: decision fingerprint mismatch',
        decidedBy: tenant.userId,
        decidedAt: new Date().toISOString(),
      });
      await this.audit.append(tenant.organizationId, {
        actorId: tenant.userId,
        actorType: 'user',
        action: 'approval.fingerprint_mismatch',
        targetType: 'approval',
        targetId: approvalId,
        outcome: 'denied',
        metadata: { presented: input.operationFingerprint, recorded: approval.operation.fingerprint },
      }, correlationId);
      throw WeftException.conflict(
        'Decision rejected: the presented operation fingerprint does not match the recorded approval fingerprint',
        'WEFT-POLICY-001',
        { presented: input.operationFingerprint, recorded: approval.operation.fingerprint },
        'Refetch the approval request and sign the exact fingerprint shown',
      );
    }

    const decision = {
      approverId: tenant.userId,
      approverRole: tenant.role,
      decision: input.decision,
      at: new Date().toISOString(),
      ...(input.note ? { note: input.note } : {}),
      operationFingerprint: input.operationFingerprint,
    };
    const approvals = [...approval.approvals, decision];
    const approvedCount = approvals.filter((d) => d.decision === 'approved').length;
    const rejected = approvals.some((d) => d.decision === 'rejected');
    const nextState: ApprovalRequestRecord['state'] = rejected
      ? 'rejected'
      : approvedCount >= approval.requiredApprovals
        ? 'approved'
        : 'pending';

    const updated = await this.repository.patch(approvalId, tenant.organizationId, {
      approvals,
      state: nextState,
      decidedBy: tenant.userId,
      decidedAt: new Date().toISOString(),
      ...(input.note ? { decisionNote: input.note } : {}),
    });
    if (!updated) {
      throw WeftException.notFound(`Approval ${approvalId} not found`);
    }

    await this.notify(
      tenant.organizationId,
      approval.requestedBy,
      'approval',
      `Approval ${nextState}`,
      approval.operation.summary,
      approvalId,
    );
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: `approval.${input.decision}`,
      targetType: 'approval',
      targetId: approvalId,
      outcome: 'success',
      metadata: { state: nextState, fingerprint: input.operationFingerprint },
    }, correlationId);
    return updated;
  }

  /** Internal helper used by the run start flow (waiting_for_approval state). */
  async pendingForRun(organizationId: string, runId: string): Promise<ApprovalRequestRecord[]> {
    return this.repository.list(organizationId, { limit: 200, filters: { runId, state: 'pending' } }).then((r) => r.items);
  }

  private async notify(
    organizationId: string,
    userId: string,
    kind: 'approval' | 'run' | 'evaluation' | 'policy' | 'connector' | 'comment' | 'system',
    title: string,
    body: string,
    approvalId: string,
  ): Promise<void> {
    await this.store.put('notifications', {
      id: `ntf_${ulid()}`,
      organizationId,
      userId,
      kind,
      title,
      body,
      severity: 'info',
      createdAt: new Date().toISOString(),
      link: `/approvals/${approvalId}`,
    });
  }
}
