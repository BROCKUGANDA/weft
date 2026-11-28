import { Module } from '@nestjs/common';
import { WorkflowsController } from './workflows.controller';
import { WorkflowsRepository } from './workflows.repository';
import { WorkflowsService } from './workflows.service';
import { AuditModule } from '../audit/audit.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { ConnectorsModule } from '../connectors/connectors.module';
import { AgentsModule } from '../agents/agents.module';
import { AgentsService } from '../agents/agents.service';
import { WEFT_AGENT_LOOKUP } from './workflows.service';

@Module({
  imports: [AuditModule, WorkspacesModule, ConnectorsModule, AgentsModule],
  controllers: [WorkflowsController],
  providers: [
    WorkflowsRepository,
    WorkflowsService,
    {
      provide: WEFT_AGENT_LOOKUP,
      useFactory: (agents: AgentsService) => ({
        listAgentVersions: (organizationId: string) => agents.listAgentVersionEntries(organizationId),
      }),
      inject: [AgentsService],
    },
  ],
  exports: [WorkflowsService, WorkflowsRepository],
})
export class WorkflowsModule {}
