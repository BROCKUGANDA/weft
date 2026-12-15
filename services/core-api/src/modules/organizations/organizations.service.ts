import { Injectable } from '@nestjs/common';
import type { OrgRole } from '@weft/shared-types';
import { ulid } from '../../common/ulid';
import { WeftException } from '../../common/weft-error';
import { encodeCursor, type PageRequest, type PageResult } from '../../common/pagination';
import { AuditService } from '../audit/audit.service';
import {
  MembershipRecord,
  OrganizationsRepository,
  OrganizationRecord,
} from './organizations.repository';

export interface OrganizationPatch {
  name?: string;
  settings?: Partial<OrganizationRecord['settings']>;
}

const DEFAULT_PROVIDERS = ['openai', 'anthropic', 'google'];

function defaultSettings(): OrganizationRecord['settings'] {
  return {
    defaultExecutionLevel: 'observe',
    defaultRunMode: 'simulation',
    retentionDays: 90,
    requireApprovalForLevel: { execute: true, review: false },
    allowedProviders: [...DEFAULT_PROVIDERS],
    emergencyStopActive: false,
  };
}

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly repository: OrganizationsRepository,
    private readonly audit: AuditService,
  ) {}

  async listForUser(userId: string, page: PageRequest): Promise<PageResult<OrganizationRecord>> {
    const memberships = await this.repository.listMembershipsForUser(userId);
    const organizationIds = new Set(memberships.map((m) => m.organizationId));
    const orgs = (await this.repository.listOrganizations()).filter((o) =>
      organizationIds.has(o.id),
    );
    return paginate(orgs, page);
  }

  async create(
    userId: string,
    input: { name: string; correlationId?: string; role?: OrgRole },
  ): Promise<OrganizationRecord> {
    const base = slugify(input.name);
    let slug = base;
    let attempt = 0;
    while (await this.repository.findBySlug(slug)) {
      attempt++;
      slug = `${base}-${attempt}`;
      if (attempt > 20) {
        throw WeftException.conflict('Could not derive a unique organization slug', 'WEFT-PERM-002');
      }
    }
    const organization: OrganizationRecord = {
      id: `org_${ulid()}`,
      organizationId: '',
      name: input.name,
      slug,
      settings: defaultSettings(),
      createdAt: new Date().toISOString(),
    };
    organization.organizationId = organization.id;
    const saved = await this.repository.insertOrganization(organization);
    await this.repository.insertMembership({
      id: `mbr_${ulid()}`,
      organizationId: saved.id,
      userId,
      role: input.role ?? 'owner',
      createdAt: new Date().toISOString(),
    });
    await this.audit.append(
      saved.id,
      {
        actorId: userId,
        actorType: 'user',
        action: 'organization.created',
        targetType: 'organization',
        targetId: saved.id,
        outcome: 'success',
        metadata: { name: saved.name, slug: saved.slug },
      },
      input.correlationId,
    );
    return saved;
  }

  async get(organizationId: string): Promise<OrganizationRecord> {
    const organization = await this.repository.findOrganization(organizationId);
    if (!organization) {
      throw WeftException.notFound(`Organization ${organizationId} not found`);
    }
    return organization;
  }

  async patch(
    actorId: string,
    organizationId: string,
    patch: OrganizationPatch,
    correlationId?: string,
  ): Promise<OrganizationRecord> {
    const current = await this.get(organizationId);
    const next: Partial<OrganizationRecord> = {};
    if (patch.name !== undefined) next.name = patch.name;
    if (patch.settings) {
      next.settings = { ...current.settings, ...patch.settings };
    }
    const updated = await this.repository.updateOrganization(organizationId, next);
    if (!updated) {
      throw WeftException.notFound(`Organization ${organizationId} not found`);
    }
    await this.audit.append(
      organizationId,
      {
        actorId,
        actorType: 'user',
        action: 'organization.updated',
        targetType: 'organization',
        targetId: organizationId,
        outcome: 'success',
        metadata: { fields: Object.keys(patch) },
      },
      correlationId,
    );
    return updated;
  }

  async listMembers(
    organizationId: string,
    page: PageRequest,
  ): Promise<PageResult<MembershipRecord>> {
    return this.repository.listMembers(organizationId, page);
  }

  async inviteMember(
    actorId: string,
    organizationId: string,
    input: { userId: string; role: OrgRole },
    correlationId?: string,
  ): Promise<MembershipRecord> {
    const existing = await this.repository.findMembership(organizationId, input.userId);
    if (existing) {
      throw WeftException.conflict('User is already a member of this organization', 'WEFT-PERM-002', {
        membershipId: existing.id,
      });
    }
    const membership = await this.repository.insertMembership({
      id: `mbr_${ulid()}`,
      organizationId,
      userId: input.userId,
      role: input.role,
      createdAt: new Date().toISOString(),
    });
    await this.audit.append(
      organizationId,
      {
        actorId,
        actorType: 'user',
        action: 'membership.created',
        targetType: 'membership',
        targetId: membership.id,
        outcome: 'success',
        metadata: { userId: input.userId, role: input.role },
      },
      correlationId,
    );
    return membership;
  }

  async changeRole(
    actorId: string,
    organizationId: string,
    membershipId: string,
    role: OrgRole,
    correlationId?: string,
  ): Promise<MembershipRecord> {
    const membership = await this.requireMembership(organizationId, membershipId);
    // Never leave an organization without an owner.
    if (membership.role === 'owner' && role !== 'owner') {
      const owners = await this.repository.countOwners(organizationId);
      if (owners <= 1) {
        throw WeftException.conflict('Cannot demote the only owner of an organization', 'WEFT-PERM-002');
      }
    }
    const updated = await this.repository.patchMembership(membershipId, organizationId, { role });
    if (!updated) {
      throw WeftException.notFound(`Membership ${membershipId} not found`);
    }
    await this.audit.append(
      organizationId,
      {
        actorId,
        actorType: 'user',
        action: 'membership.role_changed',
        targetType: 'membership',
        targetId: membershipId,
        outcome: 'success',
        metadata: { userId: membership.userId, from: membership.role, to: role },
      },
      correlationId,
    );
    return updated;
  }

  async removeMember(
    actorId: string,
    organizationId: string,
    membershipId: string,
    correlationId?: string,
  ): Promise<void> {
    const membership = await this.requireMembership(organizationId, membershipId);
    if (membership.role === 'owner') {
      const owners = await this.repository.countOwners(organizationId);
      if (owners <= 1) {
        throw WeftException.conflict('Cannot remove the only owner of an organization', 'WEFT-PERM-002');
      }
    }
    const removed = await this.repository.removeMembership(membershipId, organizationId);
    if (!removed) {
      // Idempotent delete: already gone counts as success.
      return;
    }
    await this.audit.append(
      organizationId,
      {
        actorId,
        actorType: 'user',
        action: 'membership.removed',
        targetType: 'membership',
        targetId: membershipId,
        outcome: 'success',
        metadata: { userId: membership.userId },
      },
      correlationId,
    );
  }

  async membershipsOf(userId: string): Promise<MembershipRecord[]> {
    return this.repository.listMembershipsForUser(userId);
  }

  private async requireMembership(
    organizationId: string,
    membershipId: string,
  ): Promise<MembershipRecord> {
    const membership = await this.repository.getMembershipAny(membershipId);
    if (!membership) {
      throw WeftException.notFound(`Membership ${membershipId} not found`);
    }
    if (membership.organizationId !== organizationId) {
      throw WeftException.crossTenant();
    }
    return membership;
  }
}

function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'organization';
}

function paginate<T extends { id: string }>(items: T[], page: PageRequest): PageResult<T> {
  const startIndex = page.cursor ? items.findIndex((item) => item.id === page.cursor) + 1 : 0;
  const from = Math.max(startIndex, 0);
  const slice = items.slice(from, from + page.limit);
  const hasMore = from + page.limit < items.length;
  const last = slice.length > 0 ? slice[slice.length - 1]!.id : undefined;
  return { items: slice, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
}
