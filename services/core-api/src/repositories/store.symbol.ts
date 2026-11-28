/** Injection token for the tenant-scoped store. */
export const STORE = 'WEFT_TENANT_STORE';

/** Re-exported for repositories that inject the token with a typed store. */
export type { TenantStore, ListQuery } from './store';
