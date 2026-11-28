import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { RequireRoles } from '../../common/auth.guard';
import { tenantOf } from '../../common/tenant.guard';
import { correlationIdOf } from '../../common/correlation.middleware';
import { ok, pageFromRequest, paged } from '../../common/pagination';
import { ZodValidationPipe } from '../../common/validation';
import { PoliciesService } from './policies.service';

const policyCreateSchema = z.object({
  defaultExecutionLevel: z.enum(['observe', 'prepare', 'review', 'execute']),
  allowedProviders: z.array(z.string().min(1)).optional(),
  allowedToolIds: z.array(z.string().min(1)).optional(),
  deniedToolIds: z.array(z.string().min(1)).optional(),
  rules: z
    .array(
      z.object({
        id: z.string().min(1),
        resource: z.string().min(1),
        actions: z.array(z.string().min(1)),
        maxExecutionLevel: z.enum(['observe', 'prepare', 'review', 'execute']),
        requiresApproval: z.boolean(),
        requiredRoles: z.array(z.string().min(1)),
        rateLimit: z.object({ requestsPerMinute: z.number().int().positive(), burst: z.number().int().positive() }).optional(),
      }),
    )
    .optional(),
  budget: z
    .object({
      dailyUsd: z.number().nonnegative(),
      monthlyUsd: z.number().nonnegative(),
      perRunUsd: z.number().positive(),
    })
    .optional(),
  notes: z.string().max(2000).optional(),
});

const emergencyStopSchema = z.object({
  reason: z.string().min(3).max(2000),
});

/** Policy endpoints (contract group `policies`). */
@Controller('policies')
export class PoliciesController {
  constructor(private readonly policies: PoliciesService) {}

  @Get('current')
  @RequireRoles('viewer')
  async current(@Req() req: Request) {
    const tenant = tenantOf(req);
    return ok(await this.policies.current(tenant.organizationId), correlationIdOf(req));
  }

  @Post('emergency-stop')
  @RequireRoles('owner')
  async triggerEmergencyStop(
    @Req() req: Request,
    @Body(new ZodValidationPipe(emergencyStopSchema)) body: { reason: string },
  ) {
    const tenant = tenantOf(req);
    return ok(
      await this.policies.triggerEmergencyStop(tenant, body.reason, correlationIdOf(req)),
      correlationIdOf(req),
    );
  }

  @Post('emergency-stop/release')
  @RequireRoles('owner')
  async releaseEmergencyStop(@Req() req: Request) {
    const tenant = tenantOf(req);
    return ok(await this.policies.releaseEmergencyStop(tenant, correlationIdOf(req)), correlationIdOf(req));
  }

  @Get()
  @RequireRoles('viewer')
  async list(@Req() req: Request) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.policies.list(tenant.organizationId, page);
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Post()
  @RequireRoles('admin')
  async create(
    @Req() req: Request,
    @Body(new ZodValidationPipe(policyCreateSchema)) body: Parameters<typeof this.policies.create>[1],
  ) {
    const tenant = tenantOf(req);
    return ok(await this.policies.create(tenant, body, correlationIdOf(req)), correlationIdOf(req));
  }

  @Post(':policyId/activate')
  @RequireRoles('owner')
  async activate(@Req() req: Request, @Param('policyId') policyId: string) {
    const tenant = tenantOf(req);
    return ok(await this.policies.activate(tenant, policyId, correlationIdOf(req)), correlationIdOf(req));
  }
}
