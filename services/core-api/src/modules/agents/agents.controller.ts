import { Body, Controller, Get, Param, Patch, Post, Req, Query } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { agentConfigSchema, workspaceIdSchema } from '@weft/validation-schemas';
import { RequireRoles } from '../../common/auth.guard';
import { tenantOf } from '../../common/tenant.guard';
import { correlationIdOf } from '../../common/correlation.middleware';
import { ok, pageFromRequest, paged } from '../../common/pagination';
import { ZodValidationPipe } from '../../common/validation';
import { AgentsService } from './agents.service';
import { AgentTemplatesService } from './agent-templates.service';

const agentCreateSchema = agentConfigSchema.extend({
  workspaceId: workspaceIdSchema.optional(),
});

const cloneSchema = z.object({
  name: z.string().min(2).max(160).optional(),
});

const templateCreateSchema = z.object({
  name: z.string().min(2).max(160),
  role: z.string().min(2),
  description: z.string().max(2000).optional(),
  config: z.record(z.unknown()),
});

/** Agent endpoints (contract group `agents`). */
@Controller('agents')
export class AgentsController {
  constructor(
    private readonly agents: AgentsService,
    private readonly templates: AgentTemplatesService,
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
    @Body(new ZodValidationPipe(templateCreateSchema)) body: z.infer<typeof templateCreateSchema>,
  ) {
    const tenant = tenantOf(req);
    const template = await this.templates.create(tenant.organizationId, {
      name: body.name,
      role: body.role,
      description: body.description,
      config: body.config as never,
      userId: tenant.userId,
    });
    return ok(template, correlationIdOf(req));
  }

  @Get()
  @RequireRoles('viewer')
  async list(@Req() req: Request, @Query('role') role?: string) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.agents.list(tenant.organizationId, { ...page, role });
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Post()
  @RequireRoles('operator')
  async create(
    @Req() req: Request,
    @Body(new ZodValidationPipe(agentCreateSchema)) body: z.infer<typeof agentCreateSchema>,
  ) {
    const tenant = tenantOf(req);
    return ok(await this.agents.create(tenant, body, correlationIdOf(req)), correlationIdOf(req));
  }

  @Get(':agentId')
  @RequireRoles('viewer')
  async get(@Req() req: Request, @Param('agentId') agentId: string) {
    const tenant = tenantOf(req);
    const { agent, version } = await this.agents.get(tenant.organizationId, agentId);
    return ok({ ...agent, ...(version ? { currentVersion: version } : {}) }, correlationIdOf(req));
  }

  @Patch(':agentId')
  @RequireRoles('operator')
  async update(
    @Req() req: Request,
    @Param('agentId') agentId: string,
    @Body(new ZodValidationPipe(agentConfigSchema)) body: z.infer<typeof agentConfigSchema>,
  ) {
    const tenant = tenantOf(req);
    return ok(await this.agents.update(tenant, agentId, body, correlationIdOf(req)), correlationIdOf(req));
  }

  @Post(':agentId/clone')
  @RequireRoles('operator')
  async clone(
    @Req() req: Request,
    @Param('agentId') agentId: string,
    @Body(new ZodValidationPipe(cloneSchema)) body: { name?: string },
  ) {
    const tenant = tenantOf(req);
    return ok(await this.agents.clone(tenant, agentId, body.name, correlationIdOf(req)), correlationIdOf(req));
  }

  @Post(':agentId/validate')
  @RequireRoles('viewer')
  async validate(@Req() req: Request, @Param('agentId') agentId: string) {
    const tenant = tenantOf(req);
    return ok(await this.agents.validate(tenant.organizationId, agentId), correlationIdOf(req));
  }

  @Post(':agentId/publish')
  @RequireRoles('admin')
  async publish(@Req() req: Request, @Param('agentId') agentId: string) {
    const tenant = tenantOf(req);
    return ok(await this.agents.publish(tenant, agentId, correlationIdOf(req)), correlationIdOf(req));
  }

  @Get(':agentId/versions')
  @RequireRoles('viewer')
  async listVersions(@Req() req: Request, @Param('agentId') agentId: string) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.agents.listVersions(tenant.organizationId, agentId, page);
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Get(':agentId/metrics')
  @RequireRoles('viewer')
  async metrics(@Req() req: Request, @Param('agentId') agentId: string) {
    const tenant = tenantOf(req);
    return ok(await this.agents.metrics(tenant.organizationId, agentId), correlationIdOf(req));
  }
}
