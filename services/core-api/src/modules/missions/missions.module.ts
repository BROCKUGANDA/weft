import { Module } from '@nestjs/common';
import { MissionsController } from './missions.controller';
import { MissionsRepository } from './missions.repository';
import { MissionsService } from './missions.service';
import { BUILTIN_MISSION_TEMPLATES } from './mission-templates.data';
import { MissionTemplatesService } from './mission-templates.service';
import { AuditModule } from '../audit/audit.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { STORE } from '../../repositories/store.symbol';
import type { TenantStore } from '../../repositories/store.symbol';

@Module({
  imports: [AuditModule, WorkspacesModule],
  controllers: [MissionsController],
  providers: [
    MissionsRepository,
    MissionsService,
    {
      provide: MissionTemplatesService,
      inject: [STORE],
      useFactory: (store: TenantStore) => new MissionTemplatesService(store, BUILTIN_MISSION_TEMPLATES),
    },
  ],
  exports: [MissionsService, MissionTemplatesService],
})
export class MissionsModule {}
