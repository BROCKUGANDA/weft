import { Module } from '@nestjs/common';
import { EvaluationsController } from './evaluations.controller';
import { EvaluationsRepository } from './evaluations.repository';
import { EvaluationsService } from './evaluations.service';
import { AgentRuntimeHttpClient } from '../runs/agent-runtime.client';
import { AuditModule } from '../audit/audit.module';
import { AgentsModule } from '../agents/agents.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';

@Module({
  imports: [AuditModule, WorkspacesModule, AgentsModule],
  controllers: [EvaluationsController],
  providers: [
    EvaluationsRepository,
    EvaluationsService,
    { provide: AgentRuntimeHttpClient, useFactory: () => new AgentRuntimeHttpClient() },
  ],
})
export class EvaluationsModule {}
