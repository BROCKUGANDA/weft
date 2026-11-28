import { Module } from '@nestjs/common';
import { RunsController } from './runs.controller';
import { RunsRepository } from './runs.repository';
import { RunsService } from './runs.service';
import { RunEventStore } from './run-event-store';
import { AuditModule } from '../audit/audit.module';
import { WorkflowsModule } from '../workflows/workflows.module';
import { PoliciesModule } from '../policies/policies.module';
import { ApprovalsModule } from '../approvals/approvals.module';

/**
 * Run lifecycle endpoints plus the shared `RunEventStore` (exported for
 * traces/replays/collaboration modules).
 */
@Module({
  imports: [AuditModule, WorkflowsModule, PoliciesModule, ApprovalsModule],
  controllers: [RunsController],
  providers: [RunsRepository, RunsService, RunEventStore],
  exports: [RunsRepository, RunsService, RunEventStore],
})
export class RunsModule {}
