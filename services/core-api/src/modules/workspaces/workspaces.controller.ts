import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { RequireRoles } from '../../common/auth.guard';
import { tenantOf } from '../../common/tenant.guard';
import { correlationIdOf } from '../../common/correlation.middleware';
import { ok, pageFromRequest, paged } from '../../common/pagination';
import { ZodValidationPipe } from '../../common/validation';
import { WorkspacesService } from './workspaces.service';

const workspaceCreateSchema = z.object({
  name: z.string().min(2).max(160),
  description: z.string().max(2000).optional(),
});

const workspacePatchSchema = z.object({
  name: z.string().min(2).max(160).optional(),
  description: z.string().max(2000).optional(),
  baseRevision: z.number().int().nonnegative().optional(),
});

/** Workspace endpoints (contract group `workspaces`). */
@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Get()
  @RequireRoles('viewer')
  async list(@Req() req: Request) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.workspaces.list(tenant.organizationId, page);
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Post()
  @RequireRoles('operator')
  async create(
    @Req() req: Request,
    @Body(new ZodValidationPipe(workspaceCreateSchema)) body: { name: string; description?: string },
  ) {
    const tenant = tenantOf(req);
    const workspace = await this.workspaces.create(tenant, body, correlationIdOf(req));
    return ok(workspace, correlationIdOf(req));
  }

  @Get(':workspaceId')
  @RequireRoles('viewer')
  async get(@Req() req: Request, @Param('workspaceId') workspaceId: string) {
    const tenant = tenantOf(req);
    return ok(await this.workspaces.get(tenant.organizationId, workspaceId), correlationIdOf(req));
  }

  @Patch(':workspaceId')
  @RequireRoles('operator')
  async update(
    @Req() req: Request,
    @Param('workspaceId') workspaceId: string,
    @Body(new ZodValidationPipe(workspacePatchSchema)) body: { name?: string; description?: string; baseRevision?: number },
  ) {
    const tenant = tenantOf(req);
    const workspace = await this.workspaces.update(
      tenant,
      workspaceId,
      body,
      body.baseRevision,
      correlationIdOf(req),
    );
    return ok(workspace, correlationIdOf(req));
  }

  @Delete(':workspaceId')
  @RequireRoles('owner')
  async remove(@Req() req: Request, @Param('workspaceId') workspaceId: string) {
    const tenant = tenantOf(req);
    await this.workspaces.remove(tenant, workspaceId, correlationIdOf(req));
    return ok({ deleted: true }, correlationIdOf(req));
  }
}
