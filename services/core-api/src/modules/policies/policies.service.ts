import { Injectable } from '@nestjs/common';
import { ulid } from '../../common/ulid';
import { WeftException } from '../../common/weft-error';
import type { PageRequest, PageResult } from '../../common/pagination';
import { AuditService } from '../audit/audit.service';
import {
  PoliciesRepository,
  policyContentHash,
  defaultPolicy,
  OrganizationPolicyRecord,
} from './policies.repository';
import type { PolicyRule } from '@weft/shared-types';

export interface PolicyCreateInput {
  defaultExecutionLevel: string;
  allowedProviders?: string[];
  allowedToolIds?: string[];
  deniedToolIds?: string[];
  rules?: PolicyRule[];
  budget?: { dailyUsd: number; monthlyUsd: number; perRunUsd: number };
  notes?: string;
}

@Injectable()
export class PoliciesService {
  constructor(
    private readonly repository: PoliciesRepository,
    private readonly audit: AuditService,
  ) {}

  async list(organizationId: string, page: PageRequest): Promise<PageResult<OrganizationPolicyRecord>> {
    const versions = await this.repository.listVersions(organizationId);
    return paginate(versions, page);
  }

  async current(organizationId: string): Promise<OrganizationPolicyRecord> {
    const active = await this.repository.findActive(organizationId);
    if (active) return active;
    // Bootstrap the deterministic default policy on first read.
    const seeded = defaultPolicy(organizationId);
    return this.repository.insert(seeded);
  }

  async create(
    tenant: { organizationId: string; userId: string },
    input: PolicyCreateInput,
    correlationId?: string,
  ): Promise<OrganizationPolicyRecord> {
    const now = new Date().toISOString();
    const existing = await this.repository.listVersions(tenant.organizationId);
    const active = existing.find((p) => p.status === 'active') ?? (await this.current(tenant.organizationId));
    const base = {
      organizationId: tenant.organizationId,
      version: active.version + 1,
      status: 'draft' as const,
      defaultExecutionLevel: input.defaultExecutionLevel,
      allowedProviders: input.allowedProviders ?? active.allowedProviders,
      allowedToolIds: input.allowedToolIds ?? active.allowedToolIds,
      deniedToolIds: input.deniedToolIds ?? active.deniedToolIds,
      rules: input.rules ?? active.rules,
      budget: input.budget ?? active.budget,
      emergencyStop: active.emergencyStop,
    };
    const withId = {
      ...base,
      id: `pol_${ulid()}` as OrganizationPolicyRecord['id'],
      createdAt: now,
      updatedAt: now,
    };
    const record: OrganizationPolicyRecord = {
      ...withId,
      contentHash: policyContentHash(withId),
    };
    await this.repository.insert(record);
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'policy.created',
      targetType: 'policy',
      targetId: record.id,
      outcome: 'success',
      metadata: { version: record.version, status: record.status, ...(input.notes ? { notes: input.notes } : {}) },
    }, correlationId);
    return record;
  }

  async activate(
    tenant: { organizationId: string; userId: string },
    policyId: string,
    correlationId?: string,
  ): Promise<OrganizationPolicyRecord> {
    const policy = await this.requirePolicy(tenant.organizationId, policyId);
    if (policy.status === 'active') return policy;
    const active = await this.repository.findActive(tenant.organizationId);
    if (active) {
      await this.repository.patch(active.id, tenant.organizationId, {
        status: 'archived',
        updatedAt: new Date().toISOString(),
      });
    }
    const activated = await this.repository.patch(policyId, tenant.organizationId, {
      status: 'active',
      updatedAt: new Date().toISOString(),
    });
    if (!activated) {
      throw WeftException.notFound(`Policy ${policyId} not found`);
    }
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'policy.activated',
      targetType: 'policy',
      targetId: policyId,
      outcome: 'success',
      metadata: { version: activated.version, contentHash: activated.contentHash },
    }, correlationId);
    return activated;
  }

  async triggerEmergencyStop(
    tenant: { organizationId: string; userId: string },
    reason: string,
    correlationId?: string,
  ): Promise<OrganizationPolicyRecord> {
    const policy = await this.current(tenant.organizationId);
    const emergencyStop = {
      active: true,
      activatedAt: new Date().toISOString(),
      activatedBy: tenant.userId,
      reason,
    };
    const updated = await this.repository.patch(policy.id, tenant.organizationId, {
      emergencyStop,
      updatedAt: new Date().toISOString(),
    });
    if (!updated) {
      throw WeftException.notFound(`Policy ${policy.id} not found`);
    }
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'policy.emergency_stop_triggered',
      targetType: 'policy',
      targetId: policy.id,
      outcome: 'success',
      metadata: { reason },
    }, correlationId);
    return updated;
  }

  async releaseEmergencyStop(
    tenant: { organizationId: string; userId: string },
    correlationId?: string,
  ): Promise<OrganizationPolicyRecord> {
    const policy = await this.current(tenant.organizationId);
    const updated = await this.repository.patch(policy.id, tenant.organizationId, {
      emergencyStop: { active: false },
      updatedAt: new Date().toISOString(),
    });
    if (!updated) {
      throw WeftException.notFound(`Policy ${policy.id} not found`);
    }
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'policy.emergency_stop_released',
      targetType: 'policy',
      targetId: policy.id,
      outcome: 'success',
    }, correlationId);
    return updated;
  }

  private async requirePolicy(organizationId: string, policyId: string): Promise<OrganizationPolicyRecord> {
    const anyPolicy = await this.repository.findAny(policyId);
    if (!anyPolicy) {
      throw WeftException.notFound(`Policy ${policyId} not found`);
    }
    if (anyPolicy.organizationId !== organizationId) {
      throw WeftException.crossTenant();
    }
    return anyPolicy;
  }
}

function paginate<T extends { id: string }>(items: T[], page: PageRequest): PageResult<T> {
  const startIndex = page.cursor ? items.findIndex((item) => item.id === page.cursor) + 1 : 0;
  const from = Math.max(startIndex, 0);
  const slice = items.slice(from, from + page.limit);
  const hasMore = from + page.limit < items.length;
  const last = slice.length > 0 ? slice[slice.length - 1]!.id : undefined;
  return { items: slice, hasMore, ...(hasMore && last ? { nextCursor: Buffer.from(JSON.stringify({ a: last }), 'utf8').toString('base64url') } : {}) };
}
