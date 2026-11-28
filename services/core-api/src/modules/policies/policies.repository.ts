import { Inject, Injectable } from '@nestjs/common';
import type { OrganizationPolicy, PolicyRule } from '@weft/shared-types';
import { makeId } from '@weft/shared-types';
import { deterministicUlidSuffix } from '../../common/ulid';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import { createHash } from 'node:crypto';

export type OrganizationPolicyRecord = OrganizationPolicy;

export function policyContentHash(policy: Omit<OrganizationPolicyRecord, 'contentHash' | 'updatedAt' | 'createdAt'>): string {
  return createHash('sha256').update(JSON.stringify(policy)).digest('hex');
}

export function defaultRules(): PolicyRule[] {
  return [
    {
      id: 'rule_default_observe',
      resource: '*',
      actions: ['read'],
      maxExecutionLevel: 'observe',
      requiresApproval: false,
      requiredRoles: ['viewer'],
    },
    {
      id: 'rule_default_execute',
      resource: 'tool:*',
      actions: ['execute'],
      maxExecutionLevel: 'execute',
      requiresApproval: true,
      requiredRoles: ['operator'],
      rateLimit: { requestsPerMinute: 60, burst: 10 },
    },
  ];
}

export function defaultPolicy(organizationId: string): OrganizationPolicyRecord {
  const now = new Date().toISOString();
  const base = {
    organizationId,
    version: 1,
    status: 'active' as const,
    defaultExecutionLevel: 'observe',
    allowedProviders: ['openai', 'anthropic', 'google'],
    allowedToolIds: [],
    deniedToolIds: [],
    rules: defaultRules(),
    budget: { dailyUsd: 50, monthlyUsd: 500, perRunUsd: 5 },
    emergencyStop: { active: false },
  };
  const id = makeId('policy', deterministicUlidSuffix('weft-default-policy', organizationId)) as OrganizationPolicyRecord['id'];
  const record = { ...base, id, createdAt: now, updatedAt: now };
  return { ...record, contentHash: policyContentHash(record) };
}

@Injectable()
export class PoliciesRepository {
  constructor(@Inject(STORE) private readonly store: TenantStore) {}

  async insert(record: OrganizationPolicyRecord): Promise<OrganizationPolicyRecord> {
    await this.store.put('organization_policies', record);
    return record;
  }

  async find(id: string, organizationId: string): Promise<OrganizationPolicyRecord | null> {
    return this.store.get<OrganizationPolicyRecord>('organization_policies', id, organizationId);
  }

  async findAny(id: string): Promise<OrganizationPolicyRecord | null> {
    return this.store.getAny<OrganizationPolicyRecord>('organization_policies', id);
  }

  async listVersions(organizationId: string, limit = 200): Promise<OrganizationPolicyRecord[]> {
    return this.store.list<OrganizationPolicyRecord>('organization_policies', {
      organizationId,
      limit,
      order: 'desc',
    });
  }

  async findActive(organizationId: string): Promise<OrganizationPolicyRecord | null> {
    const versions = await this.listVersions(organizationId);
    return versions.find((p) => p.status === 'active') ?? null;
  }

  async patch(
    id: string,
    organizationId: string,
    patch: Partial<OrganizationPolicyRecord>,
  ): Promise<OrganizationPolicyRecord | null> {
    const updated = await this.store.patch('organization_policies', id, organizationId, patch as Record<string, unknown>);
    return updated ? this.find(id, organizationId) : null;
  }
}
