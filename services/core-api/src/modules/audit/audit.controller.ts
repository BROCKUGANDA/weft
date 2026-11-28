import { Controller, Get, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuditService } from './audit.service';
import { correlationIdOf } from '../../common/correlation.middleware';
import { ok, pageFromRequest, paged } from '../../common/pagination';
import { RequireRoles } from '../../common/auth.guard';
import { tenantOf } from '../../common/tenant.guard';

/**
 * Audit trail endpoints (contract group `audit`). Both handlers require the
 * `admin` role; the listing is tenant-scoped and the export is redacted.
 */
@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @RequireRoles('admin')
  async list(@Req() req: Request) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.audit.list(tenant.organizationId, page);
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Get('export')
  @RequireRoles('admin')
  async exportTrail(@Req() req: Request) {
    const tenant = tenantOf(req);
    const bundle = await this.audit.export(tenant.organizationId);
    return ok(bundle, correlationIdOf(req));
  }
}
