import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { billingCheckoutSchema, billingVerifySchema } from '@weft/validation-schemas';
import { RequireRoles, authOf } from '../../common/auth.guard';
import { tenantOf } from '../../common/tenant.guard';
import { correlationIdOf } from '../../common/correlation.middleware';
import { ok } from '../../common/pagination';
import { ZodValidationPipe } from '../../common/validation';
import { BillingService } from './billing.service';

/** Billing endpoints (contract group `billing`). */
@Controller('billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  @RequireRoles('viewer')
  async view(@Req() req: Request) {
    const tenant = tenantOf(req);
    return ok(await this.billing.view(tenant.organizationId), correlationIdOf(req));
  }

  @Post('checkout')
  @RequireRoles('owner')
  async checkout(@Req() req: Request, @Body(new ZodValidationPipe(billingCheckoutSchema)) body: { plan: string }) {
    const tenant = tenantOf(req);
    const principal = authOf(req);
    return ok(
      await this.billing.checkout(tenant, principal.email, body.plan),
      correlationIdOf(req),
    );
  }

  @Post('verify')
  @RequireRoles('owner')
  async verify(@Req() req: Request, @Body(new ZodValidationPipe(billingVerifySchema)) body: { reference: string }) {
    const tenant = tenantOf(req);
    return ok(await this.billing.verify(tenant, body.reference, correlationIdOf(req)), correlationIdOf(req));
  }
}
