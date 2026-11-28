import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { startRunSchema, controlRunSchema } from '@weft/validation-schemas';
import { Idempotent } from '../../common/idempotent.decorator';
import { RequireRoles } from '../../common/auth.guard';
import { tenantOf } from '../../common/tenant.guard';
import { correlationIdOf } from '../../common/correlation.middleware';
import { ok, pageFromRequest, paged } from '../../common/pagination';
import { ZodValidationPipe } from '../../common/validation';
import { RunsService } from './runs.service';

/** Run endpoints (contract group `runs`). */
@Controller('runs')
export class RunsController {
  constructor(private readonly runs: RunsService) {}

  @Get()
  @RequireRoles('viewer')
  async list(@Req() req: Request & { query: Record<string, unknown> }) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.runs.list(tenant.organizationId, {
      ...page,
      state: typeof req.query.state === 'string' ? req.query.state : undefined,
      workflowVersionId: typeof req.query.workflowVersionId === 'string' ? req.query.workflowVersionId : undefined,
    });
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Post()
  @Idempotent('runs.start')
  @RequireRoles('operator')
  async start(
    @Req() req: Request,
    @Body(new ZodValidationPipe(startRunSchema)) body: Parameters<typeof this.runs.start>[1],
  ) {
    const tenant = tenantOf(req);
    const run = await this.runs.start(tenant, body, correlationIdOf(req));
    return ok(run, correlationIdOf(req));
  }

  @Get(':runId')
  @RequireRoles('viewer')
  async get(@Req() req: Request, @Param('runId') runId: string) {
    const tenant = tenantOf(req);
    return ok(await this.runs.get(tenant.organizationId, runId), correlationIdOf(req));
  }

  @Post(':runId/control')
  @RequireRoles('operator')
  async control(
    @Req() req: Request,
    @Param('runId') runId: string,
    @Body(new ZodValidationPipe(controlRunSchema)) body: Parameters<typeof this.runs.control>[2],
  ) {
    const tenant = tenantOf(req);
    return ok(await this.runs.control(tenant, runId, body, correlationIdOf(req)), correlationIdOf(req));
  }

  @Get(':runId/events')
  @RequireRoles('viewer')
  async events(@Req() req: Request, @Param('runId') runId: string) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.runs.listEvents(tenant.organizationId, runId, page);
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Get(':runId/agents')
  @RequireRoles('viewer')
  async agentRuns(@Req() req: Request, @Param('runId') runId: string) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.runs.listAgentRuns(tenant.organizationId, runId, page);
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Get(':runId/tools')
  @RequireRoles('viewer')
  async toolRuns(@Req() req: Request, @Param('runId') runId: string) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.runs.listToolRuns(tenant.organizationId, runId, page);
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Get(':runId/payloads/:payloadId')
  @RequireRoles('viewer')
  async payload(@Req() req: Request, @Param('runId') runId: string, @Param('payloadId') payloadId: string) {
    const tenant = tenantOf(req);
    return ok(await this.runs.getPayload(tenant.organizationId, runId, payloadId), correlationIdOf(req));
  }
}
