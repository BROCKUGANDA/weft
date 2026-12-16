import { Inject, Injectable } from '@nestjs/common';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import type { BillingAccount } from './billing.types';

@Injectable()
export class BillingRepository {
  constructor(@Inject(STORE) private readonly store: TenantStore) {}

  async findByOrganization(organizationId: string): Promise<BillingAccount | undefined> {
    const rows = await this.store.list<BillingAccount>('billing_accounts', {
      organizationId,
      limit: 2,
    });
    return rows[0];
  }

  async put(account: BillingAccount): Promise<void> {
    await this.store.put('billing_accounts', account);
  }
}
