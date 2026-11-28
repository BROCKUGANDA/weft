import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { RequireRoles } from '../../common/auth.guard';
import { tenantOf } from '../../common/tenant.guard';
import { correlationIdOf } from '../../common/correlation.middleware';
import { ok } from '../../common/pagination';
import { ZodValidationPipe } from '../../common/validation';
import { RunsService } from '../runs/runs.service';
import { RunEventStore } from '../runs/run-event-store';
import { WeftException } from '../../common/weft-error';

const branchSchema = z.object({
  checkpointId: z.string().min(1).optional(),
  reason: z.string().max(2000).optional(),
});

export interface ReplayCheckpoint {
  eventId: string;
  sequence: number;
  state: string;
  createdAt: string;
  reason?: string;
}

export interface ReplayTimeline {
  runId: string;
  workflowVersionId: string;
  state: string;
  generatedAt: string;
  checkpoints: ReplayCheckpoint[];
  events: Array<{ eventId: string; sequence: number; type: string; occurredAt: string; nodeId?: string; meta?: Record<string, unknown> }>;
}

/**
 * Replay endpoints (contract group `replays`). Timelines are reconstructed
 * from stored event envelopes only; branching always creates a new run and
 * never mutates the original.
 */
@Controller('replays')
export class ReplaysController {
  constructor(
    private readonly runs: RunsService,
    private readonly events: RunEventStore,
  ) {}

  @Get(':runId')
  @RequireRoles('viewer')
  async timeline(@Req() req: Request, @Param('runId') runId: string) {
    const tenant = tenantOf(req);
    const run = await this.runs.get(tenant.organizationId, runId);
    const envelopes = await this.events.listAll(tenant.organizationId, runId);
    return ok(
      {
        runId,
        workflowVersionId: run.workflowVersionId,
        state: run.state,
        generatedAt: new Date().toISOString(),
        checkpoints: run.checkpoints,
        events: envelopes.map((envelope) => ({
          eventId: envelope.eventId,
          sequence: envelope.sequence,
          type: envelope.type,
          occurredAt: envelope.occurredAt,
          ...(envelope.nodeId ? { nodeId: envelope.nodeId } : {}),
          ...(envelope.meta ? { meta: envelope.meta } : {}),
        })),
      } satisfies ReplayTimeline,
      correlationIdOf(req),
    );
  }

  @Get(':runId/checkpoints')
  @RequireRoles('viewer')
  async checkpoints(@Req() req: Request, @Param('runId') runId: string) {
    const tenant = tenantOf(req);
    const checkpoints = await this.runs.checkpoints(tenant.organizationId, runId);
    return ok({ runId, checkpoints }, correlationIdOf(req));
  }

  @Post(':runId/branch')
  @RequireRoles('operator')
  async branch(
    @Req() req: Request,
    @Param('runId') runId: string,
    @Body(new ZodValidationPipe(branchSchema)) body: { checkpointId?: string; reason?: string },
  ) {
    const tenant = tenantOf(req);
    const branch = await this.runs.branchFromCheckpoint(tenant, runId, body.checkpointId, correlationIdOf(req));
    return ok(branch, correlationIdOf(req));
  }
}

export { WeftException };
