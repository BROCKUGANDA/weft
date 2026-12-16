import { Injectable } from '@nestjs/common';

export interface CheckoutInitialization {
  authorizationUrl: string;
  reference: string;
}

export interface PaymentVerification {
  ok: boolean;
  reference: string;
  amountUsd: number;
  currency: string;
  email: string;
  paidAt?: string;
}

/**
 * Paystack payment provider. Configured exclusively through
 * `PAYSTACK_SECRET_KEY` (never logged, never returned to clients); when it is
 * absent every call refuses instead of pretending a payment happened.
 */
@Injectable()
export class PaymentProvider {
  private readonly secret = process.env.PAYSTACK_SECRET_KEY;
  private readonly currency = process.env.WEFT_BILLING_CURRENCY ?? 'USD';
  private readonly apiBase = process.env.PAYSTACK_API_BASE ?? 'https://api.paystack.co';

  get configured(): boolean {
    return Boolean(this.secret);
  }

  get name(): string {
    return this.configured ? 'paystack' : 'unconfigured';
  }

  get currencyCode(): string {
    return this.currency;
  }

  async initialize(input: {
    email: string;
    amountUsd: number;
    reference: string;
    callbackUrl: string;
    metadata?: Record<string, unknown>;
  }): Promise<CheckoutInitialization> {
    if (!this.secret) throw new Error('payment provider is not configured');
    const response = await fetch(`${this.apiBase}/transaction/initialize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.secret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: input.email,
        amount: Math.round(input.amountUsd * 100),
        currency: this.currency,
        reference: input.reference,
        callback_url: input.callbackUrl,
        metadata: input.metadata ?? {},
      }),
    });
    const body = (await response.json().catch(() => ({}))) as {
      status?: boolean;
      data?: { authorization_url?: string };
    };
    if (!response.ok || !body.status || !body.data?.authorization_url) {
      throw new Error(`payment provider rejected checkout (HTTP ${response.status})`);
    }
    return { authorizationUrl: body.data.authorization_url, reference: input.reference };
  }

  async verify(reference: string): Promise<PaymentVerification> {
    if (!this.secret) throw new Error('payment provider is not configured');
    const response = await fetch(`${this.apiBase}/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${this.secret}` },
    });
    const body = (await response.json().catch(() => ({}))) as {
      status?: boolean;
      data?: {
        status?: string;
        reference?: string;
        amount?: number;
        currency?: string;
        customer?: { email?: string };
        paid_at?: string;
      };
    };
    if (!response.ok || !body.status || !body.data) {
      throw new Error(`payment provider verification failed (HTTP ${response.status})`);
    }
    const amountSubunits = body.data.amount ?? 0;
    return {
      ok: body.data.status === 'success',
      reference: body.data.reference ?? reference,
      amountUsd: amountSubunits / 100,
      currency: body.data.currency ?? this.currency,
      email: body.data.customer?.email ?? '',
      ...(body.data.paid_at ? { paidAt: body.data.paid_at } : {}),
    };
  }
}
