import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { evaluationRunSchema, evaluationSuiteSchema } from '@weft/validation-schemas';
import { RequireRoles } from '../../common/auth.guard';
import { tenantOf } from '../../common/tenant.guard';
import { correlationIdOf } from '../../common/correlation.middleware';
import { ok, pageFromRequest, paged } from '../../common/pagination';
import { ZodValidationPipe } from '../../common/validation';
import { EvaluationsService } from './evaluations.service';

/** Evaluation endpoints (contract group `evaluations`). */
@Controller('evaluations')
export class EvaluationsController {
  constructor(private readonly evaluations: EvaluationsService) {}

  @Get('suites')
  @RequireRoles('viewer')
  async listSuites(@Req() req: Request) {
    const tenant = tenantOf(req);
    const page = pageFromRequest(req.query);
    const result = await this.evaluations.listSuites(tenant.organizationId, page);
    return paged(result.items, result, page.limit, correlationIdOf(req));
  }

  @Post('suites')
  @RequireRoles('operator')
  async createSuite(
    @Req() req: Request,
    @Body(new ZodValidationPipe(evaluationSuiteSchema)) body: Parameters<typeof this.evaluations.createSuite>[1],
  ) {
    const tenant = tenantOf(req);
    const { suite } = await this.evaluations.createSuite(tenant, body, correlationIdOf(req));
    return ok(suite, correlationIdOf(req));
  }

  @Get('suites/:suiteId')
  @RequireRoles('viewer')
  async getSuite(@Req() req: Request, @Param('suiteId') suiteId: string) {
    const tenant = tenantOf(req);
    const { suite, cases } = await this.evaluations.getSuite(tenant.organizationId, suiteId);
    return ok({ ...suite, cases }, correlationIdOf(req));
  }

  @Post('runs')
  @RequireRoles('operator')
  async startRun(
    @Req() req: Request,
    @Body(new ZodValidationPipe(evaluationRunSchema)) body: Parameters<typeof this.evaluations.startRun>[1],
  ) {
    const tenant = tenantOf(req);
    return ok(await this.evaluations.startRun(tenant, body, correlationIdOf(req)), correlationIdOf(req));
  }

  @Get('runs/:evaluationRunId')
  @RequireRoles('viewer')
  async getRun(@Req() req: Request, @Param('evaluationRunId') evaluationRunId: string) {
    const tenant = tenantOf(req);
    return ok(await this.evaluations.getRun(tenant.organizationId, evaluationRunId), correlationIdOf(req));
  }

  @Get('runs/:evaluationRunId/compare')
  @RequireRoles('viewer')
  async compare(@Req() req: Request, @Param('evaluationRunId') evaluationRunId: string) {
    const tenant = tenantOf(req);
    return ok(await this.evaluations.compare(tenant.organizationId, evaluationRunId), correlationIdOf(req));
  }

  @Get('runs/:evaluationRunId/export')
  @RequireRoles('viewer')
  async exportRun(@Req() req: Request, @Param('evaluationRunId') evaluationRunId: string) {
    const tenant = tenantOf(req);
    return ok(await this.evaluations.export(tenant.organizationId, evaluationRunId), correlationIdOf(req));
  }
}
