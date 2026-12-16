import { Injectable } from '@nestjs/common';
import { ulid } from '../../common/ulid';
import { WeftException } from '../../common/weft-error';
import { AuditService } from '../audit/audit.service';
import { BillingRepository } from './billing.repository';
import { PaymentProvider } from './payment.provider';
import type {
  BillingAccess,
  BillingAccount,
  BillingCheckout,
  BillingPlanInfo,
  BillingView,
} from './billing.types';

const CACHE_TTL_MS = 15_000;
const DAY_MS = 86_400_000;

/**
 * Trial + subscription lifecycle.
 *
 * - A trial row is created lazily on first access; its length comes from
 *   `WEFT_TRIAL_MINUTES` (short demos/tests) or `WEFT_TRIAL_DAYS`
 *   (default 7).
 * - Once the trial ends (or a paid period lapses) the account is
 *   `expired`/`past_due`; `BillingAccessGuard` then makes the tenant
 *   read-only except for billing/auth routes.
 * - Checkout and verification go through `PaymentProvider`; without
 *   `PAYSTACK_SECRET_KEY` checkout refuses with WEFT-PLATFORM-001 rather
 *   than faking a payment.
 */
@Injectable()
export class BillingService {
  private readonly cache = new Map<string, { at: number; account: BillingAccount }>();

  constructor(
    private readonly repository: BillingRepository,
    private readonly payments: PaymentProvider,
    private readonly audit: AuditService,
  ) {}

  private trialDurationMs(): number {
    const minutes = Number(process.env.WEFT_TRIAL_MINUTES);
    if (Number.isFinite(minutes) && minutes > 0) return minutes * 60_000;
    const days = Number(process.env.WEFT_TRIAL_DAYS);
    return (Number.isFinite(days) && days > 0 ? days : 7) * DAY_MS;
  }

  private proPlan(): BillingPlanInfo {
    const plan = this.plans()[0];
    if (!plan) throw new Error('billing plan catalog is empty');
    return plan;
  }

  private plans(): BillingPlanInfo[] {
    const configured = Number(process.env.WEFT_PLAN_PRO_PRICE_USD);
    return [
      {
        id: 'pro',
        name: 'Pro',
        priceUsd: Number.isFinite(configured) && configured > 0 ? configured : 29,
        interval: 'month',
        description: 'Full platform access for one organization.',
        features: [
          'Unlimited workflow runs',
          'All connectors and context sources',
          'Full trace and evidence retention',
          'Approval gates with operation fingerprints',
        ],
      },
    ];
  }

  private remember(account: BillingAccount): BillingAccount {
    this.cache.set(account.organizationId, { at: Date.now(), account });
    return account;
  }

