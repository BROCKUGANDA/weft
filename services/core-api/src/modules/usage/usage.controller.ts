import { Controller, Get, Req } from '@nestjs/common';
import type { Request } from 'express';
import { RequireRoles } from '../../common/auth.guard';
import { tenantOf } from '../../common/tenant.guard';
import { correlationIdOf } from '../../common/correlation.middleware';
import { ok, pageFromRequest, paged } from '../../common/pagination';
import { UsageService } from './usage.service';
import { PricingService } from './pricing.service';

/** Usage & cost endpoints (contract group `usage`). */
@Controller('usage')
export class UsageController {
  constructor(
    private readonly usage: UsageService,
    private readonly pricing: PricingService,
  ) {}

  @Get('summary')
  @RequireRoles('viewer')
  async summary(@Req() req: Request & { query: Record<string, unknown> }) {
    const tenant = tenantOf(req);
    const query = req.query;
    const summary = await this.usage.summary(tenant.organizationId, {
      from: typeof query.from === 'string' ? query.from : undefined,
      to: typeof query.to === 'string' ? query.to : undefined,
      workspaceId: typeof query.workspaceId === 'string' ? query.workspaceId : undefined,
    });
    return ok(summary, correlationIdOf(req));
  }

  @Get('records')
  @RequireRoles('viewer')
  async records(@Req() req: Request & { query: Record<string, unknown> }) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.usage.list(tenant.organizationId, {
      ...page,
      filters: {
        ...(typeof req.query.runId === 'string' ? { runId: req.query.runId } : {}),
        ...(typeof req.query.workspaceId === 'string' ? { workspaceId: req.query.workspaceId } : {}),
        ...(typeof req.query.provider === 'string' ? { provider: req.query.provider } : {}),
      },
    });
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Get('pricing')
  @RequireRoles('viewer')
  async pricingConfig(@Req() req: Request) {
    return ok(this.pricing.getConfig(), correlationIdOf(req));
  }
}
