import { Module } from '@nestjs/common';
import { UsageController } from './usage.controller';
import { UsageService } from './usage.service';
import { PricingService } from './pricing.service';
import { RunsModule } from '../runs/runs.module';

export const WEFT_PRICING_VERSION = 'WEFT_PRICING_VERSION';

/**
 * Usage & cost endpoints. Pricing comes exclusively from
 * `src/modules/usage/pricing.config.json` (replaceable, versioned).
 */
@Module({
  imports: [RunsModule],
  controllers: [UsageController],
  providers: [
    UsageService,
    PricingService,
    {
      provide: WEFT_PRICING_VERSION,
      useFactory: (pricing: PricingService) => pricing.version(),
      inject: [PricingService],
    },
  ],
  exports: [UsageService, PricingService, WEFT_PRICING_VERSION],
})
export class UsageModule {}
