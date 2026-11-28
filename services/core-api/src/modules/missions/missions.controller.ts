import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { missionSpecBaseSchema, missionSpecSchema } from '@weft/validation-schemas';
import { RequireRoles } from '../../common/auth.guard';
import { tenantOf } from '../../common/tenant.guard';
import { correlationIdOf } from '../../common/correlation.middleware';
import { ok, pageFromRequest, paged } from '../../common/pagination';
import { ZodValidationPipe } from '../../common/validation';
import { MissionsService } from './missions.service';
import { MissionTemplatesService } from './mission-templates.service';
import type { MissionTemplateRecord } from './mission-templates.service';

const missionPatchSchema = missionSpecBaseSchema.partial();

const missionTemplateCreateSchema = z.object({
  name: z.string().min(2).max(160),
  description: z.string().max(2000).optional(),
  category: z.string().max(64).optional(),
  template: z.object({
    objective: z.string().min(12).max(4000),
    desiredOutputs: z.array(z.string().min(1)).min(1).max(10),
    constraints: z.array(z.string().min(1)).max(25),
    allowedToolIds: z.array(z.string().min(1)).max(100),
    budget: z.object({
      amountUsd: z.number().positive().max(10000),
      currency: z.literal('USD'),
      deadlineMinutes: z.number().int().positive().max(10080).optional(),
    }),
    riskProfile: z.enum(['low', 'medium', 'high']),
    approvalRequirements: z.object({
      required: z.boolean(),
      requiredApprovals: z.number().int().min(1).max(5),
      roles: z.array(z.string().min(1)),
    }),
    executionMode: z.enum(['simulation', 'prepared', 'authorized']),
    suggestedAgentRoles: z.array(z.string().min(1)).max(12),
  }),
});

/** Mission endpoints (contract group `missions`). */
@Controller('missions')
export class MissionsController {
  constructor(
    private readonly missions: MissionsService,
    private readonly templates: MissionTemplatesService,
  ) {}

  @Get('templates')
  @RequireRoles('viewer')
  async listTemplates(@Req() req: Request) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.templates.list(tenant.organizationId, page);
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Post('templates')
  @RequireRoles('operator')
  async createTemplate(
    @Req() req: Request,
    @Body(new ZodValidationPipe(missionTemplateCreateSchema)) body: z.infer<typeof missionTemplateCreateSchema>,
  ) {
    const tenant = tenantOf(req);
    const template = await this.templates.create(tenant.organizationId, {
      name: body.name,
      description: body.description,
      category: body.category,
      template: body.template,
      userId: tenant.userId,
    });
    return ok(template, correlationIdOf(req));
  }

  @Get()
  @RequireRoles('viewer')
  async list(@Req() req: Request) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.missions.list(tenant.organizationId, page);
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Post()
  @RequireRoles('operator')
  async create(
    @Req() req: Request,
    @Body(new ZodValidationPipe(missionSpecSchema)) body: z.infer<typeof missionSpecSchema>,
  ) {
    const tenant = tenantOf(req);
    const mission = await this.missions.create(tenant, body, correlationIdOf(req));
    return ok(mission, correlationIdOf(req));
  }

  @Get(':missionId')
  @RequireRoles('viewer')
  async get(@Req() req: Request, @Param('missionId') missionId: string) {
    const tenant = tenantOf(req);
    return ok(await this.missions.get(tenant.organizationId, missionId), correlationIdOf(req));
  }

  @Patch(':missionId')
  @RequireRoles('operator')
  async update(
    @Req() req: Request,
    @Param('missionId') missionId: string,
    @Body(new ZodValidationPipe(missionPatchSchema)) body: Partial<z.infer<typeof missionSpecSchema>>,
  ) {
    const tenant = tenantOf(req);
    const mission = await this.missions.update(tenant, missionId, body, correlationIdOf(req));
    return ok(mission, correlationIdOf(req));
  }

  @Post(':missionId/plan')
  @RequireRoles('operator')
  async plan(@Req() req: Request, @Param('missionId') missionId: string) {
    const tenant = tenantOf(req);
    const result = await this.missions.plan(tenant, missionId, correlationIdOf(req));
    return ok(
      { ...result.plan, missionId: result.plan.missionId },
      correlationIdOf(req),
    );
  }

  @Get(':missionId/plan')
  @RequireRoles('viewer')
  async planProgress(@Req() req: Request, @Param('missionId') missionId: string) {
    const tenant = tenantOf(req);
    return ok(await this.missions.planProgress(tenant.organizationId, missionId), correlationIdOf(req));
  }
}

export type { MissionTemplateRecord };
