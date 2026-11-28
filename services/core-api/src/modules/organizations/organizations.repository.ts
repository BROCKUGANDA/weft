import { Inject, Injectable } from '@nestjs/common';
import type { OrgRole, Organization } from '@weft/shared-types';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import type { ListQuery } from '../../repositories/store';
import type { PageRequest, PageResult } from '../../common/pagination';
import { decodeCursor, encodeCursor } from '../../common/pagination';

export interface OrganizationRecord {
  id: string;
  /** Every record carries the tenant id; for organizations it equals the id. */
  organizationId: string;
  name: string;
  slug: string;
  settings: Organization['settings'];
  createdAt: string;
}

export interface MembershipRecord {
  id: string;
  organizationId: string;
  userId: string;
  role: OrgRole;
  createdAt: string;
}

@Injectable()
export class OrganizationsRepository {
  constructor(@Inject(STORE) private readonly store: TenantStore) {}

  async insertOrganization(record: OrganizationRecord): Promise<OrganizationRecord> {
    await this.store.put('organizations', record);
    return record;
  }

  async findOrganization(id: string): Promise<OrganizationRecord | null> {
    return this.store.get<OrganizationRecord>('organizations', id, id);
  }

  async updateOrganization(
    id: string,
    patch: Partial<OrganizationRecord>,
  ): Promise<OrganizationRecord | null> {
    const updated = await this.store.patch('organizations', id, id, patch as Record<string, unknown>);
    return updated ? this.findOrganization(id) : null;
  }

  async findBySlug(slug: string): Promise<OrganizationRecord | null> {
    const rows = await this.store.list<OrganizationRecord>('organizations', {
      organizationId: '*',
      filters: { slug },
      limit: 1,
    });
    return rows[0] ?? null;
  }

  async listOrganizations(): Promise<OrganizationRecord[]> {
    return this.store.list<OrganizationRecord>('organizations', { organizationId: '*', limit: 5000 });
  }

  async getMembershipAny(id: string): Promise<MembershipRecord | null> {
    return this.store.getAny<MembershipRecord>('memberships', id);
  }

  async listMembershipsForUser(userId: string): Promise<MembershipRecord[]> {
    return this.store.list<MembershipRecord>('memberships', {
      organizationId: '*',
      filters: { userId },
      limit: 500,
    });
  }

  async findMembership(organizationId: string, userId: string): Promise<MembershipRecord | null> {
    const rows = await this.store.list<MembershipRecord>('memberships', {
      organizationId,
      filters: { userId },
      limit: 1,
    });
    return rows[0] ?? null;
  }

  async insertMembership(record: MembershipRecord): Promise<MembershipRecord> {
    await this.store.put('memberships', record);
    return record;
  }

  async patchMembership(
    id: string,
    organizationId: string,
    patch: Partial<MembershipRecord>,
  ): Promise<MembershipRecord | null> {
    const updated = await this.store.patch('memberships', id, organizationId, patch as Record<string, unknown>);
    return updated ? this.store.get<MembershipRecord>('memberships', id, organizationId) : null;
  }

  async removeMembership(id: string, organizationId: string): Promise<boolean> {
    return this.store.remove('memberships', id, organizationId);
  }

  async listMembers(
    organizationId: string,
    request: PageRequest & { filters?: ListQuery['filters'] },
  ): Promise<PageResult<MembershipRecord>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<MembershipRecord>('memberships', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: request.filters,
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }

  async countOwners(organizationId: string): Promise<number> {
    const rows = await this.store.list<MembershipRecord>('memberships', {
      organizationId,
      filters: { role: 'owner' },
      limit: 1000,
    });
    return rows.length;
  }
}
