import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PUBLIC_KEY, ROLE_KEY, roleSatisfies, TENANTLESS_KEY } from './auth.guard';
import { WeftException } from './weft-error';
import type { TenantStore } from '../repositories/store';
import { STORE } from '../repositories/store.module';

export const TENANT_KEY = 'weft.tenant';

export interface TenantContext {
  organizationId: string;
  workspaceId?: string;
  userId: string;
  role: string;
  membershipId: string;
}

/** Reads the tenant context attached by `TenantGuard`. */
export function tenantOf(request: unknown): TenantContext {
  const ctx = (request as Record<string, unknown>)[TENANT_KEY] as TenantContext | undefined;
  if (!ctx) {
    throw WeftException.invalidToken('No tenant context — re-authenticate');
  }
  return ctx;
}

/**
 * Resolves the tenant (organization) for the request and enforces the
 * role declared by `@RequireRoles`. Resolution order:
 *
 *  1. `:orgId` route param      2. body `workspaceId`      3. `:workspaceId` route param
 *  4. `x-organization-id` header 5. single default membership
 *
 * Membership in the resolved organization is mandatory; anything else yields
 * `WEFT-AUTH-001`/`WEFT-PERM-001`/`WEFT-PERM-002` respectively.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(STORE) private readonly store: TenantStore,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [context.getHandler(), context.getClass()])) {
      return true;
    }
    const tenantless = this.reflector.getAllAndOverride<boolean>(TENANTLESS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const requiredRole = this.reflector.getAllAndOverride<string>(ROLE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const auth = request['weft.auth'] as { userId: string } | undefined;
    if (!auth) return true; // public route

    const memberships = (await this.store.list('memberships', {
      organizationId: '*',
      filters: { userId: auth.userId },
      limit: 200,
    })) as Array<{ id: string; organizationId: string; role: string }>;

    const membershipFor = (organizationId: string) =>
      memberships.find((m) => m.organizationId === organizationId);

    if (tenantless) {
      if (requiredRole && requiredRole !== 'any') {
        const best = memberships.some((m) => roleSatisfies(m.role, requiredRole));
        if (!best) {
          throw WeftException.insufficientRole('Insufficient role', requiredRole);
        }
      }
      return true;
    }

    let organizationId: string | undefined;
    let workspaceId: string | undefined;
    const params = request.params as Record<string, string> | undefined;
    const body = request.body as Record<string, unknown> | undefined;

    if (params?.orgId) {
      organizationId = params.orgId;
    } else if (body?.workspaceId && typeof body.workspaceId === 'string') {
      const workspace = await this.store.get<{ organizationId: string }>('workspaces', body.workspaceId);
      if (!workspace) {
        throw WeftException.notFound('Workspace not found', 'WEFT-DATA-002');
      }
      organizationId = workspace.organizationId;
      workspaceId = body.workspaceId;
    } else if (params?.workspaceId) {
      const workspace = await this.store.get<{ organizationId: string }>('workspaces', params.workspaceId);
      if (!workspace) {
        throw WeftException.notFound('Workspace not found', 'WEFT-DATA-002');
      }
      organizationId = workspace.organizationId;
      workspaceId = params.workspaceId;
    } else if (typeof request.headers?.['x-organization-id'] === 'string') {
      organizationId = request.headers['x-organization-id'];
    } else if (memberships.length === 1) {
      organizationId = memberships[0]!.organizationId;
    } else if (memberships.length === 0) {
      throw WeftException.unauthorized('No organization membership — join an organization first');
    } else {
      throw WeftException.invalid(
        'Multiple organizations available; specify x-organization-id',
        'WEFT-DATA-001',
      );
    }

    const membership = membershipFor(organizationId!);
    if (!membership) {
      // No tenant enumeration: a non-member organization/workspace looks
      // exactly like a nonexistent one (identical 404 envelope).
      throw WeftException.notFound(
        workspaceId ? 'Workspace not found' : 'Organization not found',
        'WEFT-DATA-002',
      );
    }

    if (requiredRole && requiredRole !== 'any' && !roleSatisfies(membership.role, requiredRole)) {
      throw WeftException.insufficientRole('Insufficient organization role', requiredRole);
    }

    request[TENANT_KEY] = {
      organizationId: organizationId!,
      workspaceId,
      userId: auth.userId,
      role: membership.role,
      membershipId: membership.id,
    } satisfies TenantContext;
    return true;
  }
}
