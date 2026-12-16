'use client';

import { Suspense, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { Glyph } from '@/components/glyph/Glyph';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { useBilling, useBillingCheckout, useBillingVerify } from '@/lib/api/queries';
import { useToast } from '@/components/ui/Toast';
import { isApiError } from '@/lib/api/client';
import { formatRelativeTime } from '@/lib/format';

function BillingContent() {
  const searchParams = useSearchParams();
  const reference = searchParams.get('reference');
  const billing = useBilling();
  const checkout = useBillingCheckout();
  const verify = useBillingVerify();
  const { showToast } = useToast();
  const verifiedReference = useRef<string | null>(null);

  // Paystack redirects back with ?reference=…: verify exactly once per
  // reference. The backend re-checks the amount with the provider, so a
  // tampered reference cannot activate anything.
  useEffect(() => {
    if (!reference || verifiedReference.current === reference) return;
    verifiedReference.current = reference;
    verify.mutate(reference, {
      onSuccess: () => showToast({ title: 'Subscription activated', tone: 'success' }),
      onError: (error) =>
        showToast({
          title: 'Payment verification failed',
          description: error instanceof Error ? error.message : undefined,
          correlationId: isApiError(error) ? error.correlationId : undefined,
          tone: 'error',
        }),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reference]);

  const startCheckout = () => {
    checkout.mutate(undefined, {
      onSuccess: (result) => {
        if (result.authorizationUrl) {
          window.location.assign(result.authorizationUrl);
          return;
        }
        showToast({
          title: 'Checkout created',
          description: `Payment reference ${result.reference}`,
          tone: 'success',
        });
      },
      onError: (error) =>
        showToast({
          title: 'Checkout unavailable',
          description: error instanceof Error ? error.message : undefined,
          correlationId: isApiError(error) ? error.correlationId : undefined,
          tone: 'error',
        }),
    });
  };

  const view = billing.data;

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="font-display type-heading-1 text-text-primary">Billing</h1>
        <p className="type-body text-text-secondary">
          Trial, plan and payment for this organization. During the trial everything is open;
          afterwards the organization becomes read-only until an owner upgrades.
        </p>
      </header>

      <DataBoundary
        sectionName="Billing"
        state={queryState(
          { isPending: billing.isPending, isError: billing.isError, error: billing.error, data: view },
          (v) => v.plans.length === 0,
        )}
        empty={
          <EmptyState
            glyph="governance/policy"
            title="No plans available"
            explanation="The plan catalog is empty on this deployment."
          />
        }
      >
        {view && (
          <>
            <section
              aria-label="Current plan"
              className="rounded-md border border-border bg-surface-raised p-5"
            >
              <div className="flex flex-wrap items-center gap-3">
                <Glyph name="governance/policy" size={18} className="text-accent" />
                <h2 className="type-heading-3 text-text-primary">
                  {view.plan === 'trial' ? 'Trial' : 'Pro'}
                </h2>
                <Badge>{view.status.replace(/_/g, ' ')}</Badge>
                {!view.accessAllowed && <Badge>read-only</Badge>}
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 type-body-small">
                <dt className="text-text-tertiary">Trial</dt>
                <dd className="text-text-primary">
                  {view.status === 'trialing'
                    ? `${view.trialDaysLeft} day${view.trialDaysLeft === 1 ? '' : 's'} left${
                        view.trialEndsAt ? ` (ends ${formatRelativeTime(view.trialEndsAt)})` : ''
                      }`
                    : view.trialEndsAt
                      ? `ended ${formatRelativeTime(view.trialEndsAt)}`
                      : 'not started'}
                </dd>
                {view.currentPeriodEnd && (
                  <>
                    <dt className="text-text-tertiary">Paid through</dt>
                    <dd className="text-text-primary">{formatRelativeTime(view.currentPeriodEnd)}</dd>
                  </>
                )}
                <dt className="text-text-tertiary">Access</dt>
                <dd className="text-text-primary">
                  {view.accessAllowed
                    ? 'Full access'
                    : view.accessReason === 'past_due'
                      ? 'Read-only — payment past due'
                      : 'Read-only — trial ended'}
                </dd>
                <dt className="text-text-tertiary">Payment provider</dt>
                <dd className="text-text-primary">
                  {view.paymentProvider === 'paystack' ? 'Paystack' : 'Not configured'}
                </dd>
              </dl>
              {!view.accessAllowed && (
                <p className="mt-4 flex items-start gap-2 rounded-md border border-warning/40 bg-surface p-3 type-body-small text-text-secondary">
                  <Glyph name="states/warning" size={14} className="mt-0.5 shrink-0 text-warning" />
                  New runs and edits are blocked for this organization. Existing data stays readable.
                  Upgrade below to restore full access.
                </p>
              )}
            </section>

            <section aria-label="Plans" className="grid gap-4 md:grid-cols-2">
              {view.plans.map((plan) => (
                <article
                  key={plan.id}
                  className="flex flex-col gap-3 rounded-md border border-border bg-surface-raised p-5"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="type-heading-3 text-text-primary">{plan.name}</h3>
                    <p className="type-heading-3 text-text-primary">
                      ${plan.priceUsd}
                      <span className="type-body-small font-normal text-text-tertiary"> / {plan.interval}</span>
                    </p>
                  </div>
                  <p className="type-body-small text-text-secondary">{plan.description}</p>
                  <ul className="flex flex-col gap-1.5">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2 type-body-small text-text-secondary">
                        <Glyph name="states/success" size={12} className="mt-1 shrink-0 text-success" />
                        {feature}
                      </li>
                    ))}
                  </ul>
                  <Button
                    variant="primary"
                    className="mt-2 self-start"
                    loading={checkout.isPending}
                    disabled={view.paymentProvider === 'unconfigured'}
                    onClick={startCheckout}
                  >
                    Upgrade
                  </Button>
                  {view.paymentProvider === 'unconfigured' && (
                    <p className="type-caption text-text-tertiary">
                      Payments are not configured on this deployment, so checkout is disabled.
                      An administrator can enable Paystack with a server-side secret key.
                    </p>
                  )}
                </article>
              ))}
            </section>
          </>
        )}
      </DataBoundary>
    </div>
  );
}

export default function BillingPage() {
  return (
    <Suspense fallback={null}>
      <BillingContent />
    </Suspense>
  );
}
