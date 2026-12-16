import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { BillingController } from './billing.controller';
import { BillingRepository } from './billing.repository';
import { BillingService } from './billing.service';
import { PaymentProvider } from './payment.provider';

/**
 * Trial + subscription billing. Exported so the global
 * `BillingAccessGuard` can assert trial/plan access on tenant routes.
 */
@Module({
  imports: [AuditModule],
  controllers: [BillingController],
  providers: [BillingService, BillingRepository, PaymentProvider],
  exports: [BillingService],
})
export class BillingModule {}
