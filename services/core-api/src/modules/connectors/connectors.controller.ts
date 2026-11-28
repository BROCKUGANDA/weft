import { Body, Controller, Delete, Get, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { connectConnectorSchema } from '@weft/validation-schemas';
import { RequireRoles } from '../../common/auth.guard';
import { tenantOf } from '../../common/tenant.guard';
import { correlationIdOf } from '../../common/correlation.middleware';
import { ok, pageFromRequest, paged } from '../../common/pagination';
import { ZodValidationPipe } from '../../common/validation';
import { ConnectorsService } from './connectors.service';

const rotateSchema = z.object({
  secret: z.string().min(1).optional(),
});

/**
 * Connector endpoints (contract group `connectors`). No response ever carries
 * secret material — only `credentialMetadata` with a fingerprint.
 */
@Controller('connectors')
export class ConnectorsController {
  constructor(private readonly connectors: ConnectorsService) {}

  @Get('catalog')
  @RequireRoles('viewer')
  async catalog(@Req() req: Request) {
    const page = pageFromRequest(req.query);
    const all = this.connectors.catalog();
    const start = page.cursor ? all.findIndex((e) => e.provider === page.cursor) + 1 : 0;
    const items = all.slice(Math.max(start, 0), Math.max(start, 0) + page.limit);
    const hasMore = Math.max(start, 0) + page.limit < all.length;
    return paged(
      items,
      { items, hasMore, ...(hasMore && items.length ? { nextCursor: items[items.length - 1]!.provider } : {}) },
      page.limit,
      correlationIdOf(req),
    );
  }

  @Get()
  @RequireRoles('viewer')
  async list(@Req() req: Request, @Query('provider') provider?: string) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.connectors.list(tenant.organizationId, { ...page, provider });
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Post()
  @RequireRoles('operator')
  async connect(
    @Req() req: Request,
    @Body(new ZodValidationPipe(connectConnectorSchema)) body: z.infer<typeof connectConnectorSchema>,
  ) {
    const tenant = tenantOf(req);
    const instance = await this.connectors.connect(tenant, body, correlationIdOf(req));
    return ok(instance, correlationIdOf(req));
  }

  @Get(':connectorId')
  @RequireRoles('viewer')
  async get(@Req() req: Request, @Param('connectorId') connectorId: string) {
    const tenant = tenantOf(req);
    return ok(await this.connectors.get(tenant.organizationId, connectorId), correlationIdOf(req));
  }

  @Post(':connectorId/test')
  @RequireRoles('operator')
  async test(@Req() req: Request, @Param('connectorId') connectorId: string) {
    const tenant = tenantOf(req);
    return ok(await this.connectors.test(tenant, connectorId, correlationIdOf(req)), correlationIdOf(req));
  }

  @Post(':connectorId/rotate')
  @RequireRoles('admin')
  async rotate(
    @Req() req: Request,
    @Param('connectorId') connectorId: string,
    @Body(new ZodValidationPipe(rotateSchema)) body: { secret?: string },
  ) {
    const tenant = tenantOf(req);
    return ok(await this.connectors.rotate(tenant, connectorId, body.secret, correlationIdOf(req)), correlationIdOf(req));
  }

  @Post(':connectorId/revoke')
  @RequireRoles('admin')
  async revoke(@Req() req: Request, @Param('connectorId') connectorId: string) {
    const tenant = tenantOf(req);
    return ok(await this.connectors.revoke(tenant, connectorId, correlationIdOf(req)), correlationIdOf(req));
  }

  @Get(':connectorId/usage')
  @RequireRoles('viewer')
  async usage(@Req() req: Request, @Param('connectorId') connectorId: string) {
    const tenant = tenantOf(req);
    return ok(await this.connectors.usage(tenant.organizationId, connectorId), correlationIdOf(req));
  }

  @Get(':connectorId/failures')
  @RequireRoles('viewer')
  async failures(@Req() req: Request, @Param('connectorId') connectorId: string) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.connectors.failures(tenant.organizationId, connectorId, page);
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Delete(':connectorId')
  @RequireRoles('admin')
  async remove(@Req() req: Request, @Param('connectorId') connectorId: string) {
    const tenant = tenantOf(req);
    await this.connectors.remove(tenant, connectorId, correlationIdOf(req));
    return ok({ deleted: true }, correlationIdOf(req));
  }
}
