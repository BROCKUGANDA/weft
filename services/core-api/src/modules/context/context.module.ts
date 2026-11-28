import { Module } from '@nestjs/common';
import { ContextController } from './context.controller';
import { ContextRepository } from './context.repository';
import { ContextService } from './context.service';
import { AuditModule } from '../audit/audit.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';

@Module({
  imports: [AuditModule, WorkspacesModule],
  controllers: [ContextController],
  providers: [ContextRepository, ContextService],
})
export class ContextModule {}
