-- 0007_billing.sql
-- Billing accounts: one row per organization. A trial is created lazily on
-- first billing access (WEFT_TRIAL_DAYS, default 7; WEFT_TRIAL_MINUTES
-- overrides for short demos). Once the trial ends without an active paid
-- plan the BillingAccessGuard makes the tenant read-only except for
-- /billing and /auth, and the studio shows the upgrade path.
--
-- Idempotent: IF NOT EXISTS / DROP POLICY IF EXISTS throughout.

CREATE TABLE IF NOT EXISTS billing_accounts (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'trial',
  status TEXT NOT NULL DEFAULT 'trialing',
  trial_ends_at TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  provider TEXT,
  provider_reference TEXT,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_billing_accounts_org ON billing_accounts(organization_id);

ALTER TABLE billing_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_accounts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS weft_tenant_isolation ON billing_accounts;
CREATE POLICY weft_tenant_isolation ON billing_accounts
  USING (organization_id = current_setting('app.organization_id', true))
  WITH CHECK (organization_id = current_setting('app.organization_id', true));
