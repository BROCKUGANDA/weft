import { Module } from '@nestjs/common';
import { CollaborationController } from './collaboration.controller';
import { CollaborationRepository } from './collaboration.repository';
import { CollaborationService } from './collaboration.service';

@Module({
  controllers: [CollaborationController],
  providers: [CollaborationRepository, CollaborationService],
  exports: [CollaborationService],
})
export class CollaborationModule {}
