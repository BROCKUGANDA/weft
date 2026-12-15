import { Module } from '@nestjs/common';
import { AgentsController } from './agents.controller';
import { AgentsRepository } from './agents.repository';
import { AgentsService } from './agents.service';
import { AgentTemplatesService } from './agent-templates.service';
import { AuditModule } from '../audit/audit.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { ConnectorsModule } from '../connectors/connectors.module';
import { PoliciesModule } from '../policies/policies.module';

@Module({
  imports: [AuditModule, WorkspacesModule, ConnectorsModule, PoliciesModule],
  controllers: [AgentsController],
  providers: [AgentsRepository, AgentsService, AgentTemplatesService],
  exports: [AgentsService, AgentTemplatesService, AgentsRepository],
})
export class AgentsModule {}
