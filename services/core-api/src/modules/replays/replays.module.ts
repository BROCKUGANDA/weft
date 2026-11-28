import { Module } from '@nestjs/common';
import { ReplaysController } from './replays.controller';
import { RunsModule } from '../runs/runs.module';

@Module({
  imports: [RunsModule],
  controllers: [ReplaysController],
})
export class ReplaysModule {}
