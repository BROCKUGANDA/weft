import { Module } from '@nestjs/common';
import { PoliciesController } from './policies.controller';
import { PoliciesRepository } from './policies.repository';
import { PoliciesService } from './policies.service';
import { AuthorizationService } from './authorization.service';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [AuditModule],
  controllers: [PoliciesController],
  providers: [PoliciesRepository, PoliciesService, AuthorizationService],
  exports: [PoliciesService, AuthorizationService],
})
export class PoliciesModule {}
