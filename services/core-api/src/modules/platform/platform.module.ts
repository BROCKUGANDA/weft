import { Module } from '@nestjs/common';
import { PlatformController } from './platform.controller';
import { RunsModule } from '../runs/runs.module';

@Module({
  imports: [RunsModule],
  controllers: [PlatformController],
})
export class PlatformModule {}