  /** Returns the organization's billing row, creating the trial on first access. */
  async getOrCreate(organizationId: string): Promise<BillingAccount> {
    const cached = this.cache.get(organizationId);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.account;

    const existing = await this.repository.findByOrganization(organizationId);
    if (existing) return this.remember(existing);

    const now = new Date();
    // Deterministic id from the organization: concurrent first requests upsert
    // the same row instead of racing the organization unique index.
    const account: BillingAccount = {
      id: `bil_${organizationId}`,
      organizationId,
      plan: 'trial',
      status: 'trialing',
      trialEndsAt: new Date(now.getTime() + this.trialDurationMs()).toISOString(),
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    await this.repository.put(account);
    return this.remember(account);
  }

  private evaluate(account: BillingAccount, now = Date.now()): { access: BillingAccess; account: BillingAccount } {
    const trialEnd = account.trialEndsAt ? Date.parse(account.trialEndsAt) : 0;
    const periodEnd = account.currentPeriodEnd ? Date.parse(account.currentPeriodEnd) : 0;
    const stamp = () => ({ ...account, updatedAt: new Date(now).toISOString() });

    if (account.status === 'active') {
      if (periodEnd && periodEnd <= now) {
        return { access: { allowed: false, reason: 'past_due' }, account: { ...stamp(), status: 'past_due' } };
      }
      return { access: { allowed: true }, account };
    }
    if (account.status === 'trialing') {
      if (trialEnd <= now) {
        return { access: { allowed: false, reason: 'trial_expired' }, account: { ...stamp(), status: 'expired' } };
      }
      return { access: { allowed: true }, account };
    }
    if (account.status === 'past_due') return { access: { allowed: false, reason: 'past_due' }, account };
    return { access: { allowed: false, reason: 'trial_expired' }, account };
  }

  /** Access state for the guard; persists status transitions once. */
  async access(organizationId: string): Promise<BillingAccess> {
    const account = await this.getOrCreate(organizationId);
    const evaluated = this.evaluate(account);
    if (evaluated.account.status !== account.status) {
      await this.repository.put(evaluated.account);
      this.remember(evaluated.account);
    }
    return evaluated.access;
  }

  async view(organizationId: string): Promise<BillingView> {
    const account = await this.getOrCreate(organizationId);
    const evaluated = this.evaluate(account);
    if (evaluated.account.status !== account.status) {
      await this.repository.put(evaluated.account);
      this.remember(evaluated.account);
    }
    const settled = evaluated.account;
    const trialDaysLeft = settled.trialEndsAt
      ? Math.max(0, Math.ceil((Date.parse(settled.trialEndsAt) - Date.now()) / DAY_MS))
      : 0;
    return {
      organizationId,
      plan: settled.plan,
      status: settled.status,
      ...(settled.trialEndsAt ? { trialEndsAt: settled.trialEndsAt } : {}),
      ...(settled.currentPeriodEnd ? { currentPeriodEnd: settled.currentPeriodEnd } : {}),
      trialDaysLeft,
      accessAllowed: evaluated.access.allowed,
      ...(evaluated.access.reason ? { accessReason: evaluated.access.reason } : {}),
      plans: this.plans(),
      paymentProvider: this.payments.configured ? 'paystack' : 'unconfigured',
    };
  }

  async checkout(
    tenant: { organizationId: string; userId: string },
    email: string,
    plan: string,
  ): Promise<BillingCheckout> {
    if (plan !== 'pro') throw WeftException.invalid(`Unknown billing plan: ${plan}`);
    if (!this.payments.configured) {
      throw new WeftException({
        code: 'WEFT-PLATFORM-001',
        message: 'Payments are not configured on this deployment.',
        severity: 'warning',
        retryable: false,
        recovery: 'An administrator must set PAYSTACK_SECRET_KEY on the API deployment and redeploy',
      });
    }
    await this.getOrCreate(tenant.organizationId);
    const price = this.proPlan().priceUsd;
    const reference = `weft_${ulid().toLowerCase()}`;
    const studioUrl = process.env.WEFT_STUDIO_URL ?? 'https://weft.aiazimara.com';
    const initialization = await this.payments.initialize({
      email,
      amountUsd: price,
      reference,
      callbackUrl: `${studioUrl}/billing?reference=${reference}`,
      metadata: { organizationId: tenant.organizationId, plan, userId: tenant.userId },
    });
    return {
      reference: initialization.reference,
      authorizationUrl: initialization.authorizationUrl,
      configured: true,
    };
  }

  async verify(
    tenant: { organizationId: string; userId: string },
    reference: string,
    correlationId?: string,
  ): Promise<BillingView> {
    if (!this.payments.configured) {
      throw new WeftException({
        code: 'WEFT-PLATFORM-001',
        message: 'Payments are not configured on this deployment.',
        severity: 'warning',
        retryable: false,
        recovery: 'An administrator must set PAYSTACK_SECRET_KEY on the API deployment and redeploy',
      });
    }
    const verification = await this.payments.verify(reference);
    if (!verification.ok) {
      throw WeftException.policyBlocked('Payment verification failed: the provider did not confirm this transaction.');
    }
    const plan = this.proPlan();
    if (Math.round(verification.amountUsd * 100) < Math.round(plan.priceUsd * 100)) {
      throw WeftException.policyBlocked(
        `Payment amount ${verification.amountUsd} ${verification.currency} is below the ${plan.name} plan price.`,
      );
    }
    const account = await this.getOrCreate(tenant.organizationId);
    const now = new Date();
    const activated: BillingAccount = {
      ...account,
      plan: 'pro',
      status: 'active',
      currentPeriodEnd: new Date(now.getTime() + 30 * DAY_MS).toISOString(),
      provider: 'paystack',
      providerReference: verification.reference,
      updatedAt: now.toISOString(),
    };
    await this.repository.put(activated);
    this.remember(activated);
    await this.audit
      .append(
        tenant.organizationId,
        {
          actorId: tenant.userId,
          actorType: 'user',
          action: 'billing.subscription_activated',
          targetType: 'billing_account',
          targetId: activated.id,
          outcome: 'success',
          metadata: { plan: 'pro', provider: 'paystack', reference: verification.reference },
        },
        correlationId,
      )
      .catch(() => undefined);
    return this.view(tenant.organizationId);
  }
}
