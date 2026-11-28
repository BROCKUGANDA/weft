import { Body, Controller, Delete, Get, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { RequireRoles } from '../../common/auth.guard';
import { tenantOf } from '../../common/tenant.guard';
import { correlationIdOf } from '../../common/correlation.middleware';
import { ok, pageFromRequest, paged } from '../../common/pagination';
import { ZodValidationPipe } from '../../common/validation';
import { ContextService } from './context.service';

const sourceCreateSchema = z.object({
  workspaceId: z.string().min(1),
  name: z.string().min(2).max(160),
  kind: z.enum(['upload', 'url', 'database', 'repository', 'knowledge_base']),
  retentionDays: z.number().int().min(1).max(3650).optional(),
});

const documentUploadSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  content: z.string().min(1).max(2_000_000),
  contentType: z.string().max(120).optional(),
});

const querySchema = z.object({
  sourceId: z.string().min(1).optional(),
  query: z.string().min(2).max(2000),
  maxChunks: z.number().int().min(1).max(50).optional(),
});

const memoryCreateSchema = z.object({
  workspaceId: z.string().min(1),
  scope: z.enum(['mission', 'run', 'agent', 'organization', 'approved_reusable']),
  ownerId: z.string().min(1).optional(),
  source: z.string().min(1),
  content: z.string().min(1).max(100000),
  retentionDays: z.number().int().min(1).max(3650).default(90),
  accessScope: z.string().min(1).default('organization'),
  deletionPolicy: z.enum(['manual', 'expiry', 'auto_on_run_delete']).default('manual'),
});

/** Context + memory endpoints (contract group `context`). */
@Controller()
export class ContextController {
  constructor(private readonly context: ContextService) {}

  @Get('context/sources')
  @RequireRoles('viewer')
  async listSources(@Req() req: Request & { query: Record<string, unknown> }) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.context.listSources(tenant.organizationId, {
      ...page,
      workspaceId: typeof req.query.workspaceId === 'string' ? req.query.workspaceId : undefined,
    });
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Post('context/sources')
  @RequireRoles('operator')
  async createSource(
    @Req() req: Request,
    @Body(new ZodValidationPipe(sourceCreateSchema)) body: z.infer<typeof sourceCreateSchema>,
  ) {
    const tenant = tenantOf(req);
    return ok(await this.context.createSource(tenant, body, correlationIdOf(req)), correlationIdOf(req));
  }

  @Delete('context/sources/:sourceId')
  @RequireRoles('operator')
  async deleteSource(@Req() req: Request, @Param('sourceId') sourceId: string) {
    const tenant = tenantOf(req);
    await this.context.deleteSource(tenant, sourceId, correlationIdOf(req));
    return ok({ deleted: true }, correlationIdOf(req));
  }

  @Get('context/sources/:sourceId/documents')
  @RequireRoles('viewer')
  async listDocuments(@Req() req: Request, @Param('sourceId') sourceId: string) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.context.listDocuments(tenant.organizationId, sourceId, page);
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Post('context/sources/:sourceId/documents')
  @RequireRoles('operator')
  async uploadDocument(
    @Req() req: Request,
    @Param('sourceId') sourceId: string,
    @Body(new ZodValidationPipe(documentUploadSchema)) body: z.infer<typeof documentUploadSchema>,
  ) {
    const tenant = tenantOf(req);
    return ok(await this.context.uploadDocument(tenant, sourceId, body, correlationIdOf(req)), correlationIdOf(req));
  }

  @Post('context/query')
  @RequireRoles('viewer')
  async query(@Req() req: Request, @Body(new ZodValidationPipe(querySchema)) body: z.infer<typeof querySchema>) {
    const tenant = tenantOf(req);
    return ok(await this.context.query(tenant.organizationId, body), correlationIdOf(req));
  }

  @Get('memory')
  @RequireRoles('viewer')
  async listMemory(@Req() req: Request & { query: Record<string, unknown> }) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.context.listMemory(tenant.organizationId, {
      ...page,
      scope: typeof req.query.scope === 'string' ? req.query.scope : undefined,
    });
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Post('memory')
  @RequireRoles('operator')
  async createMemory(
    @Req() req: Request,
    @Body(new ZodValidationPipe(memoryCreateSchema)) body: z.infer<typeof memoryCreateSchema>,
  ) {
    const tenant = tenantOf(req);
    const record = await this.context.createMemory(tenant, body, correlationIdOf(req));
    return ok(record, correlationIdOf(req));
  }

  @Delete('memory/:memoryId')
  @RequireRoles('operator')
  async deleteMemory(@Req() req: Request, @Param('memoryId') memoryId: string) {
    const tenant = tenantOf(req);
    await this.context.deleteMemory(tenant, memoryId, correlationIdOf(req));
    return ok({ deleted: true }, correlationIdOf(req));
  }
}
