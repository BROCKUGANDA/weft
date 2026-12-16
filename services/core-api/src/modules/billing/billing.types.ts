/** Billing domain types shared by the repository, service and controller. */

export type BillingPlan = 'trial' | 'pro';
export type BillingStatus = 'trialing' | 'active' | 'past_due' | 'canceled' | 'expired';

export interface BillingAccount {
  id: string;
  organizationId: string;
  plan: BillingPlan;
  status: BillingStatus;
  trialEndsAt?: string;
  currentPeriodEnd?: string;
  provider?: string;
  providerReference?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BillingPlanInfo {
  id: 'pro';
  name: string;
  priceUsd: number;
  interval: 'month';
  description: string;
  features: string[];
}

export interface BillingAccess {
  allowed: boolean;
  /** Set when the tenant is past its trial / payment window. */
  reason?: 'trial_expired' | 'past_due';
}

export interface BillingView {
  organizationId: string;
  plan: BillingPlan;
  status: BillingStatus;
  trialEndsAt?: string;
  currentPeriodEnd?: string;
  /** Whole days remaining, 0 once the trial is over. */
  trialDaysLeft: number;
  accessAllowed: boolean;
  accessReason?: BillingAccess['reason'];
  plans: BillingPlanInfo[];
  paymentProvider: 'paystack' | 'unconfigured';
}

export interface BillingCheckout {
  reference: string;
  authorizationUrl?: string;
  configured: boolean;
}
