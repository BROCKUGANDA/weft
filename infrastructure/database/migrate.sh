#!/usr/bin/env bash
# Apply WEFT SQL migrations in lexical order, exactly once each.
#
#   DATABASE_URL=postgresql://weft:weft_dev_password@localhost:5432/weft \
#     bash infrastructure/database/migrate.sh
#
# Applied files are recorded in public.schema_migrations with a checksum. A file
# that was applied before is skipped; a file whose content changed after it was
# applied is a hard error (write a new forward migration instead of editing it).

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
MIGRATIONS_DIR="${WEFT_MIGRATIONS_DIR:-$ROOT_DIR/services/core-api/migrations}"
DATABASE_URL="${DATABASE_URL:-postgresql://weft:weft_dev_password@localhost:5432/weft}"

if ! command -v psql >/dev/null 2>&1; then
  echo "ERROR: psql is required to run migrations (install PostgreSQL client tools)." >&2
  exit 1
fi

if [ ! -d "$MIGRATIONS_DIR" ]; then
  echo "ERROR: migrations directory not found: $MIGRATIONS_DIR" >&2
  echo "       The core-api workstream creates services/core-api/migrations/*.sql." >&2
  exit 1
fi

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | cut -d' ' -f1
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | cut -d' ' -f1
  else
    cksum "$1" | cut -d' ' -f1
  fi
}

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c \
  "CREATE TABLE IF NOT EXISTS schema_migrations (
     filename TEXT PRIMARY KEY,
     checksum TEXT NOT NULL,
     applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
   );"

mapfile -t files < <(find "$MIGRATIONS_DIR" -maxdepth 1 -type f -name '*.sql' -print | LC_ALL=C sort)

if [ "${#files[@]}" -eq 0 ]; then
  echo "No migrations found in $MIGRATIONS_DIR (nothing to do)."
  exit 0
fi

applied=0
skipped=0

for file in "${files[@]}"; do
  filename="$(basename "$file")"
  checksum="$(sha256 "$file")"
  previous="$(psql "$DATABASE_URL" -At -c \
    "SELECT checksum FROM schema_migrations WHERE filename = '$filename';" || true)"

  if [ "$previous" = "$checksum" ]; then
    echo "skip    $filename (already applied)"
    skipped=$((skipped + 1))
    continue
  fi

  if [ -n "$previous" ]; then
    echo "ERROR: $filename changed after it was applied." >&2
    echo "       Create a new forward migration instead of editing an applied one." >&2
    exit 1
  fi

  echo "apply   $filename"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -f "$file"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c \
    "INSERT INTO schema_migrations (filename, checksum)
     VALUES ('$filename', '$checksum')
     ON CONFLICT (filename) DO UPDATE SET checksum = EXCLUDED.checksum, applied_at = now();"
  applied=$((applied + 1))
done

echo "Migrations complete: $applied applied, $skipped already applied."
