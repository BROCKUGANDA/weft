import { PostgresStore } from '../src/repositories/postgres.store';

/**
 * Postgres TenantStore integration test. Runs only when DATABASE_URL points
 * at a migrated database (migrations 0001-0004 applied); otherwise skipped.
 * Exercises put/get/patch tenant isolation against the real RLS policies.
 */
const describePostgres = process.env.DATABASE_URL ? describe : describe.skip;

describePostgres('PostgresStore (DATABASE_URL set)', () => {
  const store = new PostgresStore(process.env.DATABASE_URL);
  const orgA = `org_${'01J0000000000000000000000A'}`;
  const orgB = `org_${'01J0000000000000000000000B'}`;
  const id = `wsp_${'01J0000000000000000000000C'}`;

  afterAll(async () => {
    await store.close();
  });

  it('puts and reads back a record scoped to its organization', async () => {
    await store.put('workspaces', {
      id,
      organizationId: orgA,
      name: 'Postgres test workspace',
      createdBy: 'usr_test',
      revision: 1,
    });
    const row = await store.get<{ id: string; organizationId: string; name: string }>(
      'workspaces',
      id,
      orgA,
    );
    expect(row?.organizationId).toBe(orgA);
    expect(row?.name).toBe('Postgres test workspace');
  });

  it('cross-org get returns null', async () => {
    const row = await store.get('workspaces', id, orgB);
    expect(row).toBeNull();
  });

  it('patch updates fields but cannot change organization_id', async () => {
    const patched = await store.patch('workspaces', id, orgA, {
      name: 'Renamed workspace',
      organizationId: orgB,
    });
    expect(patched).toBe(true);
    const row = await store.get<{ organizationId: string; name: string }>('workspaces', id, orgA);
    expect(row?.organizationId).toBe(orgA);
    expect(row?.name).toBe('Renamed workspace');
    const crossOrg = await store.get('workspaces', id, orgB);
    expect(crossOrg).toBeNull();
  });
});
