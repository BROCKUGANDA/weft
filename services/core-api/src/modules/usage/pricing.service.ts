import { Injectable } from '@nestjs/common';
import type { PricingConfig, PricingEntry } from '@weft/shared-types';
import { z } from 'zod';
import pricingJson from './pricing.config.json';
import { WeftException } from '../../common/weft-error';

const pricingEntrySchema = z.object({
  provider: z.string().min(2),
  model: z.string().min(1),
  promptUsdPer1M: z.number().nonnegative(),
  completionUsdPer1M: z.number().nonnegative(),
  effectiveFrom: z.string().datetime(),
  source: z.string().url(),
});

const pricingConfigSchema = z.object({
  version: z.string().min(1),
  effectiveFrom: z.string().datetime(),
  entries: z.array(pricingEntrySchema).min(1),
});

/**
 * The pricing configuration is the ONLY source of cost computation. It is a
 * replaceable data file (`pricing.config.json` next to this service); no
 * prices are hard-coded anywhere in code. The file is validated with zod at
 * load time so a broken config fails fast instead of mis-billing.
 */
@Injectable()
export class PricingService {
  private readonly config: PricingConfig;

  constructor() {
    this.config = pricingConfigSchema.parse(pricingJson);
  }

  version(): string {
    return this.config.version;
  }

  getConfig(): PricingConfig {
    return this.config;
  }

  entry(provider: string, model: string): PricingEntry | undefined {
    return this.config.entries.find(
      (entry) => entry.provider === provider && entry.model === model,
    );
  }

  /** Cost in USD for a token consumption event. Throws `WEFT-MODEL-001` when unpriced. */
  computeCost(provider: string, model: string, promptTokens: number, completionTokens: number): { costUsd: number; pricingConfigVersion: string } {
    const entry = this.entry(provider, model);
    if (!entry) {
      throw WeftException.invalid(
        `No pricing entry for ${provider}/${model}; add it to pricing.config.json`,
        'WEFT-MODEL-001',
        { provider, model, pricingConfigVersion: this.config.version },
      );
    }
    const costUsd =
      (promptTokens / 1_000_000) * entry.promptUsdPer1M +
      (completionTokens / 1_000_000) * entry.completionUsdPer1M;
    return { costUsd: round4(costUsd), pricingConfigVersion: this.config.version };
  }
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}
