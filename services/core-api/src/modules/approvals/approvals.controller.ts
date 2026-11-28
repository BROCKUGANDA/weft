import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { approvalDecisionSchema } from '@weft/validation-schemas';
import { RequireRoles } from '../../common/auth.guard';
import { tenantOf } from '../../common/tenant.guard';
import { correlationIdOf } from '../../common/correlation.middleware';
import { ok, pageFromRequest, paged } from '../../common/pagination';
import { ZodValidationPipe } from '../../common/validation';
import { ApprovalsService } from './approvals.service';

/** Approval endpoints (contract group `approvals`). */
@Controller('approvals')
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Get()
  @RequireRoles('viewer')
  async list(@Req() req: Request & { query: Record<string, unknown> }) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.approvals.list(tenant.organizationId, {
      ...page,
      state: typeof req.query.state === 'string' ? req.query.state : undefined,
    });
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Get(':approvalId')
  @RequireRoles('viewer')
  async get(@Req() req: Request, @Param('approvalId') approvalId: string) {
    const tenant = tenantOf(req);
    return ok(await this.approvals.get(tenant.organizationId, approvalId), correlationIdOf(req));
  }

  @Post(':approvalId/decision')
  @RequireRoles('reviewer')
  async decide(
    @Req() req: Request,
    @Param('approvalId') approvalId: string,
    @Body(new ZodValidationPipe(approvalDecisionSchema)) body: Parameters<typeof this.approvals.decide>[2],
  ) {
    const tenant = tenantOf(req);
    return ok(await this.approvals.decide(tenant, approvalId, body, correlationIdOf(req)), correlationIdOf(req));
  }
}
