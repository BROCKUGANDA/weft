import { Module } from '@nestjs/common';
import { ConnectorsController } from './connectors.controller';
import { ConnectorsRepository } from './connectors.repository';
import { ConnectorsService } from './connectors.service';
import { ToolRegistryService } from './tool-registry.service';
import { createSecretStore, InMemorySecretStore, WEFT_SECRET_STORE } from './secret-store';
import { AuditModule } from '../audit/audit.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';

/**
 * Connector endpoints, the static catalog, the secret store and the tool
 * registry used by agent/workflow validation.
 */
@Module({
  imports: [AuditModule, WorkspacesModule],
  controllers: [ConnectorsController],
  providers: [
    ConnectorsRepository,
    ConnectorsService,
    ToolRegistryService,
    { provide: WEFT_SECRET_STORE, useFactory: createSecretStore },
    { provide: InMemorySecretStore, useExisting: WEFT_SECRET_STORE },
  ],
  exports: [ToolRegistryService, WEFT_SECRET_STORE],
})
export class ConnectorsModule {}

export { WEFT_SECRET_STORE };
