# Database: migrations and development seed

WEFT uses PostgreSQL 16 with the `pgvector` extension. The core API owns the
schema; this directory only provides the runner and development seed data.

## Migration runner

`migrate.sh` applies `services/core-api/migrations/*.sql` in **lexical order**
(`LC_ALL=C sort`, so `0001_*.sql` runs before `0002_*.sql`). Each file is applied
inside a single transaction with `ON_ERROR_STOP=1`, then recorded in the
`public.schema_migrations` table with its SHA-256 checksum.

- A migration whose checksum matches the recorded value is skipped — the runner
  is idempotent.
- A migration whose content changed after being applied is a hard error. Add a
  **new forward migration** instead of editing an applied file.
- Migrations are expected to be owned by `services/core-api`. This repository
  layout leaves them in that service directory; infrastructure never writes to
  it. If the directory is absent the runner exits with a clear message.

```bash
# Local Compose database (default URL matches infrastructure/docker/.env.example)
DATABASE_URL=postgresql://weft:weft_dev_password@localhost:5432/weft \
  bash infrastructure/database/migrate.sh

# Or via make
make migrate
```

On Windows, run the script from Git Bash or WSL (`bash` is required). If you are
using only the Docker stack, an equivalent one-off invocation is:

```bash
docker compose -f infrastructure/docker/docker-compose.yml \
  exec -T postgres psql -U weft -d weft -c 'SELECT 1'
```

## Seed data

`seed.sql` inserts:

- one development organization (`org_…`) and workspace (`wsp_…`);
- the 12 canonical agent role templates from `AGENT_ROLE_TEMPLATES` in
  `packages/shared-types/src/ids.ts` (research, analysis, verification,
  extraction, planning, monitoring, security_investigation, code_review,
  knowledge, reporting, routing, custom);
- 10 development mission templates;
- a 14-entry connector catalog (metadata only — no credentials).

All identifiers use the canonical prefixed ULID format. Connector catalog rows
are keyed by provider slug because the shared vocabulary has no catalog-entry
id prefix; no new identifier format is introduced.

Every insert uses `ON CONFLICT DO NOTHING`, so re-running the seed is safe.
Each group is wrapped in a `DO` block that emits a `NOTICE` and continues if
the expected table or column is not present yet — this keeps the seed usable
while other workstreams are still landing their migrations. **Check the psql
notices**: if you see a skip notice, the corresponding rows were not inserted.

```bash
DATABASE_URL=postgresql://weft:weft_dev_password@localhost:5432/weft \
  psql -v ON_ERROR_STOP=1 -f infrastructure/database/seed.sql
```

An HTTP-level alternative that does not depend on the current SQL schema is
`node scripts/seed-dev.mjs`, which creates the same organization, workspace and
agents through `/api/v1` endpoints.

## Verification status

`migrate.sh` and `seed.sql` have **not been executed** in this environment:
there is no PostgreSQL client/server or Docker runtime on the DevOps machine.
They are written against standard PostgreSQL 16 syntax and should be reviewed
against the core-api migrations as soon as those exist.
