import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PUBLIC_KEY } from './auth.guard';
import { WeftException } from './weft-error';
import { BillingService } from '../modules/billing/billing.service';

const ALLOWED_PREFIXES = ['/billing', '/auth', '/platform'];

/**
 * Trial/plan enforcement for tenant routes, registered after the tenant and
 * rate-limit guards. While a trial is active (or a plan is paid) every route
 * is allowed. Once it ends the tenant becomes read-only: GETs keep working so
 * the shell and the upgrade page stay usable, while every mutation outside
 * /billing and /auth is refused with WEFT-POLICY-001.
 */
@Injectable()
export class BillingAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly billing: BillingService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<{
      method?: string;
      path?: string;
      url?: string;
      'weft.tenant'?: { organizationId: string };
    }>();
    const tenant = request['weft.tenant'];
    if (!tenant?.organizationId) return true;

    const method = (request.method ?? 'GET').toUpperCase();
    const path = (request.path ?? request.url ?? '').replace(/^\/api\/v1/, '');
    if (method === 'GET' || ALLOWED_PREFIXES.some((prefix) => path.startsWith(prefix))) return true;

    const access = await this.billing.access(tenant.organizationId);
    if (access.allowed) return true;
    throw new WeftException({
      code: 'WEFT-POLICY-001',
      message:
        access.reason === 'past_due'
          ? 'The subscription payment is past due. Renew at /billing to keep making changes.'
          : 'The trial has ended. Upgrade at /billing to keep making changes.',
      severity: 'warning',
      retryable: false,
      details: { reason: access.reason ?? 'trial_expired', upgradePath: '/billing' },
      recovery: 'An organization owner can upgrade the plan on the Billing page',
    });
  }
}
