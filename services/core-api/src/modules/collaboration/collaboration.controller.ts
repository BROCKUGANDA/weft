import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { RequireRoles } from '../../common/auth.guard';
import { tenantOf } from '../../common/tenant.guard';
import { correlationIdOf } from '../../common/correlation.middleware';
import { ok } from '../../common/pagination';
import { ZodValidationPipe } from '../../common/validation';
import { CollaborationService } from './collaboration.service';

const createSessionSchema = z.object({
  workspaceId: z.string().optional(),
  name: z.string().min(1).max(160).optional(),
});

const commentSchema = z.object({
  body: z.string().min(1).max(8000),
  nodeId: z.string().optional(),
  edgeId: z.string().optional(),
  idempotencyKey: z.string().min(8).max(200).optional(),
});

const annotationSchema = z.object({
  nodeId: z.string().min(1),
  position: z.object({ x: z.number(), y: z.number(), z: z.number() }),
  body: z.string().min(1).max(8000),
  idempotencyKey: z.string().min(8).max(200).optional(),
});

const resolveSchema = z.object({
  conflictId: z.string().min(1),
  resolution: z.enum(['accept_local', 'accept_remote', 'merge']),
  baseRevision: z.number().int().nonnegative().optional(),
});

/** Collaboration endpoints (contract group `collaboration`). */
@Controller('collaboration')
export class CollaborationController {
  constructor(private readonly collaboration: CollaborationService) {}

  @Post('sessions')
  @RequireRoles('viewer')
  async create(@Req() req: Request, @Body(new ZodValidationPipe(createSessionSchema)) body: z.infer<typeof createSessionSchema>) {
    const tenant = tenantOf(req);
    return ok(await this.collaboration.createSession(tenant, body), correlationIdOf(req));
  }

  @Get('sessions/:sessionId')
  @RequireRoles('viewer')
  async get(@Req() req: Request, @Param('sessionId') sessionId: string) {
    const tenant = tenantOf(req);
    return ok(await this.collaboration.getSession(tenant.organizationId, sessionId), correlationIdOf(req));
  }

  @Post('sessions/:sessionId/comments')
  @RequireRoles('viewer')
  async comment(
    @Req() req: Request,
    @Param('sessionId') sessionId: string,
    @Body(new ZodValidationPipe(commentSchema)) body: z.infer<typeof commentSchema>,
  ) {
    const tenant = tenantOf(req);
    return ok(await this.collaboration.addComment(tenant, sessionId, body), correlationIdOf(req));
  }

  @Post('sessions/:sessionId/annotations')
  @RequireRoles('viewer')
  async annotate(
    @Req() req: Request,
    @Param('sessionId') sessionId: string,
    @Body(new ZodValidationPipe(annotationSchema)) body: z.infer<typeof annotationSchema>,
  ) {
    const tenant = tenantOf(req);
    return ok(await this.collaboration.addAnnotation(tenant, sessionId, body), correlationIdOf(req));
  }

  @Get('sessions/:sessionId/conflicts')
  @RequireRoles('viewer')
  async conflicts(@Req() req: Request, @Param('sessionId') sessionId: string) {
    const tenant = tenantOf(req);
    return ok(await this.collaboration.listConflicts(tenant.organizationId, sessionId), correlationIdOf(req));
  }

  @Post('sessions/:sessionId/resolve')
  @RequireRoles('operator')
  async resolve(
    @Req() req: Request,
    @Param('sessionId') _sessionId: string,
    @Body(new ZodValidationPipe(resolveSchema)) body: z.infer<typeof resolveSchema>,
  ) {
    const tenant = tenantOf(req);
    return ok(
      await this.collaboration.resolveConflict(tenant, body.conflictId, body.resolution, body.baseRevision),
      correlationIdOf(req),
    );
  }
}
