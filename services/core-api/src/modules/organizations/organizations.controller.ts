import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { ORG_ROLES } from '@weft/shared-types';
import { Tenantless, RequireRoles, authOf } from '../../common/auth.guard';
import { tenantOf } from '../../common/tenant.guard';
import { correlationIdOf } from '../../common/correlation.middleware';
import { ok, pageFromRequest, paged } from '../../common/pagination';
import { ZodValidationPipe } from '../../common/validation';
import { OrganizationsService, type OrganizationPatch } from './organizations.service';

const organizationCreateSchema = z.object({
  name: z.string().min(2).max(160),
});

const organizationPatchSchema = z.object({
  name: z.string().min(2).max(160).optional(),
  settings: z
    .object({
      defaultExecutionLevel: z.enum(['observe', 'prepare', 'review', 'execute']).optional(),
      defaultRunMode: z.enum(['simulation', 'prepared', 'authorized']).optional(),
      retentionDays: z.number().int().min(1).max(3650).optional(),
      requireApprovalForLevel: z.record(z.boolean()).optional(),
      allowedProviders: z.array(z.string()).optional(),
      emergencyStopActive: z.boolean().optional(),
    })
    .optional(),
});

const memberInviteSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(ORG_ROLES),
});

const memberPatchSchema = z.object({
  role: z.enum(ORG_ROLES),
});

/** Organization endpoints (contract group `organizations`). */
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Get()
  @Tenantless()
  @RequireRoles('any')
  async list(@Req() req: Request) {
    const page = pageFromRequest(req.query);
    const auth = authOf(req);
    const result = await this.organizations.listForUser(auth.userId, page);
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Post()
  @Tenantless()
  @RequireRoles('any')
  async create(
    @Req() req: Request,
    @Body(new ZodValidationPipe(organizationCreateSchema)) body: { name: string },
  ) {
    const auth = authOf(req);
    const organization = await this.organizations.create(auth.userId, {
      name: body.name,
      correlationId: correlationIdOf(req),
    });
    return ok(organization, correlationIdOf(req));
  }

  @Get(':orgId')
  @RequireRoles('viewer')
  async get(@Req() req: Request, @Param('orgId') orgId: string) {
    void tenantOf(req);
    return ok(await this.organizations.get(orgId), correlationIdOf(req));
  }

  @Patch(':orgId')
  @RequireRoles('admin')
  async patch(
    @Req() req: Request,
    @Param('orgId') orgId: string,
    @Body(new ZodValidationPipe(organizationPatchSchema)) body: OrganizationPatch,
  ) {
    const tenant = tenantOf(req);
    return ok(
      await this.organizations.patch(tenant.userId, orgId, body, correlationIdOf(req)),
      correlationIdOf(req),
    );
  }

  @Get(':orgId/members')
  @RequireRoles('viewer')
  async listMembers(@Req() req: Request, @Param('orgId') orgId: string) {
    void tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.organizations.listMembers(orgId, page);
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Post(':orgId/members')
  @RequireRoles('admin')
  async invite(
    @Req() req: Request,
    @Param('orgId') orgId: string,
    @Body(new ZodValidationPipe(memberInviteSchema)) body: { userId: string; role: (typeof ORG_ROLES)[number] },
  ) {
    const tenant = tenantOf(req);
    return ok(
      await this.organizations.inviteMember(tenant.userId, orgId, body, correlationIdOf(req)),
      correlationIdOf(req),
    );
  }

  @Patch(':orgId/members/:membershipId')
  @RequireRoles('admin')
  async changeRole(
    @Req() req: Request,
    @Param('orgId') orgId: string,
    @Param('membershipId') membershipId: string,
    @Body(new ZodValidationPipe(memberPatchSchema)) body: { role: (typeof ORG_ROLES)[number] },
  ) {
    const tenant = tenantOf(req);
    return ok(
      await this.organizations.changeRole(tenant.userId, orgId, membershipId, body.role, correlationIdOf(req)),
      correlationIdOf(req),
    );
  }

  @Delete(':orgId/members/:membershipId')
  @RequireRoles('admin')
  async removeMember(
    @Req() req: Request,
    @Param('orgId') orgId: string,
    @Param('membershipId') membershipId: string,
  ) {
    const tenant = tenantOf(req);
    await this.organizations.removeMember(tenant.userId, orgId, membershipId, correlationIdOf(req));
    return ok({ deleted: true }, correlationIdOf(req));
  }
}
