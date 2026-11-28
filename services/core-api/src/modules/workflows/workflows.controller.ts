import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { saveWorkflowSchema } from '@weft/validation-schemas';
import { RequireRoles } from '../../common/auth.guard';
import { tenantOf } from '../../common/tenant.guard';
import { correlationIdOf } from '../../common/correlation.middleware';
import { ok, pageFromRequest, paged } from '../../common/pagination';
import { ZodValidationPipe } from '../../common/validation';
import { WorkflowsService } from './workflows.service';

const signedBundleSchema = z.object({
  format: z.literal('weft.workflow.bundle'),
  version: z.literal(1),
  workflowVersionId: z.string().min(1),
  contentHash: z.string().min(16),
  signature: z.string().min(16),
  exportedAt: z.string().datetime(),
  graph: z.object({
    nodes: z.array(z.record(z.unknown())),
    edges: z.array(z.record(z.unknown())),
  }),
  workspaceId: z.string().min(1).optional(),
});

const compareSchema = z.object({
  versionIdA: z.string().min(1),
  versionIdB: z.string().min(1),
});

/** Workflow endpoints (contract group `workflows`). */
@Controller('workflows')
export class WorkflowsController {
  constructor(private readonly workflows: WorkflowsService) {}

  @Post('import')
  @RequireRoles('operator')
  async import(
    @Req() req: Request,
    @Body(new ZodValidationPipe(signedBundleSchema)) body: z.infer<typeof signedBundleSchema>,
  ) {
    const tenant = tenantOf(req);
    const version = await this.workflows.importBundle(tenant, body as never, correlationIdOf(req));
    return ok(version, correlationIdOf(req));
  }

  @Post('compare')
  @RequireRoles('viewer')
  async compare(
    @Req() req: Request,
    @Body(new ZodValidationPipe(compareSchema)) body: { versionIdA: string; versionIdB: string },
  ) {
    const tenant = tenantOf(req);
    return ok(
      await this.workflows.compareVersions(tenant.organizationId, body.versionIdA, body.versionIdB),
      correlationIdOf(req),
    );
  }

  @Get()
  @RequireRoles('viewer')
  async list(@Req() req: Request) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.workflows.listDefinitions(tenant.organizationId, page);
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Post()
  @RequireRoles('operator')
  async create(
    @Req() req: Request,
    @Body(new ZodValidationPipe(saveWorkflowSchema)) body: z.infer<typeof saveWorkflowSchema>,
  ) {
    const tenant = tenantOf(req);
    const version = await this.workflows.createVersion(tenant, body, undefined, correlationIdOf(req));
    return ok(version, correlationIdOf(req));
  }

  @Get('versions/:workflowVersionId')
  @RequireRoles('viewer')
  async getVersion(@Req() req: Request, @Param('workflowVersionId') workflowVersionId: string) {
    const tenant = tenantOf(req);
    return ok(await this.workflows.getVersion(tenant.organizationId, workflowVersionId), correlationIdOf(req));
  }

  @Post('versions/:workflowVersionId/validate')
  @RequireRoles('viewer')
  async validate(@Req() req: Request, @Param('workflowVersionId') workflowVersionId: string) {
    const tenant = tenantOf(req);
    return ok(await this.workflows.validateVersion(tenant.organizationId, workflowVersionId), correlationIdOf(req));
  }

  @Post('versions/:workflowVersionId/publish')
  @RequireRoles('admin')
  async publish(@Req() req: Request, @Param('workflowVersionId') workflowVersionId: string) {
    const tenant = tenantOf(req);
    return ok(await this.workflows.publishVersion(tenant, workflowVersionId, correlationIdOf(req)), correlationIdOf(req));
  }

  @Post('versions/:workflowVersionId/export')
  @RequireRoles('viewer')
  async exportBundle(@Req() req: Request, @Param('workflowVersionId') workflowVersionId: string) {
    const tenant = tenantOf(req);
    return ok(await this.workflows.exportBundle(tenant.organizationId, workflowVersionId), correlationIdOf(req));
  }

  @Get(':workflowId')
  @RequireRoles('viewer')
  async getDefinition(@Req() req: Request, @Param('workflowId') workflowId: string) {
    const tenant = tenantOf(req);
    return ok(await this.workflows.getDefinition(tenant.organizationId, workflowId), correlationIdOf(req));
  }

  @Post(':workflowId/versions')
  @RequireRoles('operator')
  async saveVersion(
    @Req() req: Request,
    @Param('workflowId') workflowId: string,
    @Body(new ZodValidationPipe(saveWorkflowSchema)) body: z.infer<typeof saveWorkflowSchema>,
  ) {
    const tenant = tenantOf(req);
    const version = await this.workflows.createVersion(tenant, body, workflowId, correlationIdOf(req));
    return ok(version, correlationIdOf(req));
  }

  @Get(':workflowId/versions')
  @RequireRoles('viewer')
  async listVersions(@Req() req: Request, @Param('workflowId') workflowId: string) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.workflows.listVersions(tenant.organizationId, workflowId, page);
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }
}
