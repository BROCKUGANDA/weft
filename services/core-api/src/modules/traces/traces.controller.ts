import { Controller, Get, Param, Req } from '@nestjs/common';
import type { Request } from 'express';
import { RequireRoles } from '../../common/auth.guard';
import { tenantOf } from '../../common/tenant.guard';
import { correlationIdOf } from '../../common/correlation.middleware';
import { ok, pageFromRequest, paged } from '../../common/pagination';
import { TracesService } from './traces.service';

/** Trace endpoints (contract group `traces`). */
@Controller('traces')
export class TracesController {
  constructor(private readonly traces: TracesService) {}

  @Get()
  @RequireRoles('viewer')
  async list(@Req() req: Request & { query: Record<string, unknown> }) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.traces.list(tenant.organizationId, {
      ...page,
      runId: typeof req.query.runId === 'string' ? req.query.runId : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
    });
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Get(':traceId')
  @RequireRoles('viewer')
  async get(@Req() req: Request, @Param('traceId') traceId: string) {
    const tenant = tenantOf(req);
    return ok(await this.traces.get(tenant.organizationId, traceId), correlationIdOf(req));
  }

  @Get(':traceId/export')
  @RequireRoles('viewer')
  async exportTrace(@Req() req: Request, @Param('traceId') traceId: string) {
    const tenant = tenantOf(req);
    return ok(await this.traces.export(tenant.organizationId, traceId), correlationIdOf(req));
  }
}
